import { REQUEST_LIMIT, clockText, commandSchema, type Command, type GrowerView, type Plan, type PlanView } from './model';
import { buildSchedules, overlaps } from './schedule';

export class PlanError extends Error {}

const seeds = [
  ['Canal Bend', 'Mustard', 45, 1260], ['Khejri Field', 'Chickpea', 30, 1200],
  ['School Road', 'Peas', 30, 1110], ['East Bund', 'Mustard', 30, 1305],
  ['Pond Side', 'Rabi onion', 15, 1080], ['Neem Corner', 'Cabbage', 15, 1170],
  ['Well Lane', 'Chickpea', 30, 1275], ['Sarai North', 'Peas', 15, 1140],
  ['Sarai South', 'Mustard', 30, 1320], ['Clay Bank', 'Rabi onion', 15, 1230],
  ['Old Path', 'Cabbage', 15, 1245], ['Station Edge', 'Mustard', 30, 1320],
] as const;

export function samplePlan(): Plan {
  return {
    version: 1,
    plots: seeds.map(([name, crop, minutes, deadline], index) => ({ id: `plot-${index + 1}`, name, crop, minutes, deadline })),
    outages: [], completed: [], activity: [],
  };
}

export function viewPlan(plan: Plan): PlanView {
  return { ...plan, ...buildSchedules(plan) };
}

export function growerView(plan: Plan, id: string): GrowerView | null {
  const plot = plan.plots.find((entry) => entry.id === id);
  if (!plot) return null;
  const booking = buildSchedules(plan).optimized.bookings.find((entry) => entry.plotId === id);
  return {
    plot,
    booking: booking ? { start: booking.start, end: booking.end } : null,
    completed: plan.completed.some((entry) => entry.plotId === id),
    updatedAt: plan.activity[0]?.at ?? null,
  };
}

export function applyCommand(plan: Plan, input: Command, id: string, at: string): Plan {
  const parsed = commandSchema.safeParse(input);
  if (!parsed.success) throw new PlanError(parsed.error.issues[0]?.message ?? 'Invalid plan update.');
  const command = parsed.data;
  const next = { ...plan, version: plan.version + 1 };
  let message: string;
  switch (command.type) {
    case 'outage':
      if (plan.outages.length >= 10) throw new PlanError('This plan already has 10 outages.');
      if (plan.completed.some((slot) => overlaps(slot, command.outage))) throw new PlanError('An outage cannot cover a completed turn.');
      if (plan.outages.some((slot) => overlaps(slot, command.outage))) throw new PlanError('This overlaps an outage already recorded.');
      next.outages = [...plan.outages, { ...command.outage, id }].sort((a, b) => a.start - b.start);
      message = `Outage recorded for ${clockText(command.outage.start)}–${clockText(command.outage.end)}`;
      break;
    case 'clear-outage': {
      if (!plan.outages.some((outage) => outage.id === command.id)) throw new PlanError('That outage has already been removed.');
      next.outages = plan.outages.filter((outage) => outage.id !== command.id);
      message = 'Outage removed and schedule recalculated';
      break;
    }
    case 'add':
      if (plan.plots.length >= REQUEST_LIMIT) throw new PlanError(`This pump can hold ${REQUEST_LIMIT} requests per plan.`);
      next.plots = [...plan.plots, { ...command.plot, id }];
      message = `Request added for ${command.plot.name}`;
      break;
    case 'remove': {
      const plot = plan.plots.find((entry) => entry.id === command.id);
      if (!plot) throw new PlanError('That request has already been removed.');
      if (plan.completed.some((booking) => booking.plotId === command.id)) throw new PlanError('A completed turn cannot be removed.');
      next.plots = plan.plots.filter((entry) => entry.id !== command.id);
      message = `Request removed for ${plot.name}`;
      break;
    }
    case 'complete': {
      const plot = plan.plots.find((entry) => entry.id === command.id);
      if (!plot) throw new PlanError('That request has already been removed.');
      if (plan.completed.some((booking) => booking.plotId === command.id)) throw new PlanError('That turn is already complete.');
      const booking = buildSchedules(plan).optimized.bookings.find((entry) => entry.plotId === command.id);
      if (!booking) throw new PlanError('Assign a turn before marking it complete.');
      next.completed = [...plan.completed, booking];
      message = `Turn completed for ${plot.name}`;
      break;
    }
    case 'reset':
      Object.assign(next, samplePlan(), { version: next.version });
      message = 'Sample plan restored';
      break;
  }

  next.activity = [{ version: next.version, at, message }, ...plan.activity].slice(0, 20);
  return next;
}
