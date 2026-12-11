import { CompositionAttesterModes, CompositionClaim } from 'fhir-data-utils-ts/claims'
import {
  ObservationClaim,
  buildRepeatedVitalSignAverage,
  buildVitalSignObservation,
  buildVitalSignDailyDocument,
  finalizeVitalSignDailyDocument,
  projectVitalSignObservationR4,
  type RepeatedVitalSignReading,
  type VitalSignDailyDocument,
  type VitalSignEventTiming,
  type VitalSignKind,
  type VitalSignMeasurement,
} from 'fhir-data-utils-ts/vital-sign-observations'
import type { IVaultRepository } from 'antifraud-data-utils-ts/vault-repository'
import type { CompositionAttesterMode } from 'fhir-data-utils-ts/claims'

export type DailyVitalSignVault = IVaultRepository & Readonly<{
  runTransaction<T>(execute: (transaction: IVaultRepository) => Promise<T>): Promise<T>
}>

export type DailyVitalSignAuthority = Readonly<{
  scopeKey: string
  generationId: string
  expiresAt: number
  subjectIdentifier: string
  authorReference: string
  draftOwnerReference?: string
  attesterReference?: string
  attesterMode?: CompositionAttesterMode
}>

type DailyRecord = Readonly<{
  id: string
  cardKey: string
  expiresAt: number
  document: VitalSignDailyDocument
  pendingFinal?: VitalSignDailyDocument
}>

async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}
const cardKey = (input: Pick<DailyVitalSignAuthority, 'scopeKey' | 'generationId' | 'subjectIdentifier'>) =>
  digest(JSON.stringify([input.scopeKey, input.generationId, input.subjectIdentifier]))

const draftKey = (key: string, authority: DailyVitalSignAuthority, date: string) =>
  digest(JSON.stringify([key, authority.draftOwnerReference ?? authority.authorReference, date]))

/** Lists dates only, with the same current authority and draft owner as a direct read. */
export async function listPendingDailyVitalSignDates({ vault, collection, authorize }: Readonly<{
  vault: DailyVitalSignVault
  collection: string
  authorize(transaction: IVaultRepository): Promise<DailyVitalSignAuthority>
}>): Promise<readonly string[]> {
  return vault.runTransaction(async transaction => {
    const authority = await authorize(transaction)
    const now = Date.now()
    if (authority.expiresAt <= now) throw new TypeError('daily_vital_sign_authority_expired')
    const key = await cardKey(authority)
    const records = await transaction.query<DailyRecord>(collection, { where: [{ attribute: 'cardKey', equals: key }] })
    const dates = await Promise.all(records.filter(record => record.expiresAt > now && record.document.status === 'preliminary')
      .map(async record => {
        const date = record.document.localDate
        return record.id === await draftKey(key, authority, date) ? date : undefined
      }))
    return dates.filter((date): date is string => date !== undefined).sort().reverse()
  })
}

/** Authorized draft operations use one atomic unit of work. External registration uses a frozen candidate and an idempotent publisher. */
export async function runDailyVitalSigns(
  options: Readonly<{
    vault: DailyVitalSignVault
    collection: string
    authorize(transaction: IVaultRepository): Promise<DailyVitalSignAuthority>
    publish?(document: VitalSignDailyDocument): Promise<void>
  }>,
  input: Readonly<Record<string, unknown>>,
): Promise<VitalSignDailyDocument | null> {
  const requestedDate = input.localDate
  if (typeof requestedDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(requestedDate)) throw new TypeError('daily_vital_sign_date_invalid')
  const localDate: string = requestedDate
  const { operation } = input
  if (operation !== 'read' && operation !== 'save-session' && operation !== 'finalize') throw new TypeError('daily_vital_sign_operation_invalid')
  const { vault, collection, authorize, publish } = options
  const documentUuid = crypto.randomUUID()
  const confirmedAt = new Date().toISOString()
  async function coordinates(transaction: IVaultRepository) {
    const authority = await authorize(transaction)
    if (authority.expiresAt <= Date.now()) throw new TypeError('daily_vital_sign_authority_expired')
    const key = await cardKey(authority)
    const id = await draftKey(key, authority, localDate)
    return { authority, key, id }
  }
  const outcome = await vault.runTransaction(async transaction => {
    const { authority, key, id } = await coordinates(transaction)
    const record = await transaction.get<DailyRecord>(collection, id)
    const current = record?.document
    if (operation === 'read') return { document: current ?? null }
    if (current?.status === 'final') {
      if (operation === 'finalize') return { document: current }
      throw new TypeError('daily_vital_signs_already_final')
    }
    if (operation === 'save-session') {
      if (record?.pendingFinal) throw new TypeError('daily_vital_sign_confirmation_in_progress')
      const document = await appendSession(input, localDate, authority, documentUuid, current)
      if (document !== current) await transaction.put<DailyRecord>(collection, { id, cardKey: key, expiresAt: authority.expiresAt, document })
      return { document }
    }
    if (!record) throw new TypeError('daily_vital_sign_draft_required')
    const document = record.pendingFinal ?? finalize(record.document, authority, confirmedAt)
    if (!publish) {
      await transaction.put<DailyRecord>(collection, { id, cardKey: key, expiresAt: authority.expiresAt, document })
      return { document }
    }
    if (!record.pendingFinal) await transaction.put<DailyRecord>(collection, { ...record, pendingFinal: document })
    return { document: record.document, candidate: document, id }
  })
  if (!outcome.candidate || !publish) return outcome.document
  await publish(outcome.candidate)
  return vault.runTransaction(async transaction => {
    const { id } = await coordinates(transaction)
    if (id !== outcome.id) throw new TypeError('daily_vital_sign_authority_changed')
    const record = await transaction.get<DailyRecord>(collection, id)
    if (!record) throw new Error('daily_vital_sign_confirmed_readback_missing')
    if (record.document.status === 'final') return record.document
    if (!record.pendingFinal) throw new Error('daily_vital_sign_confirmed_candidate_missing')
    const { pendingFinal: document, ...stored } = record
    await transaction.put<DailyRecord>(collection, { ...stored, document })
    return document
  })
}

