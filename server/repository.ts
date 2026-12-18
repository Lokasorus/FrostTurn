import type { PlanView } from '../src/domain/model';

export interface PlanRecord {
  kind: 'plan';
  plan: PlanView;
  expiresAt: number;
}

export interface ShareRecord {
  kind: 'share';
  planKey: string;
  plotId: string;
  expiresAt: number;
}

export type RecordValue = PlanRecord | ShareRecord;

export interface Repository {
  get(key: string): Promise<RecordValue | null>;
  create(key: string, record: RecordValue): Promise<void>;
  update(key: string, version: number, record: PlanRecord): Promise<boolean>;
}

export class MemoryRepository implements Repository {
  private readonly records = new Map<string, RecordValue>();

  async get(key: string) {
    const value = this.records.get(key);
    if (!value || value.expiresAt * 1000 <= Date.now()) {
      this.records.delete(key);
      return null;
    }
    return structuredClone(value);
  }

  async create(key: string, record: RecordValue) {
    if (this.records.has(key)) throw new Error('Record already exists.');
    this.records.set(key, structuredClone(record));
  }

  async update(key: string, version: number, record: PlanRecord) {
    const current = this.records.get(key);
    if (current?.kind !== 'plan' || current.plan.version !== version || current.expiresAt * 1000 <= Date.now()) return false;
    this.records.set(key, structuredClone(record));
    return true;
  }
}
