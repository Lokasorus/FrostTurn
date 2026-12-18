import { DEFAULT_SETTINGS, SLOT_MINUTES, type Booking, type Plan, type Plot, type Schedule, type Slot } from './model.ts';

export function overlaps(first: Slot, second: Slot) {
  return first.start < second.end && second.start < first.end;
}

function availableStarts(window: Slot, blocked: Slot[]) {
  const availability = Array.from({ length: (window.end - window.start) / SLOT_MINUTES }, (_, index) => {
    const start = window.start + index * SLOT_MINUTES;
    return !blocked.some((slot) => overlaps(slot, { start, end: start + SLOT_MINUTES }));
  });

  // Precompute the earliest contiguous placement for every duration and cursor.
  return Array.from({ length: 9 }, (_, duration) => {
    const starts = new Int16Array(availability.length + 1).fill(-1);
    for (let index = availability.length - 1; index >= 0; index--) {
      const fits = index + duration <= availability.length && availability.slice(index, index + duration).every(Boolean);
      starts[index] = fits ? index : starts[index + 1];
    }
    return starts;
  });
}

function summarize(plan: Plan, proposed: Booking[]): Schedule {
  const bookings = [...plan.completed, ...proposed].sort((a, b) => a.start - b.start);
  const bookedIds = new Set(bookings.map((booking) => booking.plotId));
  return {
    bookings,
    waiting: plan.plots.filter((plot) => !bookedIds.has(plot.id)).map((plot) => plot.id),
    queuedMinutes: bookings.reduce((sum, slot) => sum + slot.end - slot.start, 0),
  };
}

export function buildSchedules(plan: Plan) {
  const finished = new Set(plan.completed.map((booking) => booking.plotId));
  const pending = plan.plots.filter((plot) => !finished.has(plot.id));
  const window = plan.settings ?? DEFAULT_SETTINGS;
  const starts = availableStarts(window, [...plan.outages, ...plan.completed]);

  function place(plot: Plot, cursor: number) {
    const start = starts[plot.minutes / SLOT_MINUTES][(cursor - window.start) / SLOT_MINUTES];
    if (start === -1) return null;
    const minute = window.start + start * SLOT_MINUTES;
    const end = minute + plot.minutes;
    return end <= plot.deadline ? { plotId: plot.id, start: minute, end } : null;
  }

  const baselineBookings: Booking[] = [];
  let cursor = window.start;
  for (const plot of pending) {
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
  ends[0] = window.start;
  let best = 0;

  for (let mask = 0; mask < stateCount; mask++) {
    if (ends[mask] === -1) continue;
    // Older requests are higher-order bits. Prefer them when counts are equal.
    if (totals[mask] > totals[best] || (totals[mask] === totals[best] && mask > best)) best = mask;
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

  return { optimized: summarize(plan, optimizedBookings), baseline: summarize(plan, baselineBookings) };
}
