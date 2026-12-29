// Flow contract: a registered device publisher submits one patient/device collection as a completed medical-device Communication.
import assert from 'node:assert/strict'
import test from 'node:test'
import { CommunicationClaim } from 'fhir-data-utils-ts'
import { VitalSignsCodes } from 'fhir-data-utils-ts/vital-sign-observations'
import { HealthcareCoreSections } from 'sos-data-utils-ts/healthcare-sections'
import { REPOSITORY_SAFE_EXAMPLES as fixtures } from 'sos-data-utils-ts/repository-privacy'
import { buildDeviceObservationPublication } from '../dist/device-observation-publication.js'

const publication = {
  communicationId: fixtures.resourceUuid,
  subjectDid: fixtures.subjectCardProviders.humanIndexDid,
  patientReference: 'Patient/' + fixtures.resourceUuid,
  deviceReference: 'urn:uuid:' + fixtures.wearableUuid,
  readings: [
    { entryId: fixtures.organizationScopedResources.placeUuid, kind: 'heart-rate', value: 78, measuredAt: fixtures.organizationScopedResources.slotStart },
    { entryId: fixtures.wearableUuid, kind: 'oxygen-saturation', value: 97, measuredAt: fixtures.organizationScopedResources.slotStart },
  ],
}

test('authors the registered import boundary with canonical pulse and saturation observations', () => {
  const body = buildDeviceObservationPublication(publication)
  assert.equal(body.type, 'batch')
  const [entry] = body.data
  assert.equal(entry.resource.resourceType, 'Communication')
  const claims = entry.resource.meta.claims
  assert.equal(claims[CommunicationClaim.Identifier], 'urn:uuid:' + publication.communicationId)
  assert.equal(claims[CommunicationClaim.Subject], publication.subjectDid)
  assert.equal(claims[CommunicationClaim.Status], 'completed')
  assert.equal(claims[CommunicationClaim.Topic], HealthcareCoreSections.MedicalDevices.attributeValue)
  assert.equal(claims[CommunicationClaim.ContentAttachmentType], 'application/fhir+json')
  const collection = JSON.parse(Buffer.from(claims[CommunicationClaim.ContentAttachmentData], 'base64').toString('utf8'))
  assert.equal(collection.type, 'collection')
  assert.deepEqual(collection.entry.map(({ resource }) => resource.code.coding[0].code), [
    VitalSignsCodes.HeartRate.code, VitalSignsCodes.OxygenSaturation.code,
  ])
  assert.deepEqual(collection.entry.map(({ resource }) => resource.valueQuantity.value), [78, 97])
  for (const { resource } of collection.entry) {
    assert.equal(resource.subject.reference, publication.patientReference)
    assert.equal(resource.device.reference, 'Device/' + fixtures.wearableUuid)
    assert.equal(resource.status, 'preliminary')
    assert.equal(Date.parse(resource.effectiveDateTime), Date.parse(fixtures.organizationScopedResources.slotStart))
  }
})

test('rejects an unbound, empty, or ambiguous collection before transport', () => {
  for (const changes of [
    { patientReference: 'Patient/_search' },
    { deviceReference: 'urn:uuid:foreign' },
    { readings: [] },
    { readings: [publication.readings[0], publication.readings[0]] },
  ]) assert.throws(() => buildDeviceObservationPublication({ ...publication, ...changes }), TypeError)
})
