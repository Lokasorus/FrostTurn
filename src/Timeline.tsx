import { ArrowUpRight, Check, ChevronRight, ShieldCheck, TriangleAlert } from 'lucide-react';
import { DEFAULT_SETTINGS, clockText, type PlanView, type Plot, type Slot } from './domain/model';

export type Strategy = 'optimized' | 'baseline';
export function Timeline({ plan, strategy, setStrategy, select, confirmations = [] }: { plan: PlanView; strategy: Strategy; setStrategy: (value: Strategy) => void; select: (plot: Plot) => void; confirmations?: string[] }) {
  const window = plan.settings ?? DEFAULT_SETTINGS;
  const duration = window.end - window.start;
  const step = [15, 30, 60, 90, 120, 180, 240].find((interval) => duration <= interval * 6) ?? 240;
  const times = Array.from({ length: Math.floor(duration / step) + 1 }, (_, index) => window.start + index * step);
  const position = (minute: number) => `${(minute - window.start) / duration * 100}%`;
  const segment = (slot: Slot) => ({ left: position(slot.start), width: `${(slot.end - slot.start) / duration * 100}%` });
  const results = plan[strategy];
  const bookings = new Map(results.bookings.map((booking) => [booking.plotId, booking]));
  const rows = [...plan.plots].sort((a, b) => (bookings.get(a.id)?.start ?? Infinity) - (bookings.get(b.id)?.start ?? Infinity));

  return <section className="panel timeline-panel" id="pump-timeline" aria-labelledby="timeline-title">
    <header className="panel-heading timeline-heading">
      <div><h2 id="timeline-title">Pump timeline</h2><p>{strategy === 'baseline' ? 'Comparison preview. Grower links use the smart plan.' : 'One pump, one plot at a time'}</p></div>
      <div className="segmented" aria-label="Scheduling strategy">
        <button type="button" aria-pressed={strategy === 'optimized'} onClick={() => setStrategy('optimized')}>Smart plan</button>
        <button type="button" aria-pressed={strategy === 'baseline'} onClick={() => setStrategy('baseline')}>Booking order</button>
      </div>
    </header>
    <div className="legend"><span><i className="legend-turn" />Pump turn</span><span><i className="legend-outage" />Power outage</span><span><i className="legend-deadline" />Deadline</span><span className="legend-zone">All times IST</span></div>
    {rows.length ? <table className="timeline-table">
      <thead><tr><th scope="col">Plot</th><th scope="col" className="axis-column"><div className="timeline-axis">{times.map((time) => <span key={time} style={{ left: position(time) }}>{clockText(time)}</span>)}</div></th><th scope="col" className="turn-column">Turn</th></tr></thead>
      <tbody>{rows.map((plot) => {
        const booking = bookings.get(plot.id);
        const completed = plan.completed.some((slot) => slot.plotId === plot.id);
        return <tr key={plot.id}>
          <th scope="row"><button className="plot-button" title="Plot details and grower link" onClick={() => select(plot)}><span>{plot.name}</span><small>{plot.crop} <span aria-hidden="true">·</span> {plot.minutes} min</small><ChevronRight size={16} className="plot-chevron" aria-hidden="true" /></button></th>
          <td className="axis-column"><div className="timeline-track" aria-hidden="true">
            {times.map((time) => <i className="hour-line" key={time} style={{ left: position(time) }} />)}
            {plan.outages.map((outage) => <i className="cut-band" key={outage.id} style={segment(outage)} />)}
            <i className="deadline-line" style={{ left: position(plot.deadline) }} />
            {booking && <span className={`turn-block ${completed ? 'turn-completed' : ''}`} style={segment(booking)} key={`${booking.start}-${booking.end}`} />}
          </div></td>
          <td className="turn-column">{booking ? <><span className="turn-time">{clockText(booking.start)}–{clockText(booking.end)}</span><small>{completed ? 'Complete' : `By ${clockText(plot.deadline)}`}</small>{strategy === 'optimized' && confirmations.includes(plot.id) && <span className="confirmed-turn"><Check size={13} />Confirmed</span>}</> : <><span className="waiting-label">{plot.deferredTo ? 'Deferred' : 'Needs backup'}</span><small>{plot.deferredTo ?? `By ${clockText(plot.deadline)}`}</small></>}</td>
        </tr>;
      })}</tbody>
    </table> : <p className="empty-table">There are no plot requests. Add one to start planning.</p>}
  </section>;
}

export function StatusRail({ plan, select }: { plan: PlanView; select: (plot: Plot) => void }) {
  const waiting = plan.plots.filter((plot) => plan.optimized.waiting.includes(plot.id));
  const lift = plan.optimized.bookings.length - plan.baseline.bookings.length;
  return <aside className="status-rail" aria-label="Plan status">
    <section className="panel watch-panel">
      <header className="panel-heading"><div><h2 id="needs-attention" tabIndex={-1}>Needs attention</h2><p>Smart plan plots without a turn</p></div><span className={`count-chip ${waiting.length ? 'count-alert' : ''}`}>{waiting.length}</span></header>
      {waiting.length ? <div className="watch-list">{waiting.map((plot) => <button key={plot.id} type="button" onClick={() => select(plot)}><TriangleAlert size={17} /><span><strong>{plot.name}</strong><small>Finish by {clockText(plot.deadline)}</small></span><ChevronRight size={16} /></button>)}</div> : <div className="watch-empty"><ShieldCheck size={25} /><strong>Every plot has a turn</strong><p>If an outage leaves a plot without a turn, it will appear here.</p></div>}
    </section>
    <section className="panel comparison">
      <header className="panel-heading"><div><h2>Plan comparison</h2><p>Turns that finish on time</p></div><ArrowUpRight size={20} /></header>
      <div className="comparison-body">
        {[['Smart plan', plan.optimized.bookings.length], ['Booking order', plan.baseline.bookings.length]].map(([label, count], index) => <div className="compare-row" key={label}><div><span>{label}</span><strong>{count}/{plan.plots.length}</strong></div><div className="meter" aria-hidden="true"><i className={index ? 'meter-secondary' : ''} style={{ width: `${plan.plots.length ? Number(count) / plan.plots.length * 100 : 0}%` }} /></div></div>)}
        <p>{lift > 0 ? <><strong>+{lift} {lift === 1 ? 'plot' : 'plots'}</strong> with the smart plan</> : 'Both plans cover the same number of plots.'}</p>
      </div>
    </section>
  </aside>;
}
