import type { Command, OutageInput, PlotInput } from './validation';
export type { Command };

export const SLOT_MINUTES = 15;
export const WINDOW_START = 16 * 60;
export const WINDOW_END = 22 * 60;
export const REQUEST_LIMIT = 14;

export type Plot = PlotInput & { id: string };
export type Outage = OutageInput & { id: string };
export interface Slot { start: number; end: number }
export interface Booking extends Slot { plotId: string }
export interface Activity { version: number; at: string; message: string }

export interface Plan {
  version: number;
  plots: Plot[];
  outages: Outage[];
  completed: Booking[];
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
}

export interface GrowerView {
  plot: Plot;
  booking: Slot | null;
  completed: boolean;
  updatedAt: string | null;
  outages: Slot[];
}

export function clockText(minutes: number) {
  return `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}`;
}
