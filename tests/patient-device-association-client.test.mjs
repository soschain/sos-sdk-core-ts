// Flow contract: both portal BFFs use one patient-scoped client for device assignments, retained reading sources, versioned observation pages and exact audited withdrawals. Monitoring pages are bound to the selected patient, provider and controller transport. Device pages expose only safe HTTPS capability links.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CommunicationClaim as communication, DeviceClaim, DeviceUseStatementClaim as association } from 'fhir-data-utils-ts/claims'
import { HealthcareCoreSections } from 'sos-data-utils-ts/healthcare-sections'
import { normalizeVitalSignDeviceBatch } from 'fhir-data-utils-ts/vital-sign-observations'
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

test('reads a monitoring Communication and rejects foreign patients or continuations', async () => {
  const monitoringPath = path.replace('DeviceUseStatement/_association', 'Communication/_patient-device-monitoring')
  const cursor = 'a'.repeat(43)
  const query = new URLSearchParams({subjectDid})
  const clinicDid = example.didWeb
  const claims = {
    [communication.Identifier]: `urn:uuid:${example.wearableUuid}`, [communication.Subject]: subjectDid,
    [communication.Status]: 'completed', [communication.Sender]: clinicDid,
    [communication.Topic]: HealthcareCoreSections.MedicalDevices.attributeValue, [communication.Sent]: effectiveFrom,
    [communication.About]: `DeviceUseStatement/${associationId},Device/${deviceId}`,
    [communication.ContentString]: 'Clinical monitoring started.',
  }
  const page = (resourceClaims, link) => ({
    resourceType: 'Bundle', type: 'searchset',
    entry: [{resource: {resourceType: 'Communication', id: example.wearableUuid, meta: {claims: resourceClaims}}}],
    ...(link && {link: [{relation: 'next', url: link}]}),
  })
  const replies = [
    page(claims, `${monitoringPath}?${query}&after=${cursor}`),
    page({...claims, [communication.Subject]: example.subjectCardProviders.animalIndexDid}),
    page(claims, `https://untrusted.example${monitoringPath}?${query}&after=${cursor}`),
  ]
  const calls = []
  const client = createPatientDeviceAssociationClient(context, async (url) => {
    calls.push(url)
    return Response.json(replies.shift())
  })
  assert.deepEqual(await client.listMonitoringNotices(), {notices: [{
    id: example.wearableUuid, clinicDid, createdAt: effectiveFrom, kind: 'monitoring-started', associationId, deviceReference,
  }], next: cursor})
  await assert.rejects(client.listMonitoringNotices(cursor), /monitoring communication/iu)
  await assert.rejects(client.listMonitoringNotices(), /continuation/iu)
  assert.deepEqual(calls, [`${monitoringPath}?${query}`, `${monitoringPath}?${query}&after=${cursor}`, `${monitoringPath}?${query}`])
})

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

test('reads an exact device page and refuses an off-route continuation or another device', async () => {
  const observationPath = path.replace('DeviceUseStatement/_association', 'Observation/_patient-device')
  const query = new URLSearchParams({ subjectDid, deviceReference })
  const next = example.resourceUuid
  const source = `Device/${deviceId}`
  const [observation] = normalizeVitalSignDeviceBatch({
    subjectReference: `Patient/${associationId}`, deviceReference: source,
    readings: [{ kind: 'temperature', value: 38, measuredAt: effectiveFrom, entryId: associationId }],
  })
  const response = (url, graph = observation, versionId) => ({
    resourceType: 'Bundle', type: 'searchset',
    entry: [{ resource: { id: associationId, resourceType: 'Observation', meta: { versionId, claims: graph.primary.claims } } }],
    ...(url && { link: [{ relation: 'next', url }] }),
  })
  const replies = [
    response(`${observationPath}?${query}&after=${next}`, observation, '0'), response(),
    response(`https://foreign.example${observationPath}?${query}&after=${next}`),
    response(undefined, normalizeVitalSignDeviceBatch({
      subjectReference: `Patient/${associationId}`, deviceReference: `Device/${associationId}`,
      readings: [{ kind: 'temperature', value: 38, measuredAt: effectiveFrom, entryId: associationId }],
    })[0]),
    response(undefined, observation, '-1'),
  ]
  const calls = []
  const client = createPatientDeviceAssociationClient(context, async url => {
    calls.push(url)
    return Response.json(replies.shift())
  })
  const page = await client.readObservationPage({ deviceReference })
  assert.equal(page.next, next)
  assert.deepEqual(page.observations[0].device, { reference: source })
  assert.equal(page.observations[0].valueQuantity.value, 38)
  assert.deepEqual(page.observations[0].meta, { versionId: '0' })
  const legacy = await client.readObservationPage({ deviceReference, after: next })
  assert.equal(legacy.next, undefined)
  assert.equal(legacy.observations[0].meta, undefined)
  assert.deepEqual(calls, [`${observationPath}?${query}`, `${observationPath}?${query}&after=${next}`])
  await assert.rejects(client.readObservationPage({ deviceReference }), /continuation/u)
  await assert.rejects(client.readObservationPage({ deviceReference }), /device observation/u)
  await assert.rejects(client.readObservationPage({ deviceReference }), /device observation/u)
})

