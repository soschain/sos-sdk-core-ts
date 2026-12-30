import { ObservationStatuses, ResourceTypesFhirR4 } from 'fhir-data-utils-ts'
import { ObservationClaim, VitalSignCode, VitalSignUnit } from 'fhir-data-utils-ts/vital-sign-observations'
import {
  buildIncidentDeviceGatewayPath, IncidentDeviceObservationActions,
  type IncidentDeviceCapture, type IncidentDeviceRead, type IncidentDeviceReading,
} from 'sos-data-utils-ts/incident-device-observation'
import { buildPatientDeviceObservationPath } from './patient-device-association-client.js'

type Context = Parameters<typeof buildIncidentDeviceGatewayPath>[0]
type IncidentDevicePost = (
  path: string,
  body: IncidentDeviceCapture | IncidentDeviceRead,
  signal?: AbortSignal,
) => Promise<Response>

export class IncidentDeviceResponseError extends Error {
  constructor(readonly status: number) {
    super('The gateway did not accept the incident device request.')
    this.name = 'IncidentDeviceResponseError'
  }
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function readObservation(value: unknown): IncidentDeviceReading {
  const body = object(value)
  const resource = object(body?.resource)
  const claims = object(object(resource?.meta)?.claims)
  const time = claims?.[ObservationClaim.EffectiveDateTime]
  const pulseClaim = claims?.[ObservationClaim.ValueQuantityNumber]
  const pulse = typeof pulseClaim === 'string' || typeof pulseClaim === 'number' ? Number(pulseClaim) : NaN
  const status = claims?.[ObservationClaim.Status]
  if (typeof body?.sourceId !== 'string' || !body.sourceId.trim()
    || resource?.resourceType !== ResourceTypesFhirR4.Observation || typeof resource.id !== 'string'
    || resource.id !== claims?.[ObservationClaim.Identifier]
    || claims[ObservationClaim.Code] !== VitalSignCode.heartRate
    || claims[ObservationClaim.ValueQuantityUnit] !== VitalSignUnit.heartRate
    || (status !== ObservationStatuses.Final && status !== ObservationStatuses.Preliminary)
    || typeof time !== 'string' || !Number.isFinite(Date.parse(time)) || !Number.isFinite(pulse) || pulse <= 0) {
    throw new TypeError('The gateway returned an invalid incident device Observation.')
  }
  return {
    sourceId: body.sourceId,
    resource: {
      resourceType: ResourceTypesFhirR4.Observation,
      id: resource.id,
      meta: { claims: claims as IncidentDeviceReading['resource']['meta']['claims'] },
    },
  }
}

async function readLatestResponse(result: Response): Promise<IncidentDeviceReading | undefined> {
  if (result.status === 204) return undefined
  if (result.status !== 200) throw new IncidentDeviceResponseError(result.status)
  return readObservation(await result.json())
}

/** The authenticated transport supplies authority for this exact incident. */
export function createIncidentDeviceObservationReader(context: Context, send: (
  path: string, options: Readonly<{ method: 'GET'; signal?: AbortSignal }>,
) => Promise<Response>) {
  const path = buildPatientDeviceObservationPath(context)
  return {
    async latest({ subjectDid, incidentId }: IncidentDeviceRead, signal?: AbortSignal) {
      const query = new URLSearchParams({ subjectDid, incidentId })
      return readLatestResponse(await send(`${path}?${query}`, { method: 'GET', signal }))
    },
  }
}

/** A server-owned authenticated transport supplies the selected provider and the current bearer for each call. */
export function createIncidentDeviceClient(context: Context, post: IncidentDevicePost) {
  const capture = buildIncidentDeviceGatewayPath(context, IncidentDeviceObservationActions.Capture)
  const latest = buildIncidentDeviceGatewayPath(context, IncidentDeviceObservationActions.Latest)
  return {
    async capture(input: IncidentDeviceCapture, signal?: AbortSignal): Promise<void> {
      const result = await post(capture, input, signal)
      if (result.status !== 204) throw new IncidentDeviceResponseError(result.status)
    },
    async latest(input: IncidentDeviceRead, signal?: AbortSignal): Promise<IncidentDeviceReading | undefined> {
      return readLatestResponse(await post(latest, input, signal))
    },
  }
}
