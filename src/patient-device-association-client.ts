import { ObservationStatuses, ResourceTypesFhirR4, buildFlatClaimResourceEntry } from 'fhir-data-utils-ts'
import { ObservationClaim, projectVitalSignObservationR4 } from 'fhir-data-utils-ts/vital-sign-observations'
import { CommunicationClaim, DeviceClaim, DeviceUseStatementClaim } from 'fhir-data-utils-ts/claims'
import { HealthcareCoreSections } from 'sos-data-utils-ts/healthcare-sections'
import { GatewayRouteFormats, GatewayRouteSections } from 'sos-data-utils-ts/gateway-response-contract'
import type { RouteContext } from 'sos-data-utils-ts/gateway-transport-contract'
import { buildTenantResourceActionPath } from './gateway-routing.js'
import { isPatientDeviceAssociationId as uuid, isPatientDeviceReference as deviceUrn } from './patient-device-association-directory.js'
import { validatePatientDeviceObservationWithdrawal, type PatientDeviceObservationWithdrawalReceipt, type PatientDeviceObservationWithdrawalRequest } from './patient-device-observation-withdrawal.js'

export type PatientDeviceAssociationIntent = Readonly<{ associationId: string; deviceReference: string }>
export type PatientDeviceAssociationRecord = PatientDeviceAssociationIntent & Readonly<{
  subjectDid: string
  status: 'active' | 'stopped'
  effectiveFrom: string
}>
export type PatientDeviceCatalogueRecord = Readonly<{ deviceReference: string; name?: string; type?: string }>
export type PatientDeviceObservationWithdrawalIntent = Omit<PatientDeviceObservationWithdrawalRequest, 'subjectReference'>

type RequestOptions = Readonly<{
  method: 'GET' | 'PUT' | 'DELETE'
  body?: (PatientDeviceAssociationIntent | PatientDeviceObservationWithdrawalIntent) & Readonly<{ subjectDid: string }>
  signal?: AbortSignal
}>
export type PatientDeviceAssociationTransport = (path: string, input: RequestOptions) => Promise<Response>

export function buildPatientDeviceObservationPath(route: RouteContext): string {
  return buildTenantResourceActionPath({
    ...route, version: 'v1', section: GatewayRouteSections.Individual,
    format: GatewayRouteFormats.FhirApi, resourceType: ResourceTypesFhirR4.Observation, action: '_patient-device',
  })
}

