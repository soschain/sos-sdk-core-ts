import { IssueType } from 'fhir-data-utils-ts';
import { ManagerError } from './manager-error.js';
import { buildMobilityDeviceLink, type MobilityDeviceLink } from 'sos-data-utils-ts/location-proximity';

export type PatientDeviceAssociationTarget = Readonly<{ kind: 'person' | 'animal'; reference: string }>;
type AssociationIntent = Readonly<{
  id: string;
  deviceReference: string;
  target: PatientDeviceAssociationTarget;
  /** Organization responsible when the assignment began, or null for explicitly personal equipment. */
  ownerOrganizationDid?: string | null;
}>;
export type PatientDeviceAssociation = MobilityDeviceLink & AssociationIntent;

type DeviceAssociationState = readonly PatientDeviceAssociation[];
type AssociationChange = Readonly<{ state: DeviceAssociationState; result: PatientDeviceAssociation }>;

/** Provider-scoped storage. A transaction serializes changes for one registered device. */
export type PatientDeviceAssociationStore = Readonly<{
  read(deviceReference: string): Promise<DeviceAssociationState>;
  findActive(patientReference: string): Promise<DeviceAssociationState>;
  transact(deviceReference: string, operation: (current: DeviceAssociationState) => AssociationChange): Promise<PatientDeviceAssociation>;
}>;

function sameTarget(left: PatientDeviceAssociationTarget, right: PatientDeviceAssociationTarget): boolean {
  return left.kind === right.kind && left.reference === right.reference;
}

export function isPatientDeviceAssociationId(value: unknown): value is string {
  return typeof value === 'string'
    && /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/u.test(value);
}

export function isPatientDeviceReference(reference: unknown): reference is string {
  return typeof reference === 'string' && reference.startsWith('urn:uuid:')
    && isPatientDeviceAssociationId(reference.slice('urn:uuid:'.length));
}

function validateDevice(reference: string): void {
  if (!isPatientDeviceReference(reference)) {
    throw new TypeError('A canonical device reference is required.');
  }
}

