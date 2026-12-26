import { ClaimConsent, CommunicationClaim, ConsentDecisions, FhirCodeSystems, ResourceTypesFhirR4 } from 'fhir-data-utils-ts'
import { HttpRequestMethods } from 'sos-data-utils-ts/bff-wire-contract'
import { BundleTypes } from 'sos-data-utils-ts/bundle-contract'

const responseType = 'QuestionnaireResponse'
const attachmentType = 'application/fhir+json'
const batchReference = `${responseType}/_batch`
export const emergencyPanelDraftCategory = 'urn:soschain:emergency-panel-operation|edit-draft'

type EmergencyPanelResponse = Readonly<{
  resourceType: typeof responseType
  id: string
  meta: Readonly<{ claims: Readonly<Record<string, readonly string[]>> }>
}>

export type EmergencyPanelConsentAudience = Readonly<{
  organizationDid: string
  jurisdiction: string
  roleClaim: string
}>

type EmergencyPanelConsentOperation =
  | Readonly<{ kind: 'approve'; revision: number; audience: EmergencyPanelConsentAudience }>
  | Readonly<{ kind: 'withdraw'; audience: EmergencyPanelConsentAudience }>
  | Readonly<{ kind: 'set-draft-editor'; editorDid: string; allowed: boolean }>

export type EmergencyPanelRequestInput = Readonly<{
  subject: string
  sender: string
  panelCode: string
  mode?: 'delegated-draft'
  operation: Readonly<{ kind: 'read' }> |
    Readonly<{ kind: 'write'; revision: number; resource: EmergencyPanelResponse }> |
    EmergencyPanelConsentOperation
}>

export function buildEmergencyPanelRequest({ subject, sender, panelCode, operation, mode }: EmergencyPanelRequestInput) {
  if (!subject || !sender || /\s/u.test(subject) || /\s/u.test(sender)) {
    throw new TypeError('emergency_panel_subject_and_sender_required')
  }
  if (!/^[0-9]{1,8}-[0-9]$/u.test(panelCode)) throw new TypeError('emergency_panel_code_invalid')
  if (mode === 'delegated-draft' && operation.kind !== 'read' && operation.kind !== 'write') {
    throw new TypeError('emergency_panel_delegated_operation_invalid')
  }
  const topic = `${FhirCodeSystems.Loinc}|${panelCode}`
  const command = buildCommand(operation, subject, topic)
  const buffer = new TextEncoder().encode(JSON.stringify({ resourceType: ResourceTypesFhirR4.Bundle, type: BundleTypes.batch, data: [command] }))
  const claims = {
    [CommunicationClaim.ContentReference]: batchReference,
    [CommunicationClaim.Subject]: subject,
    [CommunicationClaim.Sender]: sender,
    [CommunicationClaim.Topic]: topic,
    ...(mode === 'delegated-draft' && { [CommunicationClaim.Category]: emergencyPanelDraftCategory }),
    [CommunicationClaim.ContentAttachmentType]: attachmentType,
    [CommunicationClaim.ContentAttachmentData]: btoa(Array.from(buffer, byte => String.fromCharCode(byte)).join('')),
  }
  return { body: { data: [{
    type: ResourceTypesFhirR4.Communication,
    resource: { resourceType: ResourceTypesFhirR4.Communication, meta: { claims } },
  }] } }
}

function buildCommand(operation: EmergencyPanelRequestInput['operation'], subject: string, topic: string) {
  switch (operation.kind) {
    case 'read':
      return { type: responseType, request: { method: HttpRequestMethods.Get, url: responseType } }
    case 'write':
      return buildWrite(operation.revision, operation.resource)
    case 'approve':
    case 'withdraw':
      return buildConsent(operation, subject, topic)
    case 'set-draft-editor': {
      if (!/^did:web:[^\s/?#]{1,512}$/u.test(operation.editorDid) || typeof operation.allowed !== 'boolean') {
        throw new TypeError('emergency_panel_editor_invalid')
      }
      const type = ResourceTypesFhirR4.Consent
      return { type, request: { method: HttpRequestMethods.Put, url: type }, resource: { resourceType: type, meta: { claims: {
        [ClaimConsent.subject]: [subject],
        [ClaimConsent.action]: [topic],
        [ClaimConsent.actorIdentifier]: [operation.editorDid],
        [ClaimConsent.category]: [emergencyPanelDraftCategory],
        [ClaimConsent.decision]: [operation.allowed ? ConsentDecisions.Permit : ConsentDecisions.Deny],
      } } } }
    }
  }
}

function buildConsent(operation: Exclude<EmergencyPanelConsentOperation, { kind: 'set-draft-editor' }>, subject: string, topic: string) {
  const { organizationDid, jurisdiction, roleClaim } = operation.audience
  if (!/^did:web:[^\s/?#]+$/u.test(organizationDid) || !/^[A-Z]{2}(?:-[A-Z0-9]{1,3})?$/u.test(jurisdiction)
    || !/^ISCO-08\|[0-9]{4}$/u.test(roleClaim)) {
    throw new TypeError('emergency_panel_audience_invalid')
  }
  const type = ResourceTypesFhirR4.Consent
  const request: { method: typeof HttpRequestMethods.Put; url: typeof type; ifMatch?: string } = { method: HttpRequestMethods.Put, url: type }
  if (operation.kind === 'approve') {
    if (!Number.isSafeInteger(operation.revision) || operation.revision < 1) {
      throw new TypeError('emergency_panel_revision_invalid')
    }
    request.ifMatch = `W/"${operation.revision}"`
  }
  const place = `urn:iso:${jurisdiction.includes('-') ? '3166-2' : '3166'}:${jurisdiction}`
  const claims = {
    [ClaimConsent.subject]: [subject],
    [ClaimConsent.action]: [topic],
    [ClaimConsent.actorIdentifier]: [organizationDid, place],
    [ClaimConsent.actorRole]: [roleClaim],
    [ClaimConsent.decision]: [operation.kind === 'approve' ? ConsentDecisions.Permit : ConsentDecisions.Deny],
  }
  return { type, request, resource: { resourceType: type, meta: { claims } } }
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
