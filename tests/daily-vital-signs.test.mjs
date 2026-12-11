// Flow contract: recording, confirmation retry and readback use the same authorized card/actor locator, and a pending external publication freezes the exact confirmed graph.
import assert from 'node:assert/strict'
import test from 'node:test'
import { VITAL_SIGN_EXAMPLES } from 'fhir-data-utils-ts/vital-sign-observations'
import { runDailyVitalSigns } from '../dist/daily-vital-signs.js'

test('retries the identical confirmed candidate after an uncertain publish', async () => {
  const values = new Map()
  const vault = {
    async get(_collection, id) { return values.get(id) },
    async put(_collection, value) { values.set(value.id, value) },
    async runTransaction(work) { return work(this) },
  }
  const published = []
  const options = {
    vault,
    collection: 'test',
    authorize: async () => ({
      scopeKey: 'example',
      generationId: 'generation',
      expiresAt: Date.now() + 60_000,
      subjectIdentifier: VITAL_SIGN_EXAMPLES.subjectReference,
      authorReference: 'RelatedPerson/example',
    }),
    publish: async document => {
      published.push(document)
      if (published.length === 1) throw new Error('test response lost')
    },
  }
  const localDate = '2026-09-27'
  const run = input => runDailyVitalSigns(options, { localDate, ...input })
  const capture = {
    operation: 'save-session', timeZone: 'America/Vancouver', eventTiming: 'MORN', kind: 'blood-pressure',
    readings: ['00', '01', '03'].map(minute => ({
      systolic: 120, diastolic: 80, measuredAt: `${localDate}T08:${minute}:00-07:00`,
    })),
  }
  await run(capture)
  await assert.rejects(run({ operation: 'finalize' }), /test response lost/)
  assert.equal((await run({ operation: 'read' })).status, 'preliminary')
  await assert.rejects(run(capture), /confirmation_in_progress/)
  const confirmed = await run({ operation: 'finalize' })
  assert.equal(confirmed.status, 'final')
  assert.deepEqual(published, [confirmed, confirmed])
  assert.deepEqual(await run({ operation: 'read' }), confirmed)
  assert.deepEqual(await run({ operation: 'finalize' }), confirmed)
  assert.equal(published.length, 2)
})

test('lists only the author’s unfinished days and confirms a single measured reading', async () => {
  const { listPendingDailyVitalSignDates } = await import('../dist/daily-vital-signs.js')
  const rows = new Map()
  const vault = {
    async get(_collection, id) { return rows.get(id) },
    async put(_collection, value) { rows.set(value.id, value) },
    async query(_collection, query) { return [...rows.values()].filter(row => query.where.every(term => row[term.attribute] === term.equals)) },
    async runTransaction(work) { return work(this) },
  }
  const options = authorReference => ({
    vault, collection: 'test',
    authorize: async () => ({
      scopeKey: 'example', generationId: 'generation', expiresAt: Date.now() + 60_000,
      subjectIdentifier: VITAL_SIGN_EXAMPLES.subjectReference, authorReference,
    }),
  })
  const author = options('RelatedPerson/example')
  const other = options('RelatedPerson/other')
  const capture = localDate => ({
    operation: 'save-session', timeZone: 'America/Vancouver', eventTiming: 'MORN', kind: 'blood-pressure',
    localDate, readings: [{systolic: 120, diastolic: 80, measuredAt: `${localDate}T08:00:00-07:00`}],
  })
  const firstDay = '2026-09-27'
  const secondDay = '2026-09-28'
  assert.equal((await runDailyVitalSigns(author, capture(firstDay))).observations.length, 1)
  await runDailyVitalSigns(other, capture(secondDay))
  assert.deepEqual(await listPendingDailyVitalSignDates(author), [firstDay])
  const final = await runDailyVitalSigns(author, {localDate:firstDay, operation:'finalize'})
  assert.equal(final.status, 'final')
  assert.deepEqual(await listPendingDailyVitalSignDates(author), [])
  assert.deepEqual(await listPendingDailyVitalSignDates(other), [secondDay])
})
