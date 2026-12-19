import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { clockText, dateText, type PlanView } from './domain/model';
import { QrImage } from './ShareTools';

export function RunSheet({ plan, shed, links, done }: { plan: PlanView; shed: string; links: Record<string, string>; done: () => void }) {
  useEffect(() => {
    window.addEventListener('afterprint', done, { once: true });
    const print = window.setTimeout(() => window.print(), 50);
    return () => { window.clearTimeout(print); window.removeEventListener('afterprint', done); };
  }, []);
  const assigned = plan.optimized.bookings.map((slot) => ({ ...slot, plot: plan.plots.find(({ id }) => id === slot.plotId)! }));
  const waiting = plan.plots.filter((plot) => plan.optimized.waiting.includes(plot.id));
  return createPortal(<article className="run-sheet">
    <header><h1>{shed}</h1><p>{plan.settings?.pump} · {plan.date && dateText(plan.date)}</p>
      {plan.settings && <p>{plan.settings.location} · {clockText(plan.settings.start)}–{clockText(plan.settings.end)} IST</p>}</header>
    {plan.outages.length > 0 && <p className="run-sheet-outage"><strong>Outages</strong> {plan.outages.map(({ start, end, resolved }) => `${clockText(start)}–${clockText(end)}${resolved ? ' (restored)' : ''}`).join(' · ')} IST</p>}
    <h2>Scheduled turns</h2>
    <table><thead><tr><th>Time IST</th><th>Plot</th><th>Crop</th><th>Status</th><th>Grower QR</th></tr></thead><tbody>{assigned.map(({ plot, start, end }) =>
      <tr key={plot.id}><td>{clockText(start)}–{clockText(end)}</td><td>{plot.name}</td><td>{plot.crop}</td><td>{plan.completed.some(({ plotId }) => plotId === plot.id) ? 'Complete' : 'Scheduled'}</td>
        <td>{links[plot.id] && <QrImage url={links[plot.id]} label={`Grower QR for ${plot.name}`} />}</td></tr>)}</tbody></table>
    {waiting.length > 0 && <><h2>Missed turns</h2><ul>{waiting.map((plot) => <li key={plot.id}><span>{plot.name} · by {clockText(plot.deadline)} IST</span>{links[plot.id] && <QrImage url={links[plot.id]} label={`Grower QR for ${plot.name}`} />}</li>)}</ul></>}
    <footer>Notes _____________________________________________ <br />Operator signature _________________________________</footer>
  </article>, document.body);
}
