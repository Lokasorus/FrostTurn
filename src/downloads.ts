import { clockText, type GrowerView, type PlanView } from './domain/model';

export function download(name: string, contents: string, mime: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeCsvCell(value: string | number) {
  const text = String(value);
  const neutral = /^(?:\s*[=+@-]|[\t\r])/.test(text) ? `'${text}` : text;
  return `"${neutral.replaceAll('"', '""')}"`;
}

export function planRows(plan: PlanView) {
  return plan.plots.map((plot) => {
    const slot = plan.optimized.bookings.find((turn) => turn.plotId === plot.id);
    return {
      plot: plot.name, crop: plot.crop, minutes: plot.minutes, deadline: clockText(plot.deadline),
      starts: slot ? clockText(slot.start) : '', ends: slot ? clockText(slot.end) : '',
      status: plan.completed.some((turn) => turn.plotId === plot.id) ? 'Complete' : slot ? 'Scheduled' : 'Missed',
    };
  });
}

export function downloadPlan(plan: PlanView, format: 'csv' | 'json') {
  const rows = planRows(plan);
  if (format === 'csv') download(`frostturn-${plan.date}.csv`, '\uFEFF' + ['Plot,Crop,Minutes,Deadline IST,Start IST,End IST,Status', ...rows.map((row) => Object.values(row).map(safeCsvCell).join(','))].join('\r\n'), 'text/csv;charset=utf-8');
  else download(`frostturn-${plan.date}.json`, JSON.stringify({ date: plan.date, pump: plan.settings, status: plan.status, rows, outages: plan.outages }, null, 2), 'application/json');
}

const utc = (date: string, minute: number) => new Date(Date.parse(`${date}T00:00:00+05:30`) + minute * 60_000).toISOString().replace(/[-:]|\.\d{3}/g, '');
const eventText = (value: string) => value.replaceAll('\\', '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');

function foldLine(line: string) {
  const encoder = new TextEncoder();
  let segment = '';
  let bytes = 0;
  const result: string[] = [];
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      result.push(segment);
      segment = ' ';
      bytes = 1;
    }
    segment += character;
    bytes += size;
  }
  return [...result, segment].join('\r\n');
}

export function calendarEvent(view: GrowerView, language: 'en' | 'hi', now = new Date()) {
  if (!view.booking || !view.date) return null;
  const info = language === 'hi' ? `पंप पर आपकी बारी: ${view.plot.name}` : `Pump turn: ${view.plot.name}`;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FrostTurn//Pump Schedule//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:${eventText(view.plot.id)}-${view.date}@frostturn`, `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    `DTSTART:${utc(view.date, view.booking.start)}`, `DTEND:${utc(view.date, view.booking.end)}`,
    `SUMMARY:${eventText(info)}`, `LOCATION:${eventText([view.pump, view.location].filter(Boolean).join(', '))}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15M', `DESCRIPTION:${eventText(info)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].map(foldLine).join('\r\n');
}