test('preserves the public capability link on an exact device page without fetching it', async () => {
  const href = 'https://manufacturer.example/monitoring/version-2.json'
  const replies = [
    `<${href}>; rel="describedby"`,
    '<https://account:credential@manufacturer.example/description>; rel="describedby"',
    '<http://manufacturer.example/description>; rel="describedby"',
    `<${href}>; rel="alternate"`,
    undefined,
  ]
  const client = createPatientDeviceAssociationClient(context, async () => {
    const link = replies.shift()
    return Response.json({ resourceType: 'Bundle', type: 'searchset', entry: [] },
      link ? { headers: { Link: link } } : undefined)
  })
  assert.deepEqual(await client.readObservationPage({ deviceReference }), {
    observations: [], next: undefined, observationDefinitionUrl: href,
  })
  for (let index = 0; index < 4; index++) {
    assert.deepEqual(await client.readObservationPage({ deviceReference }), { observations: [], next: undefined })
  }
})

test('follows retained reading sources only on the selected patient and provider', async () => {
  const observationPath = path.replace('DeviceUseStatement/_association', 'Observation/_patient-device')
  const sources = `${observationPath}?${new URLSearchParams({ subjectDid, sources: 'true' })}`
  const page = (next, entries = []) => Response.json({ resourceType: 'Bundle', type: 'searchset', entry: entries,
    ...(next && { link: [{ relation: 'next', url: next }] }) })
  const source = { resource: { resourceType: 'Device', id: deviceId, meta: { claims: { [DeviceClaim.Identifier]: deviceReference } } } }
  const replies = [page(`${sources}&after=${deviceId}`, [source]), page(undefined),
    page(`${observationPath}?${new URLSearchParams({ subjectDid, deviceReference, after: deviceId })}`),
    page(`${sources}&after=${deviceId}`), page(undefined, [source, source])]
  const calls = []
  const client = createPatientDeviceAssociationClient(context, async (url, options) => {
    calls.push({ url, ...options })
    return replies.shift()
  })
  assert.deepEqual(await client.listObservationSources(), { devices: [{ deviceReference }], next: deviceId })
  assert.deepEqual(await client.listObservationSources(deviceId), { devices: [], next: undefined })
  assert.deepEqual(calls, [{ url: sources, method: 'GET' }, { url: `${sources}&after=${deviceId}`, method: 'GET' }])
  await assert.rejects(client.listObservationSources(), /continuation/u)
  await assert.rejects(client.listObservationSources(deviceId), /continuation/u)
  await assert.rejects(client.listObservationSources(), /duplicate/u)
})

test('submits the exact observation revisions and rejects a receipt for another patient or selection', async () => {
  const selection = {
    operationId: example.organizationScopedResources.serviceUuid, deviceReference, reason: 'incorrect-patient',
    observations: [{ id: associationId, revision: 0 }],
  }
  const receipt = {
    ...selection, subjectReference: subjectDid, actorReference: example.didWeb, recordedAt: effectiveFrom,
    observations: [{ id: associationId, previousRevision: 0, status: 'entered-in-error' }],
  }
  const replies = [
    Response.json(receipt),
    Response.json({ ...receipt, subjectReference: example.subjectCardProviders.animalIndexDid }),
    Response.json({ ...receipt, observations: [{ ...receipt.observations[0], previousRevision: 1 }] }),
    new Response(null, { status: 409 }),
  ]
  const calls = []
  const client = createPatientDeviceAssociationClient(context, async (url, options) => {
    calls.push({ url, ...options })
    return replies.shift()
  })
  assert.deepEqual(await client.withdrawObservations({ ...selection, subjectDid: example.subjectCardProviders.animalIndexDid }), receipt)
  assert.deepEqual(calls[0], {
    url: path.replace('DeviceUseStatement/_association', 'Observation/_patient-device'),
    method: 'DELETE', body: { ...selection, subjectDid },
  })
  await assert.rejects(client.withdrawObservations(selection), /withdrawal receipt/u)
  await assert.rejects(client.withdrawObservations(selection), /withdrawal receipt/u)
  await assert.rejects(client.withdrawObservations(selection), { status: 409 })
  await assert.rejects(client.withdrawObservations({ ...selection, observations: [] }), /select distinct device observations/iu)
  assert.equal(calls.length, 4)
})

test('projects linked reduced measurements into the one visible device Observation', async () => {
  const [panel] = normalizeVitalSignDeviceBatch({
    subjectReference: `Patient/${associationId}`, deviceReference: `Device/${deviceId}`,
    readings: [{ kind: 'blood-pressure', systolic: 120, diastolic: 80, measuredAt: effectiveFrom, entryId: associationId }],
  })
  const entries = panel.entries.map((item, index) => ({
    resource: { resourceType: item.resourceType, id: item.entryId, meta: { claims: item.claims } },
    search: { mode: index === 0 ? 'match' : 'include' },
  }))
  const client = createPatientDeviceAssociationClient(context, async () =>
    Response.json({ resourceType: 'Bundle', type: 'searchset', entry: entries }))
  const page = await client.readObservationPage({ deviceReference })
  assert.equal(page.observations.length, 1)
  assert.deepEqual(page.observations[0].component.map(item => item.valueQuantity.value), [120, 80])
  entries.pop()
  await assert.rejects(client.readObservationPage({ deviceReference }), /component/u)
})
