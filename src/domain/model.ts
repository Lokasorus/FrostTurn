import { z } from 'zod';

export const SLOT_MINUTES = 15;
export const WINDOW_START = 16 * 60;
export const WINDOW_END = 22 * 60;
export const REQUEST_LIMIT = 14;

const clock = z.number().int().min(WINDOW_START).max(WINDOW_END).multipleOf(SLOT_MINUTES);
const id = z.string().min(1).max(36);

const plotInput = z.object({
  name: z.string().trim().min(2).max(42),
  crop: z.string().trim().min(2).max(30),
  minutes: z.number().int().min(SLOT_MINUTES).max(120).multipleOf(SLOT_MINUTES),
  deadline: clock.min(WINDOW_START + SLOT_MINUTES),
});

const outageInput = z.object({ start: clock, end: clock, reason: z.string().trim().min(2).max(48) })
  .refine(({ start, end }) => start < end, 'Restoration must be after the outage starts.');

export const commandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('add'), plot: plotInput }),
  z.object({ type: z.literal('remove'), id }),
  z.object({ type: z.literal('complete'), id }),
  z.object({ type: z.literal('outage'), outage: outageInput }),
  z.object({ type: z.literal('clear-outage'), id }),
  z.object({ type: z.literal('reset') }),
]);

export type Command = z.infer<typeof commandSchema>;
export type Plot = z.infer<typeof plotInput> & { id: string };
export type Outage = z.infer<typeof outageInput> & { id: string };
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
}

export function clockText(minutes: number) {
  return `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}`;
}