function finalize(draft: VitalSignDailyDocument, authority: DailyVitalSignAuthority, confirmedAt: string) {
  const confirmation = {
    attesterReference: authority.attesterReference ?? authority.authorReference,
    attesterMode: authority.attesterMode ?? CompositionAttesterModes.Personal,
    confirmedAt,
  }
  return finalizeVitalSignDailyDocument(draft, confirmation)
}

async function appendSession(
  input: Readonly<Record<string, unknown>>,
  localDate: string,
  authority: DailyVitalSignAuthority,
  documentUuid: string,
  current?: VitalSignDailyDocument,
): Promise<VitalSignDailyDocument> {
  const { kind, eventTiming, timeZone, readings } = input
  if (typeof kind !== 'string' || !['blood-pressure', 'temperature', 'heart-rate', 'oxygen-saturation', 'respiratory-rate', 'body-weight'].includes(kind)
    || typeof eventTiming !== 'string' || !['MORN', 'AFT', 'EVE', 'NIGHT'].includes(eventTiming)
    || typeof timeZone !== 'string' || timeZone.length > 64
    || !Array.isArray(readings) || ![1, 3].includes(readings.length)) throw new TypeError('daily_vital_sign_session_invalid')
  if (current && current.timeZone !== timeZone) throw new TypeError('daily_vital_sign_timezone_conflict')
  const times = readings.map(reading => {
    if (typeof reading?.measuredAt !== 'string' || !/T.+(?:Z|[+-]\d{2}:\d{2})$/u.test(reading.measuredAt)) {
      throw new TypeError('daily_vital_sign_time_invalid')
    }
    return new Date(reading.measuredAt).toISOString()
  })
  const sessionId = (await digest(JSON.stringify([authority.subjectIdentifier, authority.draftOwnerReference ?? authority.authorReference, kind, times]))).slice(0, 40)
  const sourceReadings = readings.map((reading, index) => {
    const readingBase = { entryId: `${sessionId}-${index + 1}`, measuredAt: times[index]! }
    return kind === 'blood-pressure'
      ? { ...readingBase, systolic: reading.systolic, diastolic: reading.diastolic }
      : { ...readingBase, value: reading.value, unit: reading.unit }
  }) as readonly RepeatedVitalSignReading[]
  const subjectReference = authority.subjectIdentifier
  const graphs = sourceReadings.length === 1
    ? [buildVitalSignObservation({
        ...sourceReadings[0], kind, eventTiming, status: 'preliminary', subjectReference,
      } as VitalSignMeasurement)]
    : repeatedSessionGraphs()
  function repeatedSessionGraphs() {
    const session = buildRepeatedVitalSignAverage({
      entryId: `${sessionId}-average`, subjectReference, kind: kind as VitalSignKind,
      eventTiming: eventTiming as VitalSignEventTiming, readings: sourceReadings,
    })
    return [...session.sourceGraphs, session.averageGraph]
  }
  const storedSession = current?.observations.filter(graph => graph.primary.entryId.startsWith(`${sessionId}-`))
  if (current && storedSession?.length) {
    const savedEntries = storedSession.flatMap(graph => graph.entries)
    const savedByReference = new Map(savedEntries.map(entry => [entry.reference, entry.claims]))
    const entries = graphs.flatMap(graph => graph.entries)
    const sameClaims = entries.every(entry => {
      const saved = savedByReference.get(entry.reference)
      const names = Object.keys(entry.claims)
      return saved && Object.keys(saved).length === names.length && names.every(name => saved[name] === entry.claims[name])
    })
    if (savedByReference.size !== entries.length || !sameClaims) throw new TypeError('daily_vital_sign_session_conflict')
    return current
  }
  if ((current?.observations.length ?? 0) >= 96) throw new TypeError('daily_vital_sign_session_limit')
  return buildVitalSignDailyDocument({
    entryId: current?.composition.entryId ?? documentUuid,
    identifier: current?.composition.claims[CompositionClaim.Identifier] ?? `urn:uuid:${documentUuid}`,
    subjectReference: authority.subjectIdentifier,
    authorReference: authority.authorReference,
    localDate,
    timeZone,
    observationGraphs: [...(current?.observations ?? []), ...graphs],
  })
}

/** Only confirmed results are projected into the existing authorized Personal summary. */
export async function readFinalVitalSigns(vault: IVaultRepository, collection: string, card: Pick<DailyVitalSignAuthority, 'scopeKey' | 'generationId' | 'subjectIdentifier'>) {
  const records = await vault.query<DailyRecord>(collection, { where: [{ attribute: 'cardKey', equals: await cardKey(card) }] })
  return records.filter(record => record.expiresAt > Date.now() && record.document.status === 'final')
    .flatMap(record => record.document.observations.filter(graph => graph.primary.claims[ObservationClaim.Status] === 'final')
      .map(graph => ({ fullUrl: graph.primary.reference, resource: projectVitalSignObservationR4(graph) })))
}
