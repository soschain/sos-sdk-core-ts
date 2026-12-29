import { CommunicationClaim, ResourceTypesFhirR4 } from 'fhir-data-utils-ts'
import {
  normalizeVitalSignDeviceBatch, projectVitalSignObservationR4, type VitalSignDeviceReading,
} from 'fhir-data-utils-ts/vital-sign-observations'
import { BundleEditor, BundleOperations, BundleTypes } from 'sos-data-utils-ts/bundle-contract'
import { HealthcareCoreSections } from 'sos-data-utils-ts/healthcare-sections'
import { isPatientDeviceAssociationId, isPatientDeviceReference } from './patient-device-association-directory.js'

export type DeviceObservationPublication = Readonly<{
  communicationId: string
  subjectDid: string
  patientReference: string
  deviceReference: string
  readings: readonly VitalSignDeviceReading[]
}>

const resourceId = /^[A-Za-z0-9.-]{1,64}$/u
const didWeb = /^did:web:[^\s/?#]{1,1015}$/u

/** Builds the claims-first Communication for an authenticated registered publisher.
 * The Gateway independently validates the sender, patient and active device assignment. */
export function buildDeviceObservationPublication(input: DeviceObservationPublication) {
  if (!isPatientDeviceAssociationId(input.communicationId) || !didWeb.test(input.subjectDid)
    || !input.patientReference.startsWith('Patient/') || !resourceId.test(input.patientReference.slice(8))
    || !isPatientDeviceReference(input.deviceReference)
    || !input.readings.length || input.readings.some(reading => !resourceId.test(reading.entryId))) {
    throw new TypeError('device_observation_publication_invalid')
  }

  const observations = normalizeVitalSignDeviceBatch({
    subjectReference: input.patientReference,
    deviceReference: `Device/${input.deviceReference.slice('urn:uuid:'.length)}`,
    readings: input.readings,
  })
  const collection = {
    resourceType: ResourceTypesFhirR4.Bundle,
    type: BundleTypes.collection,
    entry: observations.map(observation => ({ resource: projectVitalSignObservationR4(observation) })),
  }
  const bytes = new TextEncoder().encode(JSON.stringify(collection))
  const attachment = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))

  const bundle = new BundleEditor()
    .setBundleOperation(BundleOperations.create)
    .setBundleType(BundleTypes.batch)
    .setAllowedResourceType(ResourceTypesFhirR4.Communication)
  bundle.newEntry(input.communicationId)
    .setClaim(CommunicationClaim.Identifier, `urn:uuid:${input.communicationId}`)
    .setClaim(CommunicationClaim.Subject, input.subjectDid)
    .setClaim(CommunicationClaim.Status, 'completed')
    .setClaim(CommunicationClaim.Topic, HealthcareCoreSections.MedicalDevices.attributeValue)
    .setClaim(CommunicationClaim.ContentAttachmentType, 'application/fhir+json')
    .setClaim(CommunicationClaim.ContentAttachmentData, attachment)
    .create()
  return bundle.buildJsonApi()
}
