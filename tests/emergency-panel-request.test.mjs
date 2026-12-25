// Flow contract: the requester points to exactly one coded emergency panel and the operational request carries a bounded claims-first Bundle.
import assert from 'node:assert/strict'
import test from 'node:test'
import { CommunicationClaim, FhirCodeSystems } from 'fhir-data-utils-ts'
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
