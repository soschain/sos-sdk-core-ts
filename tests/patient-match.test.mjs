// Flow contract: send one source identifier to the selected provider using FHIR R4 Patient/$match, then accept only a complete certain result.
import test from 'node:test'
import assert from 'node:assert/strict'
import { matchPatientByIdentifier } from 'sos-sdk-core-ts'

const identifier = { system: 'urn:example:health-id:ca-bc', value: '000012345' }
const patient = { resourceType: 'Patient', id: 'synthetic-index-patient' }
const entry = {
  resource: patient,
  search: {
    mode: 'match',
    score: 0.95,
    extension: [{ url: 'http://hl7.org/fhir/StructureDefinition/match-grade', valueCode: 'certain' }],
  },
}
const searchset = (entries = []) => ({
  resourceType: 'Bundle', type: 'searchset', total: entries.length, entry: entries,
})

test('uses the provider operation with the original issuer system and exact identifier', async () => {
  const matched = await matchPatientByIdentifier(identifier, async request => {
    assert.deepEqual(request, {
      path: 'Patient/$match',
      body: {
        resourceType: 'Parameters',
        parameter: [
          { name: 'resource', resource: { resourceType: 'Patient', identifier: [identifier] } },
          { name: 'onlyCertainMatches', valueBoolean: true },
        ],
      },
    })
    return searchset([entry])
  })
  assert.deepEqual(matched, { status: 'matched', patient })
})

test('reports no match separately from ambiguity and a truncated response', async () => {
  assert.deepEqual(await matchPatientByIdentifier(identifier, async () => searchset()), { status: 'no-link' })
  assert.deepEqual(await matchPatientByIdentifier(identifier, async () => searchset([
    entry, { ...entry, resource: { ...patient, id: 'other-index-patient' } },
  ])), { status: 'ambiguous' })
  assert.deepEqual(await matchPatientByIdentifier(identifier, async () => ({
    ...searchset([entry]), link: [{ relation: 'next', url: 'https://example.org/another-page' }],
  })), { status: 'ambiguous' })
})

test('rejects non-certain matches and error outcomes even when the transport succeeds', async () => {
  await assert.rejects(matchPatientByIdentifier(identifier, async () => searchset([{
    ...entry, search: { ...entry.search, extension: [{ ...entry.search.extension[0], valueCode: 'possible' }] },
  }])), /patient_match_invalid_response/)
  await assert.rejects(matchPatientByIdentifier(identifier, async () => searchset([{
    search: { mode: 'outcome' },
    resource: { resourceType: 'OperationOutcome', issue: [{ severity: 'error', code: 'forbidden' }] },
  }])), /patient_match_invalid_response/)
})

test('rejects an empty identifier before invoking the provider', async () => {
  await assert.rejects(matchPatientByIdentifier({ ...identifier, value: ' ' }, async () => {
    assert.fail('transport must not run for an empty identifier')
  }), /patient_match_invalid_identifier/)
})
