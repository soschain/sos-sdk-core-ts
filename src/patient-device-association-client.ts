import { normalizeUuid } from 'antifraud-data-utils-ts'
import { ResourceTypesFhirR4 } from 'fhir-data-utils-ts'
import { DeviceClaim, DeviceUseStatementClaim } from 'fhir-data-utils-ts/claims'
import { GatewayRouteFormats, GatewayRouteSections } from 'sos-data-utils-ts/gateway-response-contract'
import type { RouteContext } from 'sos-data-utils-ts/gateway-transport-contract'
import { buildTenantResourceActionPath } from './gateway-routing.js'

export type PatientDeviceAssociationIntent = Readonly<{ associationId: string; deviceReference: string }>
export type PatientDeviceAssociationRecord = PatientDeviceAssociationIntent & Readonly<{
  subjectDid: string
  status: 'active' | 'stopped'
  effectiveFrom: string
}>
export type PatientDeviceCatalogueRecord = Readonly<{ deviceReference: string; name?: string; type?: string }>

type RequestOptions = Readonly<{
  method: 'GET' | 'PUT' | 'DELETE'
  body?: PatientDeviceAssociationIntent & Readonly<{ subjectDid: string }>
  signal?: AbortSignal
}>
export type PatientDeviceAssociationTransport = (path: string, input: RequestOptions) => Promise<Response>

export class PatientDeviceAssociationResponseError extends Error {
  constructor(readonly status: number) {
    super('The gateway did not accept the patient device request.')
    this.name = 'PatientDeviceAssociationResponseError'
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function uuid(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value)
    && Boolean(normalizeUuid(value))
}

const prefix = 'urn:uuid:'
function deviceUrn(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(prefix) && uuid(value.slice(prefix.length))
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

  async function request(url: string, options: RequestOptions): Promise<unknown> {
    const result = await transport(url, options)
    if (result.status !== 200) throw new PatientDeviceAssociationResponseError(result.status)
    return result.json()
  }

  async function readEntries(available: boolean, signal?: AbortSignal) {
    const query = new URLSearchParams({ subjectDid })
    if (available) query.set('available', 'true')
    return bundleEntries(await request(`${path}?${query}`, { method: 'GET', ...(signal && { signal }) }))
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

  return {
    async list(signal?: AbortSignal): Promise<PatientDeviceAssociationRecord[]> {
      const associations = (await readEntries(false, signal)).map(resource => readAssociation(resource, subjectDid))
      if (associations.some(association => association.status !== 'active')) {
        throw new TypeError('The gateway returned an inactive patient device association in the active list.')
      }
      return associations
    },
    async listAvailable(signal?: AbortSignal): Promise<PatientDeviceCatalogueRecord[]> {
      return (await readEntries(true, signal)).map(readDevice)
    },
    associate: (intent: PatientDeviceAssociationIntent, signal?: AbortSignal) => mutate('PUT', intent, signal),
    disassociate: (intent: PatientDeviceAssociationIntent, signal?: AbortSignal) => mutate('DELETE', intent, signal),
  }
}
