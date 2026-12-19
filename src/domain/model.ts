import type { Command, OutageInput, PlanSettings, PlotInput } from './validation';
export type { Command, PlanSettings };

export const SLOT_MINUTES = 15;
export const WINDOW_START = 16 * 60;
export const WINDOW_END = 22 * 60;
export const REQUEST_LIMIT = 14;
export const SAMPLE_DATE = '2026-12-18';
export const DEFAULT_SETTINGS: PlanSettings = {
  pump: 'Community pump 01', location: 'Bharatpur, Rajasthan', start: WINDOW_START, end: WINDOW_END,
};

export type Plot = PlotInput & { id: string; deferredTo?: string };
export type Outage = OutageInput & { id: string; resolved?: boolean };
export interface Slot { start: number; end: number }
export interface Booking extends Slot { plotId: string }
export interface Activity { version: number; at: string; message: string; by?: string }
export type PlanStatus = 'DRAFT' | 'PUBLISHED' | 'OUTAGE_ACTIVE' | 'COMPLETED';
export type ReasonCode = 'OUTAGE_OVERLAP' | 'INSUFFICIENT_WINDOW_AFTER_OUTAGE' | 'DEADLINE_EXCEEDED' | 'EXCEEDS_PUMP_HOURS' | 'CAPACITY_TRADEOFF';
export type SchedulingReason = { code: ReasonCode; requiredMinutes: number; availableMinutes: number };

export interface Plan {
  date?: string;
  pumpId?: string;
  status?: PlanStatus;
  publishedVersion?: number;
  settings?: PlanSettings;
  version: number;
  plots: Plot[];
  outages: Outage[];
  completed: Booking[];
  locked?: Booking[];
  activity: Activity[];
}

export interface Schedule {
  bookings: Booking[];
  waiting: string[];
  queuedMinutes: number;
}

export interface PlanView extends Plan {
  optimized: Schedule;
  baseline: Schedule;
  solver?: { solverDurationMs: number; statesEvaluated: number; isOptimal: boolean; baselineServed: number; deltaServed: number };
  reasons?: Record<string, SchedulingReason>;
}

export interface GrowerView {
  plot: Plot;
  date?: string;
  location?: string;
  pump?: string;
  booking: Slot | null;
  deferredTo?: string;
  completed: boolean;
  updatedAt: string | null;
  outages: Slot[];
  reason?: SchedulingReason;
  operatorPhone?: string;
  preferredLanguage?: 'en' | 'hi';
  linkExpiresAt?: number;
  change?: 'SHIFTED' | 'RECOVERED' | 'MISSED';
  outageDetails?: Array<Slot & { resolved: boolean; expectedRestore: number }>;
}

export type OperatorAuthConfig = { mode: 'local' } | { mode: 'cognito'; poolId: string; clientId: string; logoutUrl: string };

export function dateText(date: string, locale = 'en-IN') {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'Asia/Kolkata' }).format(new Date(`${date}T12:00:00+05:30`));
}

export function todayInIndia() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function clockText(minutes: number) {
  return `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}`;
}
