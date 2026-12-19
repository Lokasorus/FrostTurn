import { z } from 'zod';
import { SLOT_MINUTES } from './model.ts';

const clock = z.number().int().min(0).max(24 * 60).multipleOf(SLOT_MINUTES);
const id = z.string().min(1).max(36);
export const operatorDate = z.iso.date();

export const planSettingsSchema = z.object({
  pump: z.string().trim().min(2).max(50),
  location: z.string().trim().min(2).max(60),
  start: clock,
  end: clock,
}).refine(({ start, end }) => start < end, 'The pump must close after it opens.');

export const plotInput = z.object({
  name: z.string().trim().min(2).max(42),
  crop: z.string().trim().min(2).max(30),
  minutes: z.number().int().min(SLOT_MINUTES).max(240).multipleOf(SLOT_MINUTES),
  deadline: clock.min(SLOT_MINUTES),
  directoryId: id.optional(),
});

export const optionalPhone = z.string().trim().regex(/^(?:|\+[1-9]\d{7,14})$/, 'Use an international phone number such as +91 followed by the number.');
export const workspaceSchema = z.object({
  profile: z.object({
    displayName: z.string().trim().min(2).max(60),
    shed: z.string().trim().min(2).max(60),
    village: z.string().trim().min(2).max(60),
    phone: optionalPhone,
    language: z.enum(['hi', 'en']),
  }),
  pump: planSettingsSchema,
  plots: z.array(plotInput).max(14),
}).refine(({ plots, pump }) => plots.every((plot) => plot.deadline > pump.start && plot.deadline <= pump.end), {
  message: 'Every plot deadline must be inside the pump’s operating hours.',
}).refine(({ plots }) => new Set(plots.map((plot) => plot.name.normalize('NFKC').toLowerCase())).size === plots.length, {
  message: 'Plot labels must be unique.',
});

const outageInput = z.object({
  start: clock, end: clock, reason: z.string().trim().min(2).max(48),
  expectedRestore: clock.optional(),
  reportedEnd: clock.optional(),
  note: z.string().trim().max(120).optional(),
}).refine(({ start, expectedRestore }) => expectedRestore === undefined || expectedRestore > start, 'The expected restoration must follow the outage start.')
  .refine(({ start, reportedEnd }) => reportedEnd === undefined || reportedEnd > start, 'The reported end must follow the outage start.')
  .refine(({ start, end }) => start < end, 'Restoration must be after the outage starts.');

export const commandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('add'), plot: plotInput }),
  z.object({ type: z.literal('edit'), id, plot: plotInput }),
  z.object({ type: z.literal('settings'), settings: planSettingsSchema }),
  z.object({ type: z.literal('remove'), id }),
  z.object({ type: z.literal('complete'), id }),
  z.object({ type: z.literal('outage'), outage: outageInput }),
  z.object({ type: z.literal('publish-outage'), outage: outageInput }),
  z.object({ type: z.literal('edit-outage'), id, outage: outageInput }),
  z.object({ type: z.literal('clear-outage'), id }),
  z.object({ type: z.literal('resolve-outage'), id, end: clock }),
  z.object({ type: z.literal('publish') }),
  z.object({ type: z.literal('close-plan') }),
  z.object({ type: z.literal('reset') }),
]);

export type Command = z.infer<typeof commandSchema>;
export type PlotInput = z.infer<typeof plotInput>;
export type OutageInput = z.infer<typeof outageInput>;
export type PlanSettings = z.infer<typeof planSettingsSchema>;
export type OperatorWorkspace = z.infer<typeof workspaceSchema>;
