// Flow contract: both runtime adapters use the same device lifecycle and retain patient and device attribution across a handover.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ObservationClaim } from 'fhir-data-utils-ts/vital-sign-observations'
import { REPOSITORY_SAFE_EXAMPLES as example } from 'sos-data-utils-ts/repository-privacy'
import { PatientDeviceAssociationDirectory } from '../dist/patient-device-association-directory.js'
import { createPatientDeviceVitalSigns } from '../dist/patient-device-vital-signs.js'

test('hands a device over between patients without changing the destination of a late reading', async () => {
  const deviceReference = `urn:uuid:${example.wearableUuid}`
  const person = { kind: 'person', reference: example.subjectCardProviders.humanIndexDid }
  const animal = { kind: 'animal', reference: example.subjectCardProviders.animalIndexDid }
  const previousOwner = `${example.didWeb}:prior-organization`
  const nextOwner = `${example.didWeb}:next-organization`
  const first = { id: example.resourceUuid, deviceReference, target: person, ownerOrganizationDid: previousOwner }
  const second = { id: example.organizationScopedResources.scheduleUuid, deviceReference, target: animal, ownerOrganizationDid: nextOwner }
  const start = example.organizationScopedResources.slotStart
  const handover = example.organizationScopedResources.slotEnd
  let assigned = [], now = new Date(start)
  const store = {
    async read() { return assigned },
    async findActive(reference) { return assigned.filter(record => record.target.reference === reference) },
    async transact(_deviceReference, operation) {
      const { state, result } = operation(assigned)
      assigned = state
      return result
    },
  }
  const directory = new PatientDeviceAssociationDirectory(store, () => now)
  const vitals = createPatientDeviceVitalSigns({ directory, now: () => now,
    resolvePatientReference: async target => target.kind === 'person'
      ? `Patient/${example.resourceUuid}` : `Patient/${example.organizationScopedResources.scheduleUuid}`,
  })
  assert.equal(await directory.isAssigned(deviceReference), false)
  await assert.rejects(directory.associate({ ...first, ownerOrganizationDid: 'invalid' }), /organization/i)
  await directory.associate(first)
  await assert.rejects(directory.associate({ ...first, ownerOrganizationDid: nextOwner }), { code: 'forbidden' })
  assert.equal((await directory.associate(first)).ownerOrganizationDid, previousOwner)
  await assert.rejects(directory.associate(second), { code: 'conflict' })
  now = new Date(handover)
  await assert.rejects(async () => directory.disassociateOwned({ ...first, ownerOrganizationDid: nextOwner }), { code: 'forbidden' })
  await assert.rejects(async () => directory.disassociateOwned({ ...first, ownerOrganizationDid: null }), { code: 'forbidden' })
  await directory.disassociateOwned(first)
  await assert.rejects(async () => directory.disassociateOwned({ ...first, ownerOrganizationDid: nextOwner }), { code: 'forbidden' })
  await directory.associate(second)
  const device = { reference: deviceReference, permittedKinds: ['heart-rate'] }
  const late = await vitals.project(device, { kind: 'heart-rate', measuredAt: start,
    entryId: example.organizationScopedResources.serviceUuid, value: 80 })
  assert.deepEqual(late.association.target, person)
  assert.equal(late.association.ownerOrganizationDid, previousOwner)
  assert.equal(late.observation.primary.claims[ObservationClaim.Device], `Device/${example.wearableUuid}`)
  assert.equal(late.observation.primary.claims[ObservationClaim.Subject], `Patient/${example.resourceUuid}`)
  assert.deepEqual((await directory.listActive(animal)).map(link => link.id), [second.id])
})
