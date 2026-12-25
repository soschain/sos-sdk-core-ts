import { CommunicationClaim, FhirCodeSystems, ResourceTypesFhirR4 } from 'fhir-data-utils-ts'
import { HttpRequestMethods } from 'sos-data-utils-ts/bff-wire-contract'
import { BundleTypes } from 'sos-data-utils-ts/bundle-contract'

const responseType = 'QuestionnaireResponse'
const attachmentType = 'application/fhir+json'
const batchReference = `${responseType}/_batch`

type EmergencyPanelResponse = Readonly<{
  resourceType: typeof responseType
  id: string
  meta: Readonly<{ claims: Readonly<Record<string, readonly string[]>> }>
}>

export type EmergencyPanelRequestInput = Readonly<{
  subject: string
  sender: string
  panelCode: string
  operation: Readonly<{ kind: 'read' }> |
    Readonly<{ kind: 'write'; revision: number; resource: EmergencyPanelResponse }>
}>

export function buildEmergencyPanelRequest({ subject, sender, panelCode, operation }: EmergencyPanelRequestInput) {
  if (!subject || !sender || /\s/u.test(subject) || /\s/u.test(sender)) {
    throw new TypeError('emergency_panel_subject_and_sender_required')
  }
  if (!/^[0-9]{1,8}-[0-9]$/u.test(panelCode)) throw new TypeError('emergency_panel_code_invalid')
  const command = operation.kind === 'read'
    ? { type: responseType, request: { method: HttpRequestMethods.Get, url: responseType } }
    : buildWrite(operation.revision, operation.resource)
  const buffer = new TextEncoder().encode(JSON.stringify({ resourceType: ResourceTypesFhirR4.Bundle, type: BundleTypes.batch, data: [command] }))
  const claims = {
    [CommunicationClaim.ContentReference]: batchReference,
    [CommunicationClaim.Subject]: subject,
    [CommunicationClaim.Sender]: sender,
    [CommunicationClaim.Topic]: `${FhirCodeSystems.Loinc}|${panelCode}`,
    [CommunicationClaim.ContentAttachmentType]: attachmentType,
    [CommunicationClaim.ContentAttachmentData]: btoa(Array.from(buffer, byte => String.fromCharCode(byte)).join('')),
  }
  return { body: { data: [{
    type: ResourceTypesFhirR4.Communication,
    resource: { resourceType: ResourceTypesFhirR4.Communication, meta: { claims } },
  }] } }
}

function buildWrite(revision: number, resource: EmergencyPanelResponse) {
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER) {
    throw new TypeError('emergency_panel_revision_invalid')
  }
  if (resource.resourceType !== responseType || !/^[A-Za-z0-9.-]{1,64}$/u.test(resource.id)
    || Object.keys(resource).some(key => key !== 'resourceType' && key !== 'id' && key !== 'meta')
    || !resource.meta?.claims || Object.keys(resource.meta).length !== 1) {
    throw new TypeError('emergency_panel_claims_resource_invalid')
  }
  return { type: responseType, request: { method: HttpRequestMethods.Put, url: `${responseType}/${resource.id}`, ifMatch: `W/"${revision}"` }, resource }
}
