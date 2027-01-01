<!-- Copyright 2026 Connecting Solution & Applications Ltd under the Apache License, Version 2.0. -->
# Changelog

## Unreleased

## 0.8.10 - 2027-01-01

- Reconstruct a device Observation panel from its linked component entries in the authorized history page.

- Read the latest authorized incident sample through the shared patient-device Observation route. Preserve the distinction between access denied and no current sample.

- Author registered medical-device reading collections as one claims-first Communication for the shared patient-device index.

## 0.8.9 - 2026-12-27

- Pin SOS Data 0.8.16 for the coded emergency panel contract.

- Author a card controller's per-panel draft editor grant and mark delegated draft requests separately from emergency disclosure.

- Build claims-only commands to share an approved emergency panel revision with a specific organization, role and jurisdiction, or withdraw that permission.
- Build the protected Communication request for coded emergency panel drafts. Carry the selected card, LOINC panel and expected revision with the flat claims, using FHIR Data Utils 0.8.7.

## 0.8.8 - 2026-12-15

- Add the runtime-neutral FHIR R4 exact-identifier patient match flow for use over an authenticated provider transport.

## 0.8.7 - 2026-12-15

- List only the authorized daily vital sign draft owner’s pending dates and support one measured reading alongside existing three-reading sessions.

## 0.8.6 - 2026-12-06

- Pin the published SOS Data 0.8.10 contract for the patient device lifecycle.
- Preserve the registered HTTPS capability description link on patient device observation pages.
- Read patient-scoped monitoring Communications and validate their pagination against the same Gateway route.

- Discover devices with retained readings and bind each continuation to the same patient, source query and Gateway route.
- Serialize each device's assignment through the equipment owner's reservation store, with exact index binding and protection against retries of closed assignments.

- Check the verified equipment owner against the assignment inside the lifecycle transaction before an association retry or removal.
- Retain the responsible organization with device assignments and preserve it across retries, removal and handover.
- Read a patient device’s Observation pages from the Gateway and validate device identity and pagination before returning native FHIR resources.
- Preserve Observation revisions and submit patient-scoped withdrawal commands with exact receipt validation.

- Add the patient device client for available-device lookup and association lifecycle requests from both portals.
- Share the patient device lifecycle and measurement-time attribution across runtime adapters.
- Authorize an atomic withdrawal of selected device observations for the exact patient and retain the recorded measurements and correction history.

## 0.8.5 - 2026-12-03

- Add a runtime-neutral incident-device client over the SOS capture and read
  operations. Keep an empty feed separate from a denied request and validate
  the authorized heart-rate projection before returning it.


## 0.8.4 - 2026-12-02

- Store scoped daily vital-sign drafts over the shared vault and freeze the confirmed candidate across publication retries.

## 0.8.3 - 2026-11-25

- Plan exact offering withdrawal and history requests and validate that
  returned versions belong to the requested product or service.

- Plan reviewed offering publication and ordered ResearchStudy DCAT writes
  independently of transport.

## 0.8.2 - 2026-11-20

- Build ResearchStudy creation, review groups and draft invitations using the
  shared FHIR contracts while preserving existing workflow IDs and payloads.

## 0.8.1

- Build the same study-scoped SMART request for professional access and active
  consent. Keep controller import scope limited to creating ResearchSubjects.

## 0.8.0

- Pin the verified Antifraud Data 0.4.0, FHIR Data 0.8.0 and SOS Data 0.8.4
  registry artifacts with their exact lockfile integrity.

- Compose individual summary-request Communications with explicit subject and requester, native Parameters attachments and requested sections. Preserve the receiving host's authorization boundary without inferred actor roles or consent.

- Own semantic licence-list search composition and first-entry claims reading,
  preserving state isolation and lifecycle filters outside canonical claims.

- Own explicit subject-bound reminder policy evaluation using stored purpose and
  channel restrictions. Missing or malformed policy denies execution; exact
  actor specificity and equal-specificity deny rules remain deterministic.
- Compose study-scoped active Consent batches and empty descriptive review-team
  Group commands from independent FHIR/SOS Data contracts, preserving existing
  UUID correlation and separating membership from access authority.

## 0.7.2 - 2026-11-17

- Align the registry lock and manifest with published Antifraud Data 0.3.4 and
  FHIR Data 0.7.2. Keep the unpublished SOS Data 0.8.3 candidate explicit in local
  tests. The cumulative patch release remains planned as 0.7.2 after its
  dependency publication and consumer checks.