export class PatientDeviceAssociationResponseError extends Error {
  constructor(readonly status: number) {
    super('The gateway did not accept the patient device request.')
    this.name = 'PatientDeviceAssociationResponseError'
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

const prefix = 'urn:uuid:'
const observationCursor = /^[A-Za-z0-9_-]{1,128}$/u
const monitoringCursor = /^[A-Za-z0-9_-]{43}$/u

function readObservationDefinitionUrl(headers: Headers): string | undefined {
  const header = headers.get('link')
  const href = header && /^<([^<>\s]+)>;\s*rel="describedby"$/u.exec(header)?.[1]
  if (!href || !URL.canParse(href)) return undefined
  const url = new URL(href)
  return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash ? url.href : undefined
}

function readMonitoringNotice(resource: unknown, subjectDid: string) {
  const notice = record(resource)
  const claims = record(record(notice?.meta)?.claims)
  const id = notice?.id
  const clinicDid = claims?.[CommunicationClaim.Sender]
  const createdAt = claims?.[CommunicationClaim.Sent]
  const about = claims?.[CommunicationClaim.About]
  const text = claims?.[CommunicationClaim.ContentString]
  const kind = text === 'Clinical monitoring started.' ? 'monitoring-started'
    : text === 'Clinical monitoring ended.' ? 'monitoring-ended' : undefined
  const [, associationId, deviceId] = typeof about === 'string'
    ? /^DeviceUseStatement\/([^,]+),Device\/([^,]+)$/u.exec(about) ?? [] : []
  if (notice?.resourceType !== ResourceTypesFhirR4.Communication || !uuid(id)
    || claims?.[CommunicationClaim.Identifier] !== `${prefix}${id}`
    || claims[CommunicationClaim.Subject] !== subjectDid || claims[CommunicationClaim.Status] !== 'completed'
    || claims[CommunicationClaim.Topic] !== HealthcareCoreSections.MedicalDevices.attributeValue
    || typeof clinicDid !== 'string' || !/^did:web:[^\s/?#]{1,1015}$/u.test(clinicDid)
    || typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))
    || !uuid(associationId) || !uuid(deviceId) || !kind) throw new TypeError('The gateway returned an invalid monitoring Communication.')
  return { id, clinicDid, createdAt, associationId, deviceReference: `${prefix}${deviceId}`, kind }
}

function readObservation(resource: unknown, deviceReference: string, members: Map<string, unknown>) {
  const observation = record(resource)
  const metadata = record(observation?.meta)
  const claims = record(metadata?.claims)
  const versionId = metadata?.versionId
  const [id, resourceType] = [observation?.id, observation?.resourceType]
  if (resourceType !== ResourceTypesFhirR4.Observation || typeof id !== 'string' || !/^[A-Za-z0-9.-]{1,64}$/u.test(id)
    || !claims || Object.values(claims).some(value => typeof value !== 'string')
    || (versionId !== undefined && (typeof versionId !== 'string' || !/^(0|[1-9][0-9]*)$/u.test(versionId)
      || !Number.isSafeInteger(Number(versionId))))
    || claims[ObservationClaim.Device] !== `Device/${deviceReference.slice(prefix.length)}`) {
    throw new TypeError('The gateway returned an invalid device observation.')
  }
  const primary = buildFlatClaimResourceEntry({ entryId: id, resourceType, claims: claims as Record<string, string> })
  const membership = primary.claims[ObservationClaim.HasMember]
  const references = membership?.split(',').map(value => value.trim()) ?? []
  if (membership !== undefined && (references.length !== 2 || new Set(references).size !== references.length)) {
    throw new TypeError('The gateway returned invalid device observation component references.')
  }
  const components = references.map(reference => {
    const child = record(members.get(reference))
    const values = record(record(child?.meta)?.claims)
    const childId = child?.id
    if (child?.resourceType !== resourceType || typeof childId !== 'string' || !values
      || Object.values(values).some(value => typeof value !== 'string')
      || values[ObservationClaim.Status] !== undefined || values[ObservationClaim.HasMember] !== undefined
      || values[ObservationClaim.Subject] !== primary.claims[ObservationClaim.Subject]
      || values[ObservationClaim.EffectiveDateTime] !== primary.claims[ObservationClaim.EffectiveDateTime]
      || values[ObservationClaim.Device] !== primary.claims[ObservationClaim.Device]) {
      throw new TypeError('The gateway returned an invalid or missing device observation component.')
    }
    members.delete(reference)
    return buildFlatClaimResourceEntry({ entryId: childId, resourceType, claims: values as Record<string, string> })
  })
  const projected = projectVitalSignObservationR4({ primary, components, entries: [primary, ...components] })
  return { ...projected, id, ...(typeof versionId === 'string' && { meta: { versionId } }) }
}

function bundleEntries(payload: unknown): unknown[] {
  const bundle = record(payload)
  if (bundle?.resourceType !== ResourceTypesFhirR4.Bundle || bundle.type !== 'collection' || !Array.isArray(bundle.entry)) {
    throw new TypeError('The gateway returned an invalid patient device collection.')
  }
  return bundle.entry.map(entry => record(entry)?.resource)
}

function readDevice(resource: unknown): PatientDeviceCatalogueRecord {
  const device = record(resource)
  const claims = record(record(device?.meta)?.claims)
  const deviceReference = claims?.[DeviceClaim.Identifier]
  const name = claims?.[DeviceClaim.DeviceName]
  const type = claims?.[DeviceClaim.Type]
  if (device?.resourceType !== ResourceTypesFhirR4.Device || !deviceUrn(deviceReference)
    || device.id !== deviceReference.slice(prefix.length)
    || (name !== undefined && (typeof name !== 'string' || !name.trim()))
    || (type !== undefined && (typeof type !== 'string' || !type.trim()))) {
    throw new TypeError('The gateway returned an invalid device catalogue entry.')
  }
  return { deviceReference, ...(typeof name === 'string' && { name }), ...(typeof type === 'string' && { type }) }
}

function readAssociation(resource: unknown, subjectDid: string): PatientDeviceAssociationRecord {
  const statement = record(resource)
  const claims = record(record(statement?.meta)?.claims)
  const associationId = claims?.[DeviceUseStatementClaim.Identifier]
  const deviceReference = claims?.[DeviceUseStatementClaim.Device]
  const status = claims?.[DeviceUseStatementClaim.Status]
  const effectiveFrom = claims?.[DeviceUseStatementClaim.TimingDateTime]
  if (statement?.resourceType !== ResourceTypesFhirR4.DeviceUseStatement || !uuid(associationId)
    || statement.id !== associationId || claims?.[DeviceUseStatementClaim.Subject] !== subjectDid
    || !deviceUrn(deviceReference) || (status !== 'active' && status !== 'stopped')
    || typeof effectiveFrom !== 'string' || !Number.isFinite(Date.parse(effectiveFrom))) {
    throw new TypeError('The gateway returned an invalid patient device association.')
  }
  return { associationId, deviceReference, subjectDid, status, effectiveFrom }
}

/** The BFF supplies trusted routing and an authenticated transport for one selected patient. */
export function createPatientDeviceAssociationClient(
  { subjectDid, tenantId, jurisdiction, sector }: RouteContext & Readonly<{ subjectDid: string }>,
  transport: PatientDeviceAssociationTransport,
) {
  const routeSegment = /^[A-Za-z0-9.-]{1,64}$/u
  if (![tenantId, jurisdiction, sector].every(value =>
    typeof value === 'string' && routeSegment.test(value) && value !== '.' && value !== '..')
    || typeof subjectDid !== 'string' || !/^did:web:[^\s/?#]{1,1015}$/u.test(subjectDid)) {
    throw new TypeError('A patient and trusted provider route are required.')
  }
  const path = buildTenantResourceActionPath({
    tenantId, jurisdiction, sector, version: 'v1', section: GatewayRouteSections.Individual,
    format: GatewayRouteFormats.FhirApi, resourceType: ResourceTypesFhirR4.DeviceUseStatement, action: '_association',
  })

  const observationPath = buildPatientDeviceObservationPath({ tenantId, jurisdiction, sector })
  const monitoringPath = buildTenantResourceActionPath({
    tenantId, jurisdiction, sector, version: 'v1', section: GatewayRouteSections.Individual,
    format: GatewayRouteFormats.FhirApi, resourceType: ResourceTypesFhirR4.Communication, action: '_patient-device-monitoring',
  })

  async function requestResponse(url: string, options: RequestOptions): Promise<Response> {
    const result = await transport(url, options)
    if (result.status !== 200) throw new PatientDeviceAssociationResponseError(result.status)
    return result
  }

  async function request(url: string, options: RequestOptions): Promise<unknown> {
    return (await requestResponse(url, options)).json()
  }

  async function readEntries(available: boolean, signal?: AbortSignal) {
    const query = new URLSearchParams({ subjectDid })
    if (available) query.set('available', 'true')
    return bundleEntries(await request(`${path}?${query}`, { method: 'GET', ...(signal && { signal }) }))
  }

  async function readSearchPage(pagePath: string, query: URLSearchParams, after: string | undefined, validCursor: (value: string) => boolean, signal?: AbortSignal, includeComponents = false) {
    const filters = [...query.entries()]
    if (after) query.set('after', after)
    const response = await requestResponse(`${pagePath}?${query}`, { method: 'GET', ...(signal && { signal }) })
    const bundle = record(await response.json())
    if (bundle?.resourceType !== ResourceTypesFhirR4.Bundle || bundle.type !== 'searchset'
      || !Array.isArray(bundle.entry) || bundle.entry.length > (includeComponents ? 300 : 100)) {
      throw new TypeError('The gateway returned an invalid device observation page.')
    }
    const entries: unknown[] = []
    const members = new Map<string, unknown>()
    for (const raw of bundle.entry) {
      const entry = record(raw)
      if (!includeComponents || record(entry?.search)?.mode !== 'include') {
        entries.push(entry?.resource)
        continue
      }
      const resource = record(entry?.resource)
      const reference = `Observation/${resource?.id}`
      if (typeof resource?.id !== 'string' || members.has(reference)) {
        throw new TypeError('The gateway returned an invalid device observation component entry.')
      }
      members.set(reference, resource)
    }
    if (entries.length > 100 || members.size > 2 * entries.length) {
      throw new TypeError('The gateway returned an invalid device observation page.')
    }
    if (bundle.link === undefined) return { entries, members, next: undefined, headers: response.headers }
    const [link] = Array.isArray(bundle.link) && bundle.link.length === 1 ? bundle.link : []
    const url = record(link)?.url
    if (record(link)?.relation !== 'next' || typeof url !== 'string' || !url.startsWith(`${pagePath}?`)) {
      throw new TypeError('The gateway returned an invalid device observation continuation.')
    }
    const nextQuery = new URLSearchParams(url.slice(pagePath.length + 1))
    const next = nextQuery.get('after')
    if (nextQuery.size !== filters.length + 1 || filters.some(([key, value]) => nextQuery.get(key) !== value)
      || !next || !validCursor(next) || next === after) {
      throw new TypeError('The gateway returned an invalid device observation continuation.')
    }
    return { entries, members, next, headers: response.headers }
  }

  async function mutate(method: 'PUT' | 'DELETE', intent: PatientDeviceAssociationIntent, signal?: AbortSignal) {
    const { associationId, deviceReference } = intent
    if (!uuid(associationId) || !deviceUrn(deviceReference)) throw new TypeError('A device and association ID are required.')
    const result = readAssociation(await request(path, {
      method, body: { associationId, deviceReference, subjectDid }, ...(signal && { signal }),
    }), subjectDid)
    if (result.associationId !== associationId || result.deviceReference !== deviceReference
      || (method === 'DELETE' && result.status !== 'stopped')) {
      throw new TypeError('The gateway returned a different patient device association.')
    }
    return result
  }

  async function withdrawObservations(
    { operationId, deviceReference, observations, reason }: PatientDeviceObservationWithdrawalIntent,
    signal?: AbortSignal,
  ): Promise<PatientDeviceObservationWithdrawalReceipt> {
    const subjectReference = subjectDid
    const withdrawal = { operationId, deviceReference, subjectReference, observations, reason }
    const selected = validatePatientDeviceObservationWithdrawal(withdrawal)
    const receipt = record(await request(observationPath, {
      method: 'DELETE',
      body: { operationId, deviceReference, subjectDid, observations: selected, reason },
      ...(signal && { signal }),
    }))
    const expected = selected.map(({ id, revision }) => ({
      id, previousRevision: revision, status: ObservationStatuses.EnteredInError,
    }))
    const { actorReference, recordedAt, observations: withdrawn } = receipt ?? {}
    if (!receipt || receipt.operationId !== operationId || receipt.deviceReference !== deviceReference
      || receipt.subjectReference !== subjectReference || receipt.reason !== reason
      || typeof actorReference !== 'string' || !actorReference.startsWith('did:web:')
      || typeof recordedAt !== 'string' || !Number.isFinite(Date.parse(recordedAt))
      || !Array.isArray(withdrawn) || withdrawn.length !== expected.length
      || !expected.every(({ id, previousRevision, status }, index) => {
        const item = record(withdrawn[index])
        return item !== undefined && item.id === id && item.previousRevision === previousRevision && item.status === status
      })) throw new TypeError('The gateway returned an invalid device observation withdrawal receipt.')
    return { operationId, deviceReference, subjectReference, reason, actorReference, recordedAt, observations: expected }
  }

  return {
    async list(signal?: AbortSignal): Promise<PatientDeviceAssociationRecord[]> {
      const associations = (await readEntries(false, signal)).map(resource => readAssociation(resource, subjectDid))
      if (associations.some(association => association.status !== 'active')) {
        throw new TypeError('The gateway returned an inactive patient device association in the active list.')
      }
      return associations
    },
    withdrawObservations,
    async listAvailable(signal?: AbortSignal): Promise<PatientDeviceCatalogueRecord[]> {
      return (await readEntries(true, signal)).map(readDevice)
    },
    async listObservationSources(after?: string, signal?: AbortSignal) {
      if (after !== undefined && !uuid(after)) throw new TypeError('A valid device source cursor is required.')
      const page = await readSearchPage(observationPath, new URLSearchParams({ subjectDid, sources: 'true' }), after, uuid, signal)
      const devices = page.entries.map(readDevice)
      if (new Set(devices.map(device => device.deviceReference)).size !== devices.length) {
        throw new TypeError('The gateway returned duplicate device observation sources.')
      }
      return { devices, next: page.next }
    },
    async readObservationPage({ deviceReference, after }: Readonly<{ deviceReference: string; after?: string }>, signal?: AbortSignal) {
      if (!deviceUrn(deviceReference) || (after !== undefined && !observationCursor.test(after))) {
        throw new TypeError('A valid observation device and cursor are required.')
      }
      const page = await readSearchPage(observationPath, new URLSearchParams({ subjectDid, deviceReference }), after, cursor => observationCursor.test(cursor), signal, true)
      const observationDefinitionUrl = readObservationDefinitionUrl(page.headers)
      const observations = page.entries.map(entry => readObservation(entry, deviceReference, page.members))
      if (page.members.size) throw new TypeError('The gateway returned an unlinked device observation component.')
      return { observations, next: page.next,
        ...(observationDefinitionUrl && { observationDefinitionUrl }) }
    },
    async listMonitoringNotices(after?: string, signal?: AbortSignal) {
      if (after !== undefined && !monitoringCursor.test(after)) throw new TypeError('A valid monitoring cursor is required.')
      const page = await readSearchPage(monitoringPath, new URLSearchParams({ subjectDid }), after, cursor => monitoringCursor.test(cursor), signal)
      return { notices: page.entries.map(entry => readMonitoringNotice(entry, subjectDid)), next: page.next }
    },
    associate: (intent: PatientDeviceAssociationIntent, signal?: AbortSignal) => mutate('PUT', intent, signal),
    disassociate: (intent: PatientDeviceAssociationIntent, signal?: AbortSignal) => mutate('DELETE', intent, signal),
  }
}
