import { ResourceTypesFhirR4 } from 'fhir-data-utils-ts'
import type { FhirIdentifier, FhirResource } from 'fhir-data-utils-ts/fhir-types'
import type { FhirParametersResource } from 'fhir-data-utils-ts/fhir-parameters'

type MatchIdentifier = Required<Pick<FhirIdentifier, 'system' | 'value'>>
type Patient = FhirResource & Readonly<{ resourceType: 'Patient' }>
type MatchParameters = FhirParametersResource & {
  parameter: Array<{ name: 'resource'; resource: Patient } | { name: 'onlyCertainMatches'; valueBoolean: true }>
}

export type PatientMatchTransport = (request: Readonly<{
  path: 'Patient/$match'
  body: MatchParameters
}>) => Promise<unknown>

export type PatientMatchResult =
  | Readonly<{ status: 'no-link' | 'ambiguous' }>
  | Readonly<{ status: 'matched'; patient: Patient }>

const MATCH_GRADE = 'http://hl7.org/fhir/StructureDefinition/match-grade'

/** Resolve one exact identifier through the selected provider's authenticated transport. */
export async function matchPatientByIdentifier(
  identifier: MatchIdentifier,
  exchange: PatientMatchTransport,
): Promise<PatientMatchResult> {
  const { system, value } = identifier
  if (!/^[A-Za-z][A-Za-z0-9+.-]*:[^\s]+$/u.test(system)
    || typeof value !== 'string' || !value || value.trim() !== value) {
    throw new TypeError('patient_match_invalid_identifier')
  }
  const response = await exchange({
    path: 'Patient/$match',
    body: {
      resourceType: ResourceTypesFhirR4.Parameters,
      parameter: [
        { name: 'resource', resource: { resourceType: ResourceTypesFhirR4.Patient, identifier: [{ system, value }] } },
        { name: 'onlyCertainMatches', valueBoolean: true },
      ],
    },
  })
  return readPatientMatch(response)
}

function readPatientMatch(response: unknown): PatientMatchResult {
  const bundle = record(response)
  const invalid = () => new TypeError('patient_match_invalid_response')
  if (bundle?.resourceType !== ResourceTypesFhirR4.Bundle || bundle.type !== 'searchset'
    || (bundle.entry !== undefined && !Array.isArray(bundle.entry))
    || (bundle.link !== undefined && !Array.isArray(bundle.link))
    || (bundle.total !== undefined && (typeof bundle.total !== 'number' || !Number.isSafeInteger(bundle.total) || bundle.total < 0))) {
    throw invalid()
  }

  const matches: Patient[] = []
  for (const rawEntry of (bundle.entry ?? []) as unknown[]) {
    const entry = record(rawEntry)
    const resource = record(entry?.resource)
    const search = record(entry?.search)
    if (resource?.resourceType === ResourceTypesFhirR4.OperationOutcome && search?.mode === 'outcome'
      && Array.isArray(resource.issue) && resource.issue.length > 0
      && resource.issue.every(issue => ['information', 'warning'].includes(String(record(issue)?.severity)))) {
      continue
    }

    const grades = Array.isArray(search?.extension)
      ? search.extension.map(record).filter(extension => extension?.url === MATCH_GRADE)
      : []
    if (resource?.resourceType !== ResourceTypesFhirR4.Patient || search?.mode !== 'match'
      || typeof search.score !== 'number' || !Number.isFinite(search.score) || search.score < 0 || search.score > 1
      || grades.length !== 1 || grades[0]?.valueCode !== 'certain') {
      throw invalid()
    }
    matches.push(resource as Patient)
  }

  // The caller must not treat a partial search page as a unique match.
  if ((bundle.link as unknown[] | undefined)?.some(link => record(link)?.relation === 'next')) return { status: 'ambiguous' }
  if (bundle.total !== undefined && bundle.total !== matches.length) throw invalid()
  if (matches.length > 1) return { status: 'ambiguous' }
  const [patient] = matches
  return patient ? { status: 'matched', patient } : { status: 'no-link' }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined
}