- Align the Data dependency and registry lock with the validated 0.8.2
  contract baseline so packed local consumers resolve the required leaf.

- Preserve linked document entries for Device, Location, Coverage, Appointment
  and AppointmentResponse through the explicit FHIR document-support profile.
  Bind imported or generated subject/patient claims to the selected subject
  even when the corresponding native reference is absent.

- Build permission-request Communications with one draft Consent using owned
  SOS contracts and FHIR codes. Retain the existing request wire, accept
  phone-bound requesters and require explicit identifiers and scoped targets.

- Add `prepareR4DocumentForSubject` to plan an authorized individual's document
  import using the FHIR data utilities' explicit conversion profiles. Preserve
  recursive section membership, source metadata and existing claim arrays;
  replace imported subject/patient references with the selected subject.
  Keep Patient internal IDs separate from business identifiers and reject
  unsupported resource families explicitly.

## 0.7.1

- Plan an optional literal patient Communication with the emergency
  ServiceRequest and triage Task. Bind its subject, sender and recipient to the
  same normalized intake; preserve an explicitly supplied Encounter link on
  the ServiceRequest and retain the existing message-free graph.
- Consume the verified FHIR 0.7.1 contracts and preserve all other dependency
  versions. The full 121-case native matrix and strict compilation pass against
  a fresh registry installation.

## 0.7.0 - 2026-11-15

- Summarize response-only operation counts and ordered diagnostics without
  inventing submitted-change correlation. Preserve exact status classification,
  warning/fatal/error distinctions and input immutability.

- Preserve generic mixed-resource Bundle selection; enforce the resource-kind
  preflight exclusively in `openConsent`.

- Reject opening a non-Consent resource before changing the current Consent
  selection or Communication subject and attachment state.

- Own explicit tenant resource-action path formatting and transport-neutral
  search response navigation. Preserve eight-segment wire routes, response
  order and historical aggregate inputs without interpreting extracted data
  as authorization or successful mutation outcomes.

- Reject unsupported security-selector shapes before editing or replacing a
  Consent, retaining valid scalar, CSV and string-array claim inputs.

- Own the local Consent access editor over the existing attached-Bundle session,
  using SOS contracts and canonical FHIR claims. Preserve entry metadata,
  actor/role/target separation and proposal status; reject invalid periods
  before mutation. Editing never constitutes controller approval or persistence.
- Preserve provider scalar-array claims, distinct staged identifiers without
  optional locators, fixed role-bucket order and opaque actor constraints.
  Keep unknown purpose labels as text instead of inherited object properties.

## 0.6.0 - 2026-11-14

- Pin the published independent Antifraud, FHIR and SOS Data contracts. Remove
  the resolved GDC dependency graph and correct the shared-layer ownership guide.
  All 91 native checks, including strict registry and public runtime guards, pass.

- Preserve the public SOS vault import path through neutral Antifraud record,
  query and four-method repository types. Keep persistence and transactions in
  runtime adapters and retain the distinct gateway repository interface.
- Own portable clinical creator binding normalization, caller-verified evidence
  matching and source-author/attester provenance projections over independent
  Antifraud, FHIR and SOS Data contracts. Reject ambiguous bindings and retain
  the historical persisted assignment identity. Keep actual actor admission,
  tenant/resource permissions and deletion decisions with callers.
- Own the narrow same-owner, strictly newer document-successor policy and the
  compatibility document-author graph resolver without treating descriptive
  graph ownership as authenticated authority.
- Own portable encrypted-blob externalization/hydration behind explicit reader
  and writer ports, consuming SOS Data record/projection contracts. Preserve
  metadata and source envelopes on failure; reject malformed JSON, non-object
  envelopes and missing blob references. Keep backend choice and authorization
  with the host, and reuse the shared record type in the vault port.
- Own operational ManagerError and the reviewed issue-to-HTTP mapping, consuming
  canonical issue codes from FHIR. Preserve string statuses for known codes and
  return an exception/500 for unknown or prototype-shaped runtime inputs.
  The full local check passes 71 of 72 tests; the remaining registry lockfile
  guard still rejects the published predecessor's transitive GDC dependency.

