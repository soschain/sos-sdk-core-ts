import { IssueType, ObservationStatuses, type ObservationStatus } from 'fhir-data-utils-ts';
import { ManagerError } from './manager-error.js';
import { isPatientDeviceAssociationId, isPatientDeviceReference } from './patient-device-association-directory.js';

type SelectedObservation = Readonly<{ id: string; revision: number }>;

export type PatientDeviceObservationWithdrawalRequest = Readonly<{
  operationId: string;
  subjectReference: string;
  deviceReference: string;
  reason: 'incorrect-patient' | 'invalid-capture';
  observations: readonly SelectedObservation[];
}>;

export type PatientDeviceObservationState = SelectedObservation & Readonly<{
  subjectReference: string;
  deviceReference: string;
  status: ObservationStatus;
  measuredAt: string;
}>;

export type PatientDeviceObservationWithdrawalReceipt = Omit<PatientDeviceObservationWithdrawalRequest, 'observations'> & Readonly<{
  actorReference: string;
  recordedAt: string;
  observations: readonly Readonly<{
    id: string;
    previousRevision: number;
    status: typeof ObservationStatuses.EnteredInError;
  }>[];
}>;

export type PatientDeviceObservationWithdrawalTransaction = Readonly<{
  read(id: string): Promise<PatientDeviceObservationState | undefined>;
  readReceipt(operationId: string): Promise<PatientDeviceObservationWithdrawalReceipt | undefined>;
  /** Persist the status changes and audit record together. Keep the captured measurements intact. */
  commit(receipt: PatientDeviceObservationWithdrawalReceipt): Promise<void>;
}>;

type WithdrawalOptions = Readonly<{
  transact<T>(operation: (transaction: PatientDeviceObservationWithdrawalTransaction) => Promise<T>): Promise<T>;
  authorize(
    transaction: PatientDeviceObservationWithdrawalTransaction,
    scope: Pick<PatientDeviceObservationWithdrawalRequest, 'subjectReference' | 'deviceReference'>,
  ): Promise<string | undefined>;
  now?: () => Date;
}>;

const withdrawalEligible = new Set<ObservationStatus>([
  ObservationStatuses.Registered, ObservationStatuses.Preliminary, ObservationStatuses.Final,
  ObservationStatuses.Amended, ObservationStatuses.Corrected,
]);

export function validatePatientDeviceObservationWithdrawal(input: PatientDeviceObservationWithdrawalRequest) {
  if (!isPatientDeviceAssociationId(input.operationId) || !isPatientDeviceReference(input.deviceReference)
    || typeof input.subjectReference !== 'string' || !input.subjectReference
    || input.subjectReference !== input.subjectReference.trim()
    || (input.reason !== 'incorrect-patient' && input.reason !== 'invalid-capture')
    || !Array.isArray(input.observations) || input.observations.length < 1 || input.observations.length > 100
    || input.observations.some(item => !item || typeof item.id !== 'string' || !/^[A-Za-z0-9.-]{1,64}$/u.test(item.id)
      || !Number.isSafeInteger(item.revision) || item.revision < 0)
    || new Set(input.observations.map(({ id }) => id)).size !== input.observations.length) {
    throw new ManagerError('Select distinct device observations and their current revisions.', IssueType.Invalid);
  }
  return input.observations.map(({ id, revision }) => ({ id, revision })).sort((left, right) => left.id < right.id ? -1 : 1);
}

export function createPatientDeviceObservationWithdrawal({ authorize, transact, now = () => new Date() }: WithdrawalOptions) {
  return {
    async withdraw(input: PatientDeviceObservationWithdrawalRequest): Promise<PatientDeviceObservationWithdrawalReceipt> {
      const selected = validatePatientDeviceObservationWithdrawal(input);
      const { operationId, subjectReference, deviceReference, reason } = input;
      return transact(async transaction => {
        const actorReference = await authorize(transaction, { subjectReference, deviceReference });
        if (!actorReference) throw new ManagerError('Permission to withdraw these observations is required.', IssueType.Forbidden);
        const prior = await transaction.readReceipt(operationId);
        if (prior) {
          if (prior.actorReference !== actorReference || prior.subjectReference !== subjectReference
            || prior.deviceReference !== deviceReference || prior.reason !== reason
            || prior.observations.length !== selected.length
            || !prior.observations.every(({ id, previousRevision }, index) =>
              selected[index]?.id === id && selected[index]?.revision === previousRevision)) {
            throw new ManagerError('The withdrawal identifier is already in use.', IssueType.Conflict);
          }
          return prior;
        }
        const current = await Promise.all(selected.map(({ id }) => transaction.read(id)));
        const observations = selected.map(({ id, revision }, index) => {
          const record = current[index];
          if (!record || record.id !== id || record.subjectReference !== subjectReference || record.deviceReference !== deviceReference
            || !Number.isFinite(Date.parse(record.measuredAt))) {
            throw new ManagerError('An observation was not found for this patient and device.', IssueType.NotFound);
          }
          if (record.revision !== revision || !withdrawalEligible.has(record.status)) {
            throw new ManagerError('An observation changed after it was selected.', IssueType.Conflict);
          }
          return { id, previousRevision: revision, status: ObservationStatuses.EnteredInError };
        });
        const receipt = { operationId, subjectReference, deviceReference, reason, actorReference, observations, recordedAt: now().toISOString() };
        await transaction.commit(receipt);
        return receipt;
      });
    },
  };
}
