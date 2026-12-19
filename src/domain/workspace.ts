import { z } from 'zod';
import { optionalPhone, planSettingsSchema, plotInput, type PlanSettings } from './validation.ts';

export const FIRST_PUMP_ID = 'primary';
export const entityId = z.string().regex(/^[a-z0-9-]{1,36}$/);
export const directoryInput = plotInput.pick({ name: true, crop: true, minutes: true }).extend({
  grower: z.string().trim().max(60),
  phone: optionalPhone,
  language: z.enum(['en', 'hi']),
  notes: z.string().trim().max(200),
});
export type DirectoryInput = z.infer<typeof directoryInput>;
export type Pump = { id: string; version: number; archived: boolean; settings: PlanSettings };
export type DirectoryPlot = DirectoryInput & { id: string; version: number; archived: boolean };
export type AuditEntry = {
  id: string;
  action: string;
  at: string;
  target: string;
  actor: string;
  before: Record<string, string | number | boolean | null>;
  after: Record<string, string | number | boolean | null>;
};

export const pumpEdit = z.object({ version: z.number().int().nonnegative(), settings: planSettingsSchema, archived: z.boolean() });
export const directoryEdit = z.object({ version: z.number().int().positive(), plot: directoryInput, archived: z.boolean() });

export function addDays(date: string, days: number) {
  const day = new Date(`${date}T12:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}