- Own Communication attachment state and consume SOS batch contracts plus FHIR
  claim catalogs. Replace runtime imports from
  <https://github.com/Global-DataCare/gdc-common-utils-ts> with owned modules.
  Functional/source checks pass against local shared archives;
  the historical registry lock still blocks the release guard until
  corrected dependency versions are published and pinned.

- Checkpoint a runtime-neutral vault port and dependency-boundary tests. The
  package still resolves GDC dependencies, so the migration is incomplete and
  this checkpoint is not release-ready.

## 0.5.5 - 2026-11-04

- Filter subject-card index discovery by an optional normalized ISO 3166-1
  service country while preserving exact provider selection. Coverage affects
  discovery only and never becomes card or clinical authority.

## 0.5.4 - 2026-11-03

- Discover and select subject-card providers by exact stable identity, subject
  kind and advertised operation. Catalog order never chooses a write target,
  and conflicting duplicate provider identities fail closed.

## 0.5.3 - 2026-10-24

- Add one product-neutral public-health statistics Communication contract.
  Professional flows express publication intent while certifying coded
  evidence; individuals may later reference a stored professional-origin
  record or submit a code-only self-report. The SDK never asserts
  qualification, provenance, authorization, routing or ledger identity.
- Add the 2026 development-owner notice and re-establish the public repository
  from a clean source snapshot while
  retaining this changelog as the package release record.

- Add runtime-neutral clinical Communication review orchestration that keeps
  preparation, assigned review, sender, transport actor, recipients and
  clinical payload distinct, and permits delivery only after approval.
- Add runtime-neutral orchestration for organization-managed subject Groups:
  municipal subject registration/membership management and read-only
  passenger-transport immunization verification remain separate plans.

## 0.5.2 - 2026-10-04

- Add runtime-neutral accepted-handover orchestration that prepares the
  Encounter/EncounterHistory projection together with the retained, added and
  removed professional Group audience and a family-safe journey event.
- Preserve every inner resource identifier and project both provider-owned
  Encounter snapshots with idempotent creates, so a subject index does not
  require a prior copy of the source Encounter.
- Consume the neutral emergency Group builders and remove the obsolete
  product-prefixed helper names from SDK tests and examples.

## 0.5.1 - 2026-10-04

- Add the shared Bundle synchronization draft contract for clinical documents,
  Consent, emergency contacts and Encounter transfers. Optimistic records stay
  visibly pending after ambiguous or transient provider failures, definite
  rejections restore the last confirmed Bundle, and only authoritative
  provider readback marks a mutation as confirmed.

- Add the claims-first Encounter transfer projection helper. It keeps a
  returning source `on-hold`, completes a definitive source departure, starts
  the destination `in-progress`, records both `EncounterHistory` milestones,
  and sends the already-committed result to the subject index in one completed
  Communication batch.
- Document that movement does not imply `discharged`, that department sender,
  HealthcareService and authenticated audit actor remain distinct, and that
  emergency-contact files stay DocumentReference resources inside the Bundle.

- Add the neutral `bundle-changes-response` contract and publish its scheduling
  ownership guide. UHC consumers no longer expose a provisional copy.

- Move the standard Appointment-in-Communication authoring flow and the
  capability-driven FHIR scheduling client into the shared SOS/Vet/UHC layer.
  Product packages no longer need human or veterinary wrappers for standard
  FHIR resources.
- Remove temporary SOSChain-prefixed emergency authorization aliases and data
  reexport subpaths. Emergency Group and card-to-Place records now come from
  their single owner, `sos-data-utils-ts@0.6.0`.
- Consume the complete shared Task status vocabulary directly instead of
  maintaining a local compatibility overlay.

## 0.4.0 - 2026-09-29

- Add the shared high-level Communication Bundle editor and reader for SOS,
  Vet and UHC. Author an outer batch Bundle of Communications, validate each
  attached inner document/batch/collection Bundle with
  `fhir-data-utils-ts@0.6.0`, and keep PDF, image, audio and calendar files as
  inner DocumentReference resources.
- Pin `sos-data-utils-ts@0.5.1` and extend the existing
  `gdc-common-utils-ts@2.9.21` Bundle editor, reader and attached-Bundle session
  rather than introducing a parallel high-level implementation.

- Add runtime-neutral, department-aware equipment calibration and operating-authorization orchestration; blood-bank labeling remains explicitly deferred.

