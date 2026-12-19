import { expect, it } from 'vitest';
import { calendarEvent, exportText, safeCsvCell } from './downloads';

it('exports formula-safe cells and an IST turn as an interoperable UTC event', () => {
  for (const input of ['=SUM(A1)', '+91', '-2', '@value', '\t=x', '\r=x', '  =x']) expect(safeCsvCell(input).startsWith('"\'')).toBe(true);
  expect(safeCsvCell('Old "Path"')).toBe('"Old ""Path"""');
  const contents = calendarEvent({
    plot: { id: 'field', name: 'सरसों, खेत', crop: 'Mustard', minutes: 15, deadline: 1440 },
    date: '2026-12-19', booking: { start: 1425, end: 1440 }, completed: false, updatedAt: null, outages: [],
  }, 'hi', new Date('2026-12-19T10:00:00Z'));
  expect(contents).toContain('DTSTART:20261219T181500Z\r\nDTEND:20261219T183000Z');
  expect(contents?.replace(/\r\n[ \t]/g, '')).toContain('सरसों\\, खेत');
  expect(contents?.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
});

it('redacts incidental contacts and capabilities from schedule export text', () => {
  const capability = 'x'.repeat(43);
  const address = 'fixture@example.invalid';
  const contact = '+' + '0'.repeat(11);
  const text = exportText(`North field ${address} ${contact} /g/${capability}`);
  expect(text).toContain('North field');
  for (const privateValue of [address, contact, capability]) expect(text).not.toContain(privateValue);
});
