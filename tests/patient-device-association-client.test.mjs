// Flow contract: both portal BFFs list, associate and disassociate through the same patient-scoped client.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DeviceClaim, DeviceUseStatementClaim as association } from 'fhir-data-utils-ts/claims'
import { REPOSITORY_SAFE_EXAMPLES as example } from 'sos-data-utils-ts/repository-privacy'
import { createPatientDeviceAssociationClient } from '../dist/patient-device-association-client.js'

const subjectDid = example.subjectCardProviders.humanIndexDid
const context = { subjectDid, tenantId: example.tenantId, jurisdiction: 'CA-BC', sector: 'health-care' }
const deviceId = example.organizationScopedResources.placeUuid
const deviceReference = `urn:uuid:${deviceId}`
const associationId = example.resourceUuid
const intent = { associationId, deviceReference }
const effectiveFrom = example.organizationScopedResources.slotStart
const path = `/${context.tenantId}/cds-CA-BC/v1/health-care/individual/org.hl7.fhir.api/DeviceUseStatement/_association`

const bundle = resource => ({ resourceType: 'Bundle', type: 'collection', entry: [{ resource }] })
const link = (status = 'active', subject = subjectDid) => ({
  resourceType: 'DeviceUseStatement',
  id: associationId,
  meta: { claims: { [association.Identifier]: associationId, [association.Subject]: subject,
    [association.Device]: deviceReference, [association.Status]: status, [association.TimingDateTime]: effectiveFrom } },
})

test('uses the exact provider path and pinned subject for device choices, active associations and both mutations', async () => {
  const { signal } = new AbortController()
  const replies = [
    bundle({ resourceType: 'Device', id: deviceId, meta: { claims: {
      [DeviceClaim.Identifier]: deviceReference, [DeviceClaim.DeviceName]: 'Temperature monitor',
    } } }),
    bundle(link()),
    link(),
    link('stopped'),
  ]
  const calls = []
  const client = createPatientDeviceAssociationClient(context, async (url, options) => {
    calls.push({ url, ...options })
    return Response.json(replies.shift())
  })
  assert.deepEqual(await client.listAvailable(signal), [{ deviceReference, name: 'Temperature monitor' }])
  const active = { ...intent, subjectDid, status: 'active', effectiveFrom }
  assert.deepEqual(await client.list(), [active])
  assert.deepEqual(await client.associate({ ...intent, subjectDid: example.subjectCardProviders.animalIndexDid }), active)
  assert.deepEqual(await client.disassociate(intent), { ...active, status: 'stopped' })
  const query = new URLSearchParams({ subjectDid })
  const write = { ...intent, subjectDid }
  assert.deepEqual(calls, [
    { url: `${path}?${query}&available=true`, method: 'GET', signal },
    { url: `${path}?${query}`, method: 'GET' },
    { url: path, method: 'PUT', body: write },
    { url: path, method: 'DELETE', body: write },
  ])
})

test('preserves denied responses and rejects malformed or cross-patient records', async () => {
  const replies = [
    new Response(null, { status: 403 }),
    Response.json(bundle(link('active', example.subjectCardProviders.animalIndexDid))),
    Response.json({ resourceType: 'Bundle', type: 'collection', entry: [] }),
    Response.json(link()),
  ]
  const client = createPatientDeviceAssociationClient(context, async () => replies.shift())
  await assert.rejects(client.listAvailable(), { status: 403 })
  await assert.rejects(client.list(), /patient device association/iu)
  assert.deepEqual(await client.list(), [])
  await assert.rejects(client.disassociate(intent), /patient device association/iu)
})

test('rejects routing syntax before the transport can send a request', () => {
  const transport = () => assert.fail('transport should not run with invalid routing')
  assert.throws(() => createPatientDeviceAssociationClient({ ...context, tenantId: undefined }, transport), /provider route/iu)
  assert.throws(() => createPatientDeviceAssociationClient({ ...context, tenantId: '../../other' }, transport), /provider route/iu)
})
