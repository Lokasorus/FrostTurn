import type { PlanView } from '../src/domain/model';
import type { OperatorWorkspace } from '../src/domain/validation';

export const OPERATOR_DATE_INDEX = 'OperatorDates';

export interface PlanRecord {
  kind: 'plan';
  plan: PlanView;
  operator?: string;
  expiresAt?: number;
}

export interface ShareRecord {
  kind: 'share';
  planKey: string;
  plotId: string;
  expiresAt: number;
}

export interface ProfileRecord {
  kind: 'profile';
  version: number;
  workspace: OperatorWorkspace;
  expiresAt?: never;
}

export type RecordValue = PlanRecord | ShareRecord | ProfileRecord;

export function isCurrent(record: RecordValue) {
  return record.expiresAt === undefined || record.expiresAt * 1000 > Date.now();
}

export interface Repository {
  get(key: string): Promise<RecordValue | null>;
  create(key: string, record: RecordValue): Promise<boolean>;
  update(key: string, version: number, record: PlanRecord): Promise<boolean>;
  updateProfile(key: string, version: number, record: ProfileRecord): Promise<boolean>;
  upcomingDates(operator: string, from: string): Promise<string[]>;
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

  async upcomingDates(operator: string, from: string) {
    return [...this.records.values()].flatMap((record) => record.kind === 'plan' && record.operator === operator && record.plan.date && record.plan.date >= from ? [record.plan.date] : []).sort().slice(0, 15);
  }
}
