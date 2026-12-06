// Flow contract: one equipment owner serializes assignments across indexes and only the matching index and assignment can release its reservation.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { REPOSITORY_SAFE_EXAMPLES as example } from 'sos-data-utils-ts/repository-privacy'
import * as assignments from '../dist/patient-device-association-directory.js'

const deviceReference = `urn:uuid:${example.wearableUuid}`
const human = { indexDid: example.subjectCardProviders.humanIndexDid, associationId: example.resourceUuid }
const animal = { indexDid: example.subjectCardProviders.animalIndexDid, associationId: example.organizationScopedResources.scheduleUuid }

test('two independent index clients reserve through the equipment owner and only the winner can release', async () => {
  assert.equal(typeof assignments.EquipmentAssignmentDirectory, 'function')
  const records = new Map()
  let writes = 0
  const store = {
    async read(reference) { return records.get(reference) ?? [] },
    async transact(reference, update) {
      const current = records.get(reference) ?? []
      const next = update(current)
      if (current !== next) {
        records.set(reference, structuredClone(next))
        writes++
      }
    },
  }
  const connect = () => new assignments.EquipmentAssignmentDirectory(store)
  const results = await Promise.allSettled([
    connect().reserve(deviceReference, human),
    connect().reserve(deviceReference, animal),
  ])
  assert.equal(results[0].status, 'fulfilled')
  assert.equal(results[1].status, 'rejected')
  assert.equal(results[1].reason.code, 'conflict')
  assert.equal(await connect().isReserved(deviceReference), true)
  await connect().reserve(deviceReference, human)
  assert.equal(writes, 1)
  await assert.rejects(connect().release(deviceReference, { ...human, indexDid: animal.indexDid }), { code: 'forbidden' })
  await connect().release(deviceReference, human)
  assert.equal(await connect().isReserved(deviceReference), false)
  await assert.rejects(connect().reserve(deviceReference, human), { code: 'conflict' })
  await connect().reserve(deviceReference, animal)
  await connect().release(deviceReference, human)
  assert.deepEqual(records.get(deviceReference).at(-1), animal)
  assert.equal(writes, 3)
})