- Link the coordinated SOS/Vet/UHC clinical accessor adoption boundary so
  shared orchestration is added only with an actual multichannel workflow.

- Require the initial emergency triage Task owner to be a professional Group,
  while keeping the accepting PractitionerRole as Task owner and authenticated
  transport actor after acknowledgement.
- Define the department Organization as the FHIR Communication sender and keep
  the professional Group solely as the stable reply queue.
- Clarify that Group reply routing never replaces the legal Organization
  document author, professional attester or authenticated transport actor.

## 0.3.1 - 2026-09-27

- Pin the latest already-published `sos-data-utils-ts@0.4.2` baseline while
  grouped unreleased Task lifecycle changes continue through immutable local
  tarballs.
- Add high-level emergency triage Task readers and deterministic
  acknowledge/start/escalate/reject/complete transitions without rewriting the
  originating ServiceRequest.
- Preserve the protected communication-thread correlation on the Task and
  authorize responder callbacks only for the accepted or in-progress Task
  owner; endpoint resolution and signaling remain product-server concerns.

## 0.3.0 - 2026-09-26

- Pin `sos-data-utils-ts@0.4.1`, which owns the Organization fallback target
  and governed public-risk campaign criteria used by this release.
- Add idempotent fulfilled-Appointment to Encounter orchestration with
  Appointment, subject, service provider and current Location continuity.
- Add fail-closed authorization for encounter-related voice, video and secure
  messages. Calls never carry clinical Bundles, and preliminary Bundles may be
  delivered only without updating the subject index.
- Create independent compact-coded emergency ServiceRequest and triage Task
  entries targeting a HealthcareService or its owning Organization.
- Add frozen-cohort CommunicationRequest orchestration and per-recipient
  delivery checks for blood-donation and governed FHIR SearchParameter
  public-risk campaigns.
- Replace copied emergency Group members and split coding claims with the
  canonical Group-reference and compact-code contract.
- Document the immutable main-tarball local Vet proof required before npm
  publication and staging.

## 0.2.2 - 2026-09-25

- Add runtime-neutral ML-KEM-768 multi-recipient encryption for written and
  binary-audio messages with one SHA3-256-derived AES-256-GCM content key and
  one independently protected CEK entry per recipient.
- Preserve the historical deterministic 32-byte message-seed derivation
  contract and add recipient updates that rewrap the CEK without changing the
  stored ciphertext, IV or authentication tag.
- Fail closed for duplicate or unknown recipients, malformed envelopes,
  invalid random-source output and authenticated-ciphertext tampering.

## 0.2.1

- Link the shared runtime layer to the blocking local-first release order: complete local proof, merge validated branches to main, publish bottom-up, pin exact registry artifacts, then stage.

## 0.2.0

- Redefine `sos-sdk-core-ts` as the runtime-neutral orchestration layer consumed
  by SOSChain, Vet and UHC, above `sos-data-utils-ts` and below product SDKs.
- Remove the accidental dependency on and root reexport of `uhc-sdk-core-ts`.
- Add neutral `authorizeEmergencyAction` and `EmergencyDeliveryTarget` APIs;
  retain the older `Soschain*` names as deprecated compatibility aliases.
- Consume emergency evidence, Group/ServiceRequest and card-target contracts
  from `sos-data-utils-ts@0.3.0` instead of maintaining SDK-local copies.
- Preserve the existing SDK root and subpath exports as compatibility aliases.

## 0.1.5

- Add the short-lived `incident-reporter` evidence relationship used when a
  verified person scans an SOSChain/UHC/VetChain card at an incident without
  claiming to be the subject's guardian, controller or professional.

## 0.1.4

- Add the deliberate public deterministic SHA3-384/CID target hash used by
  smart contracts to return an existing Place or vehicle instead of duplicating it.

## 0.1.3

- Add flat claims for UHC/VetChain card associations to canonical SOSChain
  Place or vehicle identities and explicit created/existing match results.

## 0.1.2

- Replace premature FHIR resource objects with canonical flat
  `resource.meta.claims` contracts using kebab-case FHIR claim names.

## 0.1.1

- Add fail-closed emergency authorization evidence and regional/local delivery target contracts.
- Name emergency groups explicitly.

## 0.1.0

- Add opaque SOSChain emergency-group claims.
- Add the FHIR R5 `ServiceRequest` projection for group assistance.
