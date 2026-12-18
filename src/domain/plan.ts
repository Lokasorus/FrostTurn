import { DEFAULT_SETTINGS, REQUEST_LIMIT, SAMPLE_DATE, clockText, type Command, type Plan, type PlanSettings, type PlanView } from './model.ts';
import { commandSchema } from './validation.ts';
import { buildSchedules, overlaps } from './schedule.ts';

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
    date: SAMPLE_DATE,
    version: 1,
    plots: seeds.map(([name, crop, minutes, deadline], index) => ({ id: `plot-${index + 1}`, name, crop, minutes, deadline })),
    outages: [], completed: [], activity: [],
  };
}

export function emptyPlan(date: string, settings: PlanSettings): Plan {
  return { date, settings, version: 1, plots: [], outages: [], completed: [], activity: [] };
}

export function viewPlan(plan: Plan): PlanView {
  return { ...plan, ...buildSchedules(plan) };
}

export function applyCommand(plan: Plan, input: Command, id: string, at: string): Plan {
  const parsed = commandSchema.safeParse(input);
  if (!parsed.success) throw new PlanError(parsed.error.issues[0]?.message ?? 'Invalid plan update.');
  const command = parsed.data;
  const next = { ...plan, version: plan.version + 1 };
  const { start, end } = plan.settings ?? DEFAULT_SETTINGS;
  let message: string;
  switch (command.type) {
    case 'outage':
      if (command.outage.start < start || command.outage.end > end) throw new PlanError('Enter an outage within this plan’s pumping hours.');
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
      if (command.plot.deadline <= start || command.plot.deadline > end) throw new PlanError('Enter a deadline within this plan’s pumping hours.');
      if (plan.plots.length >= REQUEST_LIMIT) throw new PlanError(`This pump can hold ${REQUEST_LIMIT} requests per plan.`);
      next.plots = [...plan.plots, { ...command.plot, id }];
      message = `Request added for ${command.plot.name}`;
      break;
    case 'edit': {
      if (command.plot.deadline <= start || command.plot.deadline > end) throw new PlanError('Enter a deadline within this plan’s pumping hours.');
      const plot = plan.plots.find((entry) => entry.id === command.id);
      if (!plot) throw new PlanError('That request has already been removed.');
      if (plan.completed.some((booking) => booking.plotId === plot.id)) throw new PlanError('A completed turn cannot be edited.');
      next.plots = plan.plots.map((entry) => entry.id === plot.id ? { ...command.plot, id: plot.id } : entry);
      message = `Request updated for ${command.plot.name}`;
      break;
    }
    case 'settings': {
      const hours = command.settings;
      if (plan.plots.some((plot) => plot.deadline <= hours.start || plot.deadline > hours.end)) {
        throw new PlanError('The new hours exclude an existing deadline. Update the request first.');
      }
      if ([...plan.completed, ...plan.outages].some((slot) => slot.start < hours.start || slot.end > hours.end)) {
        throw new PlanError('The new hours exclude a completed turn or a recorded outage.');
      }
      next.settings = hours;
      message = 'Pump details and operating hours updated';
      break;
    }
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
