// Flow contract: both portal backends use the same incident device wire contract and preserve denied, missing, and fresh reading outcomes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ObservationClaim } from 'fhir-data-utils-ts/vital-sign-observations';
import { REPOSITORY_SAFE_EXAMPLES as safe } from 'sos-data-utils-ts/repository-privacy';
import {
  INCIDENT_DEVICE_CAPTURE_EXAMPLE, INCIDENT_DEVICE_READ_EXAMPLE,
} from 'sos-data-utils-ts/gateway-resource-flow-examples';
import { createIncidentDeviceClient } from '../dist/incident-device-client.js';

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
