// Flow contract: incident capture retains its existing compatibility route. The registered incident reader uses only the scoped shared Observation GET and preserves denied, missing and fresh reading outcomes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ObservationClaim } from 'fhir-data-utils-ts/vital-sign-observations';
import { REPOSITORY_SAFE_EXAMPLES as safe } from 'sos-data-utils-ts/repository-privacy';
import {
  INCIDENT_DEVICE_CAPTURE_EXAMPLE, INCIDENT_DEVICE_READ_EXAMPLE,
} from 'sos-data-utils-ts/gateway-resource-flow-examples';
import * as incidentDevices from '../dist/incident-device-client.js';

const { createIncidentDeviceClient } = incidentDevices;

const context = { tenantId: safe.tenantId, jurisdiction: 'CA-BC', sector: 'health-care' };

test('posts to the two canonical operations without altering requests or swallowing authorization failure', async () => {
  const calls = [];
  const client = createIncidentDeviceClient(context, async (path, body, signal) => {
    calls.push({ path, body, signal });
    return new Response(null, { status: calls.length === 1 ? 204 : 403 });
  });
  const { signal } = new AbortController();
  await client.capture(INCIDENT_DEVICE_CAPTURE_EXAMPLE, signal);
  await assert.rejects(client.latest(INCIDENT_DEVICE_READ_EXAMPLE), { status: 403 });
  assert.equal(calls[0].body, INCIDENT_DEVICE_CAPTURE_EXAMPLE);
  assert.equal(calls[0].signal, signal);
  assert.match(calls[0].path, /\/Observation\/_incident-capture$/u);
  assert.match(calls[1].path, /\/Observation\/_incident-latest$/u);
});

test('returns authorized readings with their source and resolves an empty response to no signal', async () => {
  const feed = { sourceId: 'regional-vault', resource: INCIDENT_DEVICE_CAPTURE_EXAMPLE.resource };
  const queue = [
    Response.json(feed),
    new Response(null, { status: 204 }),
    Response.json({ ...feed, resource: { resourceType: 'Observation', valueQuantity: { value: 76 } } }),
  ];
  const client = createIncidentDeviceClient(context, async () => queue.shift());
  assert.equal((await client.latest(INCIDENT_DEVICE_READ_EXAMPLE)).resource.meta.claims[ObservationClaim.ValueQuantityNumber],
    feed.resource.meta.claims[ObservationClaim.ValueQuantityNumber]);
  assert.equal(await client.latest(INCIDENT_DEVICE_READ_EXAMPLE), undefined);
  await assert.rejects(client.latest(INCIDENT_DEVICE_READ_EXAMPLE), /observation/i);
});

test('the registered incident reader uses the shared Observation GET with only the selected subject and incident', async () => {
  const input = INCIDENT_DEVICE_READ_EXAMPLE;
  const feed = { sourceId: 'regional-vault', resource: INCIDENT_DEVICE_CAPTURE_EXAMPLE.resource };
  const queued = [Response.json(feed), new Response(null, { status: 204 }), new Response(null, { status: 403 })];
  const calls = [];
  const reader = incidentDevices.createIncidentDeviceObservationReader(context, async (path, options) => {
    calls.push({ url: new URL(path, safe.httpsBaseUrl), options });
    return queued.shift();
  });
  const { signal } = new AbortController();
  assert.deepEqual(await reader.latest(input, signal), feed);
  assert.equal(await reader.latest(input), undefined);
  await assert.rejects(reader.latest(input), { status: 403 });
  assert.equal(calls.length, 3, 'A denial must not fall back to the legacy operation or the routine history.');
  for (const { url, options } of calls) {
    assert.equal(url.pathname, `/${context.tenantId}/cds-${context.jurisdiction}/v1/${context.sector}/individual/org.hl7.fhir.api/Observation/_patient-device`);
    assert.deepEqual(Object.fromEntries(url.searchParams), input);
    assert.equal(url.searchParams.size, 2);
    assert.equal(options.method, 'GET');
    assert.equal(options.body, undefined);
  }
  assert.equal(calls[0].options.signal, signal);
});

test('the registered incident reader rejects malformed readings and does not expose a routine search result', async () => {
  const feed = { sourceId: 'regional-vault', resource: INCIDENT_DEVICE_CAPTURE_EXAMPLE.resource };
  const queued = [
    Response.json({ resourceType: 'Bundle', type: 'searchset', entry: [{ resource: feed.resource }] }),
    Response.json({ ...feed, resource: { ...feed.resource, id: 'wrong-observation-id' } }),
  ];
  const reader = incidentDevices.createIncidentDeviceObservationReader(context, async () => queued.shift());
  await assert.rejects(reader.latest(INCIDENT_DEVICE_READ_EXAMPLE), /observation/i);
  await assert.rejects(reader.latest(INCIDENT_DEVICE_READ_EXAMPLE), /observation/i);
});
