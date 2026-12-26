// Flow contract: claims-only requests target one coded emergency panel. Draft delegation is explicit and never grants audience disclosure.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ClaimConsent, CommunicationClaim, ConsentDecisions, FhirCodeSystems } from 'fhir-data-utils-ts'
import { REPOSITORY_SAFE_EXAMPLES as example } from 'sos-data-utils-ts/repository-privacy'
import * as sdk from '../dist/index.js'

const input = { subject: `Patient/${example.resourceUuid}`, sender: example.didWeb, panelCode: '93165-9' }

test('builds a coded panel draft lookup without requiring a response identifier from the caller', () => {
  const message = sdk.buildEmergencyPanelRequest({ ...input, operation: { kind: 'read' } })
  const [entry] = message.body.data
  const claims = entry.resource.meta.claims
  assert.equal(claims[CommunicationClaim.Subject], input.subject)
  assert.equal(claims[CommunicationClaim.Sender], input.sender)
  assert.equal(claims[CommunicationClaim.Topic], `${FhirCodeSystems.Loinc}|${input.panelCode}`)
  assert.equal(claims[CommunicationClaim.ContentReference], 'QuestionnaireResponse/_batch')
  const batch = JSON.parse(Buffer.from(claims[CommunicationClaim.ContentAttachmentData], 'base64'))
  assert.deepEqual(batch.data, [{ type: 'QuestionnaireResponse', request: { method: 'GET', url: 'QuestionnaireResponse' } }])
  assert.throws(() => sdk.buildEmergencyPanelRequest({ ...input, panelCode: '*' , operation: { kind: 'read' } }), /panel/u)
})

test('builds a revision-bound write from claims without including native response fields', () => {
  const resource = {
    id: example.resourceUuid,
    resourceType: 'QuestionnaireResponse',
    meta: { claims: { 'QuestionnaireResponse.subject.reference': [input.subject] } },
  }
  const operation = { kind: 'write', revision: 3, resource }
  const [entry] = sdk.buildEmergencyPanelRequest({ ...input, operation }).body.data
  const payload = entry.resource.meta.claims[CommunicationClaim.ContentAttachmentData]
  const [write] = JSON.parse(Buffer.from(payload, 'base64')).data
  assert.deepEqual(write.request, { method: 'PUT', url: `QuestionnaireResponse/${resource.id}`, ifMatch: 'W/"3"' })
  assert.deepEqual(write.resource, resource)
  assert.throws(() => sdk.buildEmergencyPanelRequest({ ...input, operation: { ...operation, revision: -1 } }), /revision/u)
  assert.throws(() => sdk.buildEmergencyPanelRequest({ ...input, operation: { ...operation, resource: { ...resource, status: 'completed' } } }), /claims/u)
})

test('shares the exact approved panel revision and can withdraw the same audience', () => {
  const audience = { organizationDid: example.didWeb, jurisdiction: 'ES-MD', roleClaim: 'ISCO-08|5412' }
  const command = operation => {
    const [entry] = sdk.buildEmergencyPanelRequest({ ...input, operation }).body.data
    return JSON.parse(Buffer.from(entry.resource.meta.claims[CommunicationClaim.ContentAttachmentData], 'base64')).data[0]
  }
  const grant = command({ kind: 'approve', revision: 3, audience })
  assert.deepEqual(grant.request, { method: 'PUT', url: 'Consent', ifMatch: 'W/"3"' })
  assert.deepEqual(grant.resource.meta.claims, {
    [ClaimConsent.subject]: [input.subject], [ClaimConsent.action]: [`${FhirCodeSystems.Loinc}|${input.panelCode}`],
    [ClaimConsent.actorIdentifier]: [audience.organizationDid, 'urn:iso:3166-2:ES-MD'],
    [ClaimConsent.actorRole]: [audience.roleClaim], [ClaimConsent.decision]: [ConsentDecisions.Permit],
  })
  const revoked = command({ kind: 'withdraw', audience })
  assert.deepEqual(revoked.request, { method: 'PUT', url: 'Consent' })
  assert.deepEqual(revoked.resource.meta.claims[ClaimConsent.decision], [ConsentDecisions.Deny])
  assert.throws(() => command({ kind: 'approve', revision: 0, audience }), /revision/u)
})

test('names one draft editor and marks delegated reads separately from responder disclosure', () => {
  const editorDid = `${example.didWeb}:employee:synthetic:ISCO-08%7C3258`
  const [entry] = sdk.buildEmergencyPanelRequest({
    ...input, operation: { kind: 'set-draft-editor', editorDid, allowed: true },
  }).body.data
  const [grant] = JSON.parse(Buffer.from(entry.resource.meta.claims[CommunicationClaim.ContentAttachmentData], 'base64')).data
  assert.deepEqual(grant.request, { method: 'PUT', url: 'Consent' })
  assert.deepEqual(grant.resource.meta.claims, {
    [ClaimConsent.subject]: [input.subject],
    [ClaimConsent.action]: [`${FhirCodeSystems.Loinc}|${input.panelCode}`],
    [ClaimConsent.actorIdentifier]: [editorDid],
    [ClaimConsent.category]: ['urn:soschain:emergency-panel-operation|edit-draft'],
    [ClaimConsent.decision]: [ConsentDecisions.Permit],
  })
  const [read] = sdk.buildEmergencyPanelRequest({
    ...input, sender: editorDid, operation: { kind: 'read' }, mode: 'delegated-draft',
  }).body.data
  assert.equal(read.resource.meta.claims[CommunicationClaim.Category], 'urn:soschain:emergency-panel-operation|edit-draft')
  assert.throws(() => sdk.buildEmergencyPanelRequest({
    ...input, mode: 'delegated-draft', operation: { kind: 'set-draft-editor', editorDid, allowed: true },
  }), /delegated/u)
})
