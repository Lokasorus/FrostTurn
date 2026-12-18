import { z } from 'zod';
import { SLOT_MINUTES, WINDOW_END, WINDOW_START } from './model.ts';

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
export type PlotInput = z.infer<typeof plotInput>;
export type OutageInput = z.infer<typeof outageInput>;
