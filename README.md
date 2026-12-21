# Shared SOS SDK Core

See the [shared SOSChain glossary](https://github.com/soschain/sos-data-utils-ts/blob/770c3bbf009a9b1813f803a755787346294ff85f/docs/GLOSSARY.md) for platform and security terms.

Copyright 2026 Connecting Solution & Applications Ltd.
Licensed under the Apache License, Version 2.0; see [`NOTICE`](NOTICE).

## Public source history

The public repository begins from a clean 2026 source snapshot. The retained
[`CHANGELOG.md`](CHANGELOG.md) records package releases without republishing
the former Git push history.

Shared SOS orchestration includes [equipment calibration and operating authorization](docs/EQUIPMENT_COMPLIANCE.md) without embedding product roles or persistence plumbing.
The public vault import path re-exports Antifraud's neutral record, query and
four-method repository contracts. Storage adapters, key custody and transaction
capabilities remain explicit runtime responsibilities.

`createConsentAccessEditor` from `sos-sdk-core-ts/consent-access-editor` edits
one shared claims-first permission Bundle through the existing attached-Bundle
session. It preserves request metadata and unrelated claims, separates actors,
roles and targets, and derives the Communication attachment from the held Bundle.
The editor leaves proposal status unchanged: editing a permit does not activate
it, verify evidence, accept an invitation, persist data or grant controller authority.
The owning BFF/GW use case still performs those checks and transitions.
Opaque original actor selectors remain in the held claims when editing the
classified contact view; they are neither erased nor relabeled as verified contacts.

Use SOS Data's `HealthcarePermissionSummarySections` for the operational
`LOINC|code` permission profile. Its existing `HealthcareSummarySections` keeps
native `http://loinc.org|code` tokens. Native FHIR projection remains in FHIR
utilities. Historical wire comparisons use the original
[Common Utilities repository](https://github.com/Global-DataCare/gdc-common-utils-ts)
as read-only evidence; no legacy implementation is imported or wrapped.
## Blocking local-first SDK release

The canonical contract is [`SDK_LAYERING.md`](https://github.com/soschain/sos-data-utils-ts/blob/main/docs/SDK_LAYERING.md).
Merge and push validated shared dependency sources to `main`, create immutable
unpublished tarballs from those main commits with `npm pack`, and install them
temporarily with `--no-save`. Prove a real local journey without skips using a
portal, phone service, chatbot or other supported channel. It calls its BFF or
channel service, which uses the high-level SDK and configured gateway. Then merge the consumer source
to `main`, publish the exact commits bottom-up, pin exact registry versions and
lockfiles, repeat affected local gates, and only then promote to staging.
Never commit a tarball or `file:`, Git or workspace dependency.


Runtime-neutral shared SDK for SOSCHAIN. Deterministic shared record types and
builders come from `sos-data-utils-ts`; this SDK
owns reusable authorization and orchestration without Node, browser, gateway or
product-specific behavior.

SOS Data imports neutral FHIR and Antifraud contracts. SOS SDK Core imports
SOS Data and the independent FHIR/Antifraud contracts it uses. SOS SDK Node
imports Core and adds its platform adapters.

Consumers may also depend directly on `sos-data-utils-ts` when they import or
expose its types. `sos-sdk-core-ts` never depends on or reexports a downstream
product SDK. `sos-sdk-node-ts` owns SOSCHAIN-specific Node transport,
persistence and jobs; those adapters do not belong here.

The [clinical creator and successor profile](docs/CLINICAL_CREATOR_PROFILE.md)
keeps stable person, assignment and document-author identities separate.
Matching caller-verified aliases does not authenticate them, and a document
successor decision never authorizes an actor or a delete.

Git, workspace, vendored and `file:` dependencies are forbidden in committed
or deployed dependency state.

The cross-product Communication editor, reader and attached-Bundle session are
owned here. They consume the SOS data package's claims-first `BundleEditor`
and `BundleReader`; `fhir-data-utils-ts` supplies neutral claim names, import,
projection and validation tools. No frozen project supplies their implementation.
Follow the
[clinical accessor adoption matrix](https://github.com/soschain/sos-data-utils-ts/blob/main/docs/CLINICAL_TYPED_ACCESSOR_ADOPTION.md)
before changing dependencies: unaffected portals and assistants are not forced
to upgrade merely because a lower package published a newer editor.

All cross-participant exchanges use the established claims-first outer batch
Bundle containing one or more Communication resources. Each Communication
contains exactly one inner document, batch or collection Bundle in its
`application/fhir+json` attachment claims. Binary files such as PDF, image,
audio or `text/calendar` are DocumentReference entries inside the inner Bundle.
Native FHIR R4/R5 is materialized only at an explicit adapter boundary. See
[Communication Bundle editor and reader](docs/COMMUNICATION_BUNDLE_EDITOR_READER.md).

Anonymous public-health contributions use the same shared Communication
contract for human and animal products. See
[public-health statistics](docs/PUBLIC_HEALTH_STATISTICS.md).
The shared scheduling and response-correlation boundary is documented in
[FHIR scheduling interoperability](docs/FHIR_SCHEDULING_INTEROPERABILITY.md).

Use `matchPatientByIdentifier` from `sos-sdk-core-ts/patient-match` for the
exact-identifier profile of FHIR R4 `Patient/$match`. The selected provider's
transport submits the FHIR `Parameters` and returns the decoded searchset.
An ambiguous or partial search does not select a patient. The provider applies
identity-discovery policy and independently authorizes access to clinical data.
Source-to-destination care movement and subject-index projection are documented
in [Encounter transfer projection](docs/ENCOUNTER_TRANSFER_PROJECTION.md).

`BundleSyncDraft` is the shared serializable state for editors that must keep a
local clinical document, Consent, emergency-contact or Encounter mutation
visible while its provider write is pending. A successful HTTP response is not
confirmation: the draft becomes `confirmed` only after authoritative provider
readback. Ambiguous and transport failures remain `retryable`; definite remote
rejections restore the last confirmed Bundle.

The emergency-group contract stores subject references only on an enumerated
FHIR Group. A group assistance request references that Group from one standard,
compact-coded ServiceRequest; it never copies members or persists split coding
claims. Flat claims remain the canonical storage representation and native
FHIR is projected only at an explicit boundary.

`authorizeEmergencyAction` separately checks trusted evidence for every
member and for `sos:call` or `sos:request`. Identity verification alone never
grants an emergency capability. Regional/local delivery is represented by
`EmergencyDeliveryTarget`; transport and tenant routing stay outside FHIR.
The `incident-reporter` relationship represents a short-lived grant issued by
a trusted scan resolver to an already verified person at the scene; it does
not imply guardianship, control or professional status.

Emergency evidence, Group records and card-to-Place associations are imported
directly from `sos-data-utils-ts`; this orchestration package does not retain
temporary reexport subpaths or product-prefixed authorization aliases.

## Care, emergency and alert orchestration

`sos-sdk-core-ts/care-emergency-alert-orchestration` supplies the shared,
runtime-neutral plans for Appointment-to-Encounter continuity, protected
pre-publication calls/messages, resilient emergency ServiceRequest plus triage
Task creation/transition/responder callback authorization, and governed
donation/public-risk campaigns. Transport,
persistence, authorization evidence acquisition and product policy remain in
the channel service, Node adapter and downstream application layers.

`orchestrateEmergencyRequest` can include `patientMessage` with an entry ID,
business identifier and literal text. Its independent Communication references
the ServiceRequest and uses the intake's subject, requester and selected service.
An optional `encounterReference` links existing care context on the request;
the triage Task continues to focus on the ServiceRequest. The Node adapter owns
the atomic write and retry policy.

Emergency triage starts with a professional Group owner and changes to the
accepting PractitionerRole. The Group remains a reply queue, never the
clinical-document author or human Communication sender; those identities stay
separate from the professional attester and transport audit evidence.

See [docs/CARE_EMERGENCY_AND_ALERT_ORCHESTRATION.md](docs/CARE_EMERGENCY_AND_ALERT_ORCHESTRATION.md)
for lifecycle, authorization and persistence invariants.

## Gateway route and response navigation

`sos-sdk-core-ts/gateway-routing` exports `buildTenantResourceActionPath`
and `TenantResourceActionSelector`, composing the existing SOS Data
`RouteContext` with required version, section, format, resource type and action.
It formats `/{tenantId}/cds-{jurisdiction}/{version}/{sector}/{section}/{format}/{resourceType}/{action}`.
Every selector is explicit. Formatting trims boundary whitespace and slashes;
it preserves wire case and namespaces, including internal slashes. It does not
validate path injection, choose a provider or establish route authorization.
Hosts must supply trusted selectors and apply their endpoint admission policy.

`sos-sdk-core-ts/gateway-response-reader` exports
`extractBundleSearchResources`, `unwrapBundleLikeResponseBody` and
`readFirstBundleResourceFromResponseBody`. Search extraction reads canonical
`data[].resource` entries in order, retaining historical aggregate and direct-row
inputs for read-only compatibility. Nested compatibility traversal is cycle-safe;
it does not impose a transport size or depth budget. Hosts retain those limits.
Unwrapping inspects one `body` level only when it contains a `data` or `entry`
array. First-resource selection reuses the SOS Data Bundle reader and does not
skip an absent first resource to select a later result.

`summarizeBundleResponse` and `BundleResponseSummary` provide response-only
operation counts, fatal/error and warning indicators, and ordered diagnostics.
An operation succeeds only with a trimmed three-digit 2xx status and no warning,
error or fatal issue. Warning blocks that entry's success without becoming a
fatal/error indicator. Nonblank diagnostics retain original text and fall back
to `details.text`. Native `entry` arrays precede operational `data` arrays;
one supported transport body is unwrapped. Inputs are never changed.

Counts do not establish submitted-change identity, authorization or delivery.
Keep `analyzeBundleChangesResponse` for stable submitted-change correlation;
its distinct status/outcome rules are unchanged.
This small API does not implement the broader clinical document Bundle reader.

## Permission requests

`buildPermissionRequestCommunication(input)` is available from the root and
`sos-sdk-core-ts/permission-request`. It stages a Communication with one draft
Consent containing the requested sections or resource families and the
requester's identifiers. Requesters can use a registered DID and telephone;
email is optional. Supply both resource identifiers and the thread identifier
so retries retain their correlation. The controller approves the proposal
through the normal Consent workflow.

## Subject-bound clinical document imports

`prepareR4DocumentForSubject(bundle, subjectDid)` is available from the root
and `sos-sdk-core-ts/subject-bound-document-plan`. Call it after selecting and
authorizing the individual. It returns a cloned document with indexed claim
projections, recursive Composition section links and the selected subject's
references. Existing metadata and claim arrays retain their values, except
subject/patient bindings. Flat subject/patient claims follow that binding even
when their native reference is absent. Linked Device, Location, Coverage,
Appointment and AppointmentResponse entries retain their native fields and
business identifiers. Patient names and internal resource IDs remain
source fields; business identifiers come from the source identifiers.

The planner uses the explicit semantic, document-support and structural
profiles in [FHIR Data Utilities](https://github.com/Fundacion-UNID/fhir-data-utils-ts).
It rejects unsupported resource families, including the R5 EncounterHistory
family, rather than choosing a converter from a URL or inferring a version.
It checks the basic document structure; callers still handle identity
confirmation, authorization, transport and persistence.

## Multi-recipient secure messages

`sos-sdk-core-ts/secure-message-crypto` protects written and binary-audio
messages with the same runtime-neutral byte API. It derives one AES-256 content
key from one random 32-byte message seed, encrypts the content once, and wraps
that CEK independently for each ML-KEM-768 recipient. The ML-KEM shared secret
is recipient-specific; the resulting content key and ciphertext are common to
all authorized recipients.

`updateRecipients(...)` rewraps the existing CEK for added device/channel keys
and can remove obsolete or temporary service entries without changing the
stored ciphertext, IV or authentication tag. The caller remains responsible
for proving authorization to change recipients. Runtime packages inject only
`SecureRandomSource`; Node, Expo and browser crypto adapters must not duplicate
ML-KEM, HKDF or AES logic. See [docs/SECURE_MESSAGES.md](docs/SECURE_MESSAGES.md).

```bash
npm install
npm run check
```

`evaluateReminderRuntimeAccess` from `sos-sdk-core-ts/reminder-permissions`
requires an explicit stored policy for the task subject. Restricted purposes
come from the policy bundle, never a caller override. Missing or malformed
policy denies execution; the runtime still authenticates callers and controls
who may create the stored policy. Grouping reminders grants no authority.

`sos-sdk-core-ts/research-study` composes explicit active study Consent batches
and empty descriptive review-team Group commands. It uses the independent
FHIR projection and the existing SOS Data UUID correlation. A descriptive
team never substitutes for registered role, Consent or SMART authorization.

`individual-summary-request` composes a subject-bound `$summary` Communication carrying native FHIR Parameters. The requester and requested sections describe the request; they do not grant access. The receiving host validates the authenticated caller, SMART scope and consent. Omit sections to request the available summary; permission wildcards are rejected at this request boundary.
