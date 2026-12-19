import { describe, expect, it } from 'vitest';
import type { Plan, Plot, Slot } from './model';
import { applyCommand, samplePlan, viewPlan } from './plan';
import { buildSchedules, overlaps } from './schedule';
import { simulateOutage } from './simulate';

const at = '2026-12-18T12:00:00.000Z';
const outage = { start: 1035, end: 1110, reason: 'Power cut' };

describe('pump scheduling', () => {
  it('finds the known improvement after an outage without overlapping turns or deadlines', () => {
    const plan = applyCommand(samplePlan(), { type: 'outage', outage }, 'cut', at);
    const { optimized, baseline } = buildSchedules(plan);
    expect(optimized.bookings).toHaveLength(11);
    expect(baseline.bookings).toHaveLength(9);
    expect(optimized.waiting).toHaveLength(1);
    for (const [index, turn] of optimized.bookings.entries()) {
      const plot = plan.plots.find((entry) => entry.id === turn.plotId)!;
      expect(turn.end).toBeLessThanOrEqual(plot.deadline);
      expect(turn.end - turn.start).toBe(plot.minutes);
      expect(overlaps(turn, outage)).toBe(false);
      if (index > 0) expect(optimized.bookings[index - 1].end).toBeLessThanOrEqual(turn.start);
    }
  });

  it('keeps a completed turn fixed and rejects a conflicting outage', () => {
    const original = viewPlan(samplePlan());
    const first = original.optimized.bookings[0];
    const completed = applyCommand(original, { type: 'complete', id: first.plotId }, 'unused', at);
    expect(viewPlan(completed).optimized.bookings[0]).toEqual(first);
    expect(() => applyCommand(completed, { type: 'outage', outage: { start: first.start, end: first.end, reason: 'Power cut' } }, 'cut', at)).toThrow(/completed turn/);
    expect(() => applyCommand(completed, { type: 'remove', id: first.plotId }, 'unused', at)).toThrow(/completed turn/);
  });

  it('maximizes minutes when just one turn can meet its deadline', () => {
    const older: Plot = { id: 'older', name: 'First field', crop: 'Mustard', deadline: 1035, minutes: 75 };
    const newer: Plot = { ...older, id: 'newer', minutes: 15 };
    const plan = { ...samplePlan(), plots: [older, newer] };
    expect(buildSchedules(plan).optimized.waiting).toEqual(['newer']);
  });

  it('simulates without changing the day and evaluates at most 16,384 states', () => {
    const existing = samplePlan();
    const original = structuredClone(existing);
    const simulation = simulateOutage(existing, outage);
    expect(existing).toEqual(original);
    expect(simulation.dropped).toHaveLength(1);
    expect(simulation.delta).toBe(-1);
    const plots = Array.from({ length: 14 }, (_, index) => ({ id: String(index), name: `Plot ${index}`, crop: 'Peas', minutes: 15, deadline: 1440 }));
    const plan = { ...existing, plots, settings: { pump: 'Test', location: 'Bharatpur', start: 0, end: 1440 } };
    const possible = buildSchedules(plan);
    expect(possible.solver.statesEvaluated).toBe(16_384);
    expect(possible.optimized.bookings).toHaveLength(14);
    expect(simulateOutage(plan, { start: 0, end: 1440, reason: 'Full-day outage' }).simulated.optimized.bookings).toHaveLength(0);
  });

  it('agrees with exhaustive permutations across small disrupted plans', () => {
    function exhaustive(plots: Plot[], blocks: Slot[], cursor: number): number {
      let best = 0;
      for (const [index, plot] of plots.entries()) {
        for (let start = cursor; start + plot.minutes <= plot.deadline; start += 15) {
          const slot = { start, end: start + plot.minutes };
          if (blocks.some((block) => overlaps(slot, block))) continue;
          best = Math.max(best, 1 + exhaustive(plots.filter((_, i) => i !== index), blocks, slot.end));
          break;
        }
      }
      return best;
    }

    for (let variant = 0; variant < 16; variant++) {
      const plots = samplePlan().plots.slice(0, 5).map((plot, index) => ({
        ...plot, minutes: 15 + 15 * ((index + variant) % 4), deadline: 1020 + 15 * ((index * 3 + variant) % 10),
      }));
      const plan: Plan = { ...samplePlan(), plots, outages: [{ id: 'cut', start: 990 + 15 * (variant % 7), end: 1050 + 15 * (variant % 7), reason: 'Power cut' }] };
      expect(buildSchedules(plan).optimized.bookings).toHaveLength(exhaustive(plots, plan.outages, 960));
    }
  });
});
