import { applyCommand, viewPlan } from './plan';
import type { Booking, Outage, Plan } from './model';

export function simulateOutage(plan: Plan, candidate: Omit<Outage, 'id'>) {
  const current = viewPlan(plan);
  const simulated = viewPlan(applyCommand(plan, { type: 'outage', outage: candidate }, 'outage-preview', ''));
  const map = (bookings: Booking[]) => new Map(bookings.map((slot) => [slot.plotId, slot]));
  const before = map(current.optimized.bookings);
  const after = map(simulated.optimized.bookings);
  const kept: string[] = [];
  const shifted: string[] = [];
  const dropped: string[] = [];
  const recovered: string[] = [];
  for (const [id, slot] of before) {
    const destination = after.get(id);
    if (!destination) dropped.push(id);
    else if (destination.start === slot.start && destination.end === slot.end) kept.push(id);
    else shifted.push(id);
  }
  for (const id of after.keys()) if (!before.has(id)) recovered.push(id);
  return { current, simulated, bookingOrderBaseline: simulated.baseline, kept, shifted, dropped, recovered, delta: after.size - before.size };
}
