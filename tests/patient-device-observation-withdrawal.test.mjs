// Flow contract: current authority over the exact patient's device readings precedes an atomic, auditable withdrawal without modifying the measured data.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ObservationStatuses } from 'fhir-data-utils-ts'
import { REPOSITORY_SAFE_EXAMPLES as examples } from 'sos-data-utils-ts/repository-privacy'
import { createPatientDeviceObservationWithdrawal } from '../dist/patient-device-observation-withdrawal.js'

const subjectReference = examples.subjectCardProviders.humanIndexDid
const differentSubject = examples.subjectCardProviders.animalIndexDid
const deviceReference = `urn:uuid:${examples.wearableUuid}`
const id = examples.resourceUuid
const operationId = examples.organizationScopedResources.placeUuid
const recordedAt = new Date('2026-12-05T18:00:00Z')
const observation = { id, revision: 3, subjectReference, deviceReference, status: ObservationStatuses.Final, measuredAt: '2026-12-04T18:00:00Z' }
const request = { operationId, subjectReference, deviceReference, reason: 'incorrect-patient', observations: [{ id, revision: 3 }] }

function fixture(initial = [observation]) {
  const records = new Map(initial.map(record => [record.id, { ...record }]))
  const receipts = new Map()
  let allowed = true
  let actor = examples.didWeb
  let inside = false
  const transaction = {
    async read(id) { assert.ok(inside); return records.get(id) },
    async readReceipt(id) { assert.ok(inside); return receipts.get(id) },
    async commit(receipt) {
      assert.ok(inside)
      for (const entry of receipt.observations) {
        const previous = records.get(entry.id)
        records.set(entry.id, { ...previous, status: entry.status, revision: entry.previousRevision + 1 })
      }
      receipts.set(receipt.operationId, receipt)
    },
  }
  const service = createPatientDeviceObservationWithdrawal({
    async transact(operation) {
      assert.equal(inside, false)
      inside = true
      try { return await operation(transaction) } finally { inside = false }
    },
    async authorize(tx, scope) {
      assert.equal(tx, transaction)
      assert.ok(inside)
      return allowed && scope.subjectReference === subjectReference ? actor : undefined
    },
    now: () => recordedAt,
  })
  return { records, receipts, service, deny: () => { allowed = false }, changeActor: () => { actor = 'Practitioner/example' } }
}

test('withdraws exact readings and records the actor and reason without deleting measurement data', async () => {
  const { service, records } = fixture()
  const receipt = await service.withdraw(request)
  assert.equal(receipt.actorReference, examples.didWeb)
  assert.equal(receipt.recordedAt, recordedAt.toISOString())
  assert.equal(receipt.reason, 'incorrect-patient')
  assert.deepEqual(receipt.observations, [{ id, previousRevision: 3, status: ObservationStatuses.EnteredInError }])
  assert.deepEqual(records.get(id), { ...observation, revision: 4, status: ObservationStatuses.EnteredInError })
})

test('replays the same authorized operation and rejects a different purpose or actor', async () => {
  const f = fixture()
  const receipt = await f.service.withdraw(request)
  assert.deepEqual(await f.service.withdraw(request), receipt)
  await assert.rejects(f.service.withdraw({ ...request, reason: 'invalid-capture' }), { status: '409' })
  f.changeActor()
  await assert.rejects(f.service.withdraw(request), { status: '409' })
  f.deny()
  await assert.rejects(f.service.withdraw(request), { status: '403' })
  assert.equal(f.receipts.size, 1)
})

test('rejects a stale, foreign or duplicate selection before recording any changes', async () => {
  const otherId = examples.wearableUuid
  const f = fixture([observation, { ...observation, id: otherId, subjectReference: differentSubject }])
  await assert.rejects(f.service.withdraw({ ...request, observations: [...request.observations, { id: otherId, revision: 3 }] }), { status: '404' })
  await assert.rejects(f.service.withdraw({ ...request, observations: [{ id, revision: 2 }] }), { status: '409' })
  await assert.rejects(f.service.withdraw({ ...request, observations: [...request.observations, ...request.observations] }), { status: '400' })
  assert.equal(f.receipts.size, 0)
  assert.deepEqual(f.records.get(id), observation)
})
