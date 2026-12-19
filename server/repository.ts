import type { PlanView, Slot } from '../src/domain/model';
import type { OperatorWorkspace } from '../src/domain/validation';
import type { AuditEntry, DirectoryPlot, Pump } from '../src/domain/workspace';
import type { SealedLink } from './link-crypto';
import type { InboxEntry } from '../src/domain/workflow';

export const OPERATOR_DATE_INDEX = 'OperatorDates';

export interface PlanRecord {
  kind: 'plan';
  plan: PlanView;
  operator?: string;
  published?: PlanView;
  previousTurns?: Record<string, Slot | null>;
  publishing?: true;
  expiresAt?: number;
}

export interface ShareRecord {
  kind: 'share';
  planKey: string;
  plotId: string;
  expiresAt: number;
  linkVersion?: number;
}

export interface ProfileRecord {
  kind: 'profile';
  version: number;
  workspace: OperatorWorkspace;
  expiresAt?: never;
}

type Indexed = { group: string; order: string; expiresAt?: never };
export type PumpRecord = Indexed & { kind: 'pump'; version: number; pump: Pump };
export type DirectoryRecord = Indexed & { kind: 'directory'; version: number; plot: DirectoryPlot };
export type AuditRecord = Indexed & { kind: 'audit'; entry: AuditEntry };
export type OperationRecord = { kind: 'operation'; hash: string; status: number; response: object; expiresAt: number };
export type LinkRecord = { kind: 'link'; version: number; tokenHash?: string; sealed?: SealedLink; linkExpiresAt: number; expiresAt: number };
export type WorkflowRecord = { kind: 'workflow'; version: number; pending: Record<string, number>; pendingIds?: Record<string, string[]>; intake?: { enabled: boolean; hash: string; sealed: SealedLink }; expiresAt?: never };
export type IntakeLookup = { kind: 'intake'; scope: string; pump: string; expiresAt?: never };
export type InboxRecord = { kind: 'inbox'; version: number; group: string; order: string; entry: InboxEntry; receipt?: { hash: string; sealed: SealedLink }; link?: { key: string; version: number }; expiresAt: number };
export type ReceiptLookup = { kind: 'receipt'; requestKey: string; expiresAt: number };
export type TicketActions = { kind: 'ticket-actions'; version: number; latest?: string; confirmedAt?: string; slot?: Slot; expiresAt: number };
export type RecordValue = PlanRecord | ShareRecord | ProfileRecord | PumpRecord | DirectoryRecord | AuditRecord | OperationRecord | LinkRecord | WorkflowRecord | IntakeLookup | InboxRecord | ReceiptLookup | TicketActions;
export type IndexKey = { pk: string; operator: string; scheduledDate: string };
export type PendingWrite = { key: string; record: RecordValue; version?: number; checkOnly?: boolean };

export function indexKey(pk: string, value: RecordValue): IndexKey | undefined {
  if ('group' in value) return { pk, operator: value.group, scheduledDate: value.order };
  if (value.kind === 'plan' && value.operator && value.plan.date) return { pk, operator: value.operator, scheduledDate: value.plan.date };
  return undefined;
}

export function versionOf(record: RecordValue) {
  return record.kind === 'plan' ? record.plan.version : 'version' in record ? record.version : undefined;
}

export function isCurrent(record: RecordValue) {
  return record.expiresAt === undefined || record.expiresAt * 1000 > Date.now();
}

export interface Repository {
  get(key: string): Promise<RecordValue | null>;
  create(key: string, record: RecordValue): Promise<boolean>;
  update(key: string, version: number, record: PlanRecord): Promise<boolean>;
  updateProfile(key: string, version: number, record: ProfileRecord): Promise<boolean>;
  upcomingDates(operator: string, from: string, descending?: boolean): Promise<string[]>;
  indexed(group: string, prefix: string, cursor?: IndexKey, descending?: boolean): Promise<{ records: RecordValue[]; next?: IndexKey }>;
  commit(writes: PendingWrite[]): Promise<boolean>;
}

export class MemoryRepository implements Repository {
  private readonly records = new Map<string, RecordValue>();

  async get(key: string) {
    const value = this.records.get(key);
    if (!value || !isCurrent(value)) {
      this.records.delete(key);
      return null;
    }
    return structuredClone(value);
  }

  async create(key: string, record: RecordValue) {
    if (this.records.has(key)) return false;
    this.records.set(key, structuredClone(record));
    return true;
  }

  async update(key: string, version: number, record: PlanRecord) {
    const current = this.records.get(key);
    if (current?.kind !== 'plan' || current.plan.version !== version || !isCurrent(current)) return false;
    this.records.set(key, structuredClone(record));
    return true;
  }

  async updateProfile(key: string, version: number, record: ProfileRecord) {
    const current = this.records.get(key);
    if (current?.kind !== 'profile' || current.version !== version) return false;
    this.records.set(key, structuredClone(record));
    return true;
  }

  async upcomingDates(operator: string, from: string, descending = false) {
    const available = [...this.records.values()].flatMap((record) => record.kind === 'plan' && record.operator === operator && record.plan.date && (descending ? record.plan.date < from : record.plan.date >= from) ? [record.plan.date] : []).sort();
    return (descending ? available.reverse() : available).slice(0, 15);
  }

  async indexed(group: string, prefix: string, cursor?: IndexKey, descending = false) {
    const keys = [...this.records.entries()].flatMap(([pk, record]) => {
      const key = indexKey(pk, record);
      return key?.operator === group && key.scheduledDate.startsWith(prefix) && isCurrent(record) ? [key] : [];
    }).sort((a, b) => a.scheduledDate === b.scheduledDate ? 0 : a.scheduledDate < b.scheduledDate ? -1 : 1);
    if (descending) keys.reverse();
    const start = cursor ? keys.findIndex((key) => descending ? key.scheduledDate < cursor.scheduledDate : key.scheduledDate > cursor.scheduledDate) : 0;
    const selected = start === -1 ? [] : keys.slice(start, start + 20);
    return {
      records: selected.map(({ pk }) => structuredClone(this.records.get(pk)!)),
      next: start + selected.length < keys.length && selected.length ? selected.at(-1) : undefined,
    };
  }

  async commit(writes: PendingWrite[]) {
    for (const { key, version } of writes) {
      const existing = this.records.get(key);
      if (version === undefined ? existing && isCurrent(existing) : !existing || !isCurrent(existing) || versionOf(existing) !== version) return false;
    }
    for (const { key, record, checkOnly } of writes) if (!checkOnly) this.records.set(key, structuredClone(record));
    return true;
  }
}
