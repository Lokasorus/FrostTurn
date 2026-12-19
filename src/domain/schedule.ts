import { DEFAULT_SETTINGS, SLOT_MINUTES, type Booking, type Plan, type Plot, type Schedule, type SchedulingReason, type Slot } from './model.ts';

export function overlaps(first: Slot, second: Slot) {
  return first.start < second.end && second.start < first.end;
}

function availableStarts(window: Slot, blocked: Slot[]) {
  const availability = Array.from({ length: (window.end - window.start) / SLOT_MINUTES }, (_, index) => {
    const start = window.start + index * SLOT_MINUTES;
    return !blocked.some((slot) => overlaps(slot, { start, end: start + SLOT_MINUTES }));
  });

  // Precompute the earliest contiguous placement for every duration and cursor.
  return Array.from({ length: 17 }, (_, duration) => {
    const starts = new Int16Array(availability.length + 1).fill(-1);
    for (let index = availability.length - 1; index >= 0; index--) {
      const fits = index + duration <= availability.length && availability.slice(index, index + duration).every(Boolean);
      starts[index] = fits ? index : starts[index + 1];
    }
    return starts;
  });
}

function summarize(plan: Plan, proposed: Booking[]): Schedule {
  const bookings = [...plan.completed, ...(plan.locked ?? []), ...proposed].sort((a, b) => a.start - b.start);
  const bookedIds = new Set(bookings.map((booking) => booking.plotId));
  return {
    bookings,
    waiting: plan.plots.filter((plot) => !plot.deferredTo && !bookedIds.has(plot.id)).map((plot) => plot.id),
    queuedMinutes: bookings.reduce((sum, slot) => sum + slot.end - slot.start, 0),
  };
}

export function buildSchedules(plan: Plan) {
  const started = performance.now();
  const fixed = [...plan.completed, ...(plan.locked ?? [])];
  const finished = new Set(fixed.map((booking) => booking.plotId));
  const requests = plan.plots.filter((plot) => !plot.deferredTo && !finished.has(plot.id));
  const pending = [...requests].sort((a, b) => a.id < b.id ? -1 : a.id === b.id ? 0 : 1);
  const window = plan.settings ?? DEFAULT_SETTINGS;
  const blocked = [...plan.outages, ...fixed];
  const starts = availableStarts(window, blocked);

  function place(plot: Plot, cursor: number) {
    const start = starts[plot.minutes / SLOT_MINUTES][(cursor - window.start) / SLOT_MINUTES];
    if (start === -1 || start === undefined) return null;
    const minute = window.start + start * SLOT_MINUTES;
    const end = minute + plot.minutes;
    return end <= plot.deadline ? { plotId: plot.id, start: minute, end } : null;
  }

  const baselineBookings: Booking[] = [];
  let cursor = window.start;
  for (const plot of requests) {
    const booking = place(plot, cursor);
    if (booking) {
      baselineBookings.push(booking);
      cursor = booking.end;
    }
  }

  // A subset's earliest finish dominates every later finish for that same subset.
  // Extending those states explores every feasible order, including across outages.
  const stateCount = 1 << pending.length;
  const ends = new Int16Array(stateCount).fill(-1);
  const last = new Int8Array(stateCount).fill(-1);
  const totals = new Uint8Array(stateCount);
  const minutes = new Uint16Array(stateCount);
  const slack = new Int16Array(stateCount);
  ends[0] = window.start;
  let best = 0;
  let statesEvaluated = 0;

  for (let mask = 0; mask < stateCount; mask++) {
    if (ends[mask] === -1) continue;
    statesEvaluated += 1;
    if (totals[mask] > totals[best] || (totals[mask] === totals[best] && (
      minutes[mask] > minutes[best] || (minutes[mask] === minutes[best] && (
        slack[mask] < slack[best] || (slack[mask] === slack[best] && mask > best)
      ))
    ))) best = mask;
    for (let index = 0; index < pending.length; index++) {
      const bit = 1 << (pending.length - index - 1);
      if (mask & bit) continue;
      const booking = place(pending[index], ends[mask]);
      if (!booking) continue;
      const next = mask | bit;
      const previousLast = pending[last[next]];
      const putsUrgentWorkEarlier = booking.end === ends[next] && pending[index].deadline > previousLast?.deadline;
      if (ends[next] === -1 || booking.end < ends[next] || putsUrgentWorkEarlier) {
        ends[next] = booking.end;
        totals[next] = totals[mask] + 1;
        minutes[next] = minutes[mask] + pending[index].minutes;
        slack[next] = slack[mask] + pending[index].deadline - window.start - pending[index].minutes;
        last[next] = index;
      }
    }
  }

  const optimizedBookings: Booking[] = [];
  for (let mask = best; mask; ) {
    const index = last[mask];
    const plot = pending[index];
    optimizedBookings.push({ plotId: plot.id, start: ends[mask] - plot.minutes, end: ends[mask] });
    mask ^= 1 << (pending.length - index - 1);
  }

  const optimized = summarize(plan, optimizedBookings);
  const baseline = summarize(plan, baselineBookings);
  const waiting = new Set(optimized.waiting);
  const reasons = Object.fromEntries(pending.filter(({ id }) => waiting.has(id)).map((plot) => {
    let available = 0;
    let streak = 0;
    for (let start = window.start; start + SLOT_MINUTES <= Math.min(plot.deadline, window.end); start += SLOT_MINUTES) {
      const slot = { start, end: start + SLOT_MINUTES };
      streak = blocked.some((block) => overlaps(block, slot)) ? 0 : streak + SLOT_MINUTES;
      available = Math.max(available, streak);
    }
    const first = { start: window.start, end: window.start + plot.minutes };
    const code: SchedulingReason['code'] = plot.minutes > window.end - window.start ? 'EXCEEDS_PUMP_HOURS'
      : first.end > plot.deadline ? 'DEADLINE_EXCEEDED'
      : available >= plot.minutes || !plan.outages.length ? 'CAPACITY_TRADEOFF'
      : plan.outages.some((outage) => overlaps(first, outage)) ? 'OUTAGE_OVERLAP' : 'INSUFFICIENT_WINDOW_AFTER_OUTAGE';
    return [plot.id, { code, requiredMinutes: plot.minutes, availableMinutes: available } satisfies SchedulingReason];
  }));
  return { optimized, baseline, reasons, solver: { solverDurationMs: Math.round((performance.now() - started) * 100) / 100, statesEvaluated, isOptimal: true, baselineServed: baseline.bookings.length, deltaServed: optimized.bookings.length - baseline.bookings.length } };
}