function validateIntent(intent: AssociationIntent): void {
  validateDevice(intent.deviceReference);
  if (!isPatientDeviceAssociationId(intent.id)
    || (intent.target.kind !== 'person' && intent.target.kind !== 'animal')
    || !intent.target.reference || intent.target.reference !== intent.target.reference.trim()) {
    throw new TypeError('An association ID and verified patient reference are required.');
  }
  if (intent.ownerOrganizationDid != null && (typeof intent.ownerOrganizationDid !== 'string'
    || !/^did:web:[^\s/?#*]{1,1015}$/u.test(intent.ownerOrganizationDid))) {
    throw new TypeError('An organization did:web is required for organization equipment.');
  }
}

function requireExpectedOwner(assignment: PatientDeviceAssociation, intent: AssociationIntent): void {
  // Older records have no ownership snapshot and continue to use the caller's
  // verified catalogue. An explicit null identifies a personal assignment.
  if (intent.ownerOrganizationDid !== undefined && assignment.ownerOrganizationDid !== undefined
    && assignment.ownerOrganizationDid !== intent.ownerOrganizationDid) {
    throw new ManagerError('The device assignment belongs to a different equipment owner.', IssueType.Forbidden);
  }
}

export type EquipmentAssignment = Readonly<{ indexDid: string; associationId: string }>;
export type EquipmentAssignmentRecord = EquipmentAssignment & Readonly<{ released?: true }>;
export type EquipmentAssignmentStore = Readonly<{
  read(deviceReference: string): Promise<readonly EquipmentAssignmentRecord[]>;
  transact(
    deviceReference: string,
    update: (current: readonly EquipmentAssignmentRecord[]) => readonly EquipmentAssignmentRecord[],
  ): Promise<void>;
}>;

/** Use the equipment owner's store to serialize assignments across patient indexes. */
export class EquipmentAssignmentDirectory {
  constructor(private readonly store: EquipmentAssignmentStore) {}

  async isReserved(deviceReference: string): Promise<boolean> {
    validateDevice(deviceReference);
    const latest = (await this.store.read(deviceReference)).at(-1);
    return latest !== undefined && latest.released === undefined;
  }

  async reserve(deviceReference: string, assignment: EquipmentAssignment): Promise<void> {
    await this.update(deviceReference, assignment, (current, existing) => {
      const latest = current.at(-1);
      if (existing?.released || (!existing && latest && !latest.released)) {
        throw new ManagerError('The equipment reservation is closed or the device is in use.', IssueType.Conflict);
      }
      return existing ? current : [...current, { indexDid: assignment.indexDid, associationId: assignment.associationId }];
    });
  }

  async release(deviceReference: string, assignment: EquipmentAssignment): Promise<void> {
    await this.update(deviceReference, assignment, (current, existing) => {
      if (!existing) throw new ManagerError('The equipment reservation was not found.', IssueType.NotFound);
      if (existing.released) return current;
      return current.map(record => record === existing ? { ...record, released: true } : record);
    });
  }

  private async update(
    deviceReference: string,
    { indexDid, associationId }: EquipmentAssignment,
    operation: (current: readonly EquipmentAssignmentRecord[], existing?: EquipmentAssignmentRecord) => readonly EquipmentAssignmentRecord[],
  ): Promise<void> {
    validateDevice(deviceReference);
    if (!isPatientDeviceAssociationId(associationId) || typeof indexDid !== 'string'
      || !/^did:web:[^\s/?#*]{1,1015}$/u.test(indexDid)) {
      throw new TypeError('An association ID and verified patient index DID are required.');
    }
    await this.store.transact(deviceReference, current => {
      const existing = current.find(record => record.associationId === associationId);
      if (existing && existing.indexDid !== indexDid) {
        throw new ManagerError('The equipment reservation belongs to a different patient index.', IssueType.Forbidden);
      }
      return operation(current, existing);
    });
  }
}

/** Lifecycle for a registered device and an already-authorized patient. */
export class PatientDeviceAssociationDirectory {
  constructor(
    private readonly store: PatientDeviceAssociationStore,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async associate(intent: AssociationIntent): Promise<PatientDeviceAssociation> {
    validateIntent(intent);
    return this.store.transact(intent.deviceReference, state => {
      const existing = state.find(record => record.id === intent.id);
      if (existing) {
        if (!sameTarget(existing.target, intent.target)) throw new ManagerError('The association ID is already in use.', IssueType.Conflict);
        requireExpectedOwner(existing, intent);
        return { state, result: existing };
      }
      const previous = state.at(-1);
      if (previous && !previous.effectiveUntil) throw new ManagerError('The device is already associated.', IssueType.Conflict);
      const effectiveFrom = this.clock().toISOString();
      if (previous?.effectiveUntil && effectiveFrom < previous.effectiveUntil) {
        throw new ManagerError('The association time precedes the previous handover.', IssueType.Conflict);
      }
      const result = {
        ...intent,
        ...buildMobilityDeviceLink({ ...intent, effectiveFrom }),
        target: { ...intent.target },
      };
      return { state: [...state, result], result };
    });
  }

  async disassociateOwned(intent: AssociationIntent & Readonly<{ ownerOrganizationDid: string | null }>): Promise<PatientDeviceAssociation> {
    if (intent.ownerOrganizationDid === undefined) throw new TypeError('The verified equipment owner is required.');
    return this.disassociate(intent);
  }

  async disassociate(intent: AssociationIntent): Promise<PatientDeviceAssociation> {
    validateIntent(intent);
    return this.store.transact(intent.deviceReference, state => {
      const index = state.findIndex(record => record.id === intent.id);
      const existing = state[index];
      if (!existing || !sameTarget(existing.target, intent.target)) throw new ManagerError('The association was not found.', IssueType.NotFound);
      requireExpectedOwner(existing, intent);
      if (existing.effectiveUntil) return { state, result: existing };
      const effectiveUntil = this.clock().toISOString();
      if (effectiveUntil < existing.effectiveFrom) throw new ManagerError('The disassociation time precedes the association.', IssueType.Conflict);
      // A cancellation in the same clock tick creates an empty measurement window.
      const result = { ...existing, effectiveUntil };
      return { state: state.map((record, row) => row === index ? result : record), result };
    });
  }

  async listActive(target: PatientDeviceAssociationTarget): Promise<DeviceAssociationState> {
    const now = this.clock().toISOString();
    const matches = await this.store.findActive(target.reference);
    return matches.filter(record => sameTarget(record.target, target)
      && record.effectiveUntil === undefined && record.effectiveFrom <= now);
  }

  async isAssigned(deviceReference: string): Promise<boolean> {
    validateDevice(deviceReference);
    const last = (await this.store.read(deviceReference)).at(-1);
    return last !== undefined && last.effectiveUntil === undefined;
  }

  async associationAt(deviceReference: string, measuredAt: string): Promise<PatientDeviceAssociation | undefined> {
    validateDevice(deviceReference);
    if (!/T.*(?:Z|[+-]\d{2}:\d{2})$/u.test(measuredAt)) {
      throw new TypeError('A measurement time with a time zone is required.');
    }
    const time = new Date(measuredAt).toISOString();
    return (await this.store.read(deviceReference)).find(record => record.effectiveFrom <= time
      && (record.effectiveUntil === undefined || time < record.effectiveUntil));
  }
}
