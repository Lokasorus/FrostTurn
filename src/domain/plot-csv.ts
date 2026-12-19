import { plotInput, type PlotInput } from './validation';

export function parsePlotCsv(contents: string): PlotInput[] {
  const rows: string[][] = [];
  const input = contents.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  for (let index = 0; index <= input.length; index += 1) {
    const character = input[index] ?? '\n';
    if (character === '"') {
      if (quoted && input[index + 1] === '"') { cell += '"'; index += 1; }
      else if (quoted) { quoted = false; closed = true; }
      else if (!closed && !cell.length) quoted = true;
      else throw new Error('Check the CSV quotation marks.');
    } else if (!quoted && (character === ',' || character === '\n')) {
      row.push(cell);
      cell = '';
      closed = false;
      if (character === '\n') { if (row.some((value) => value.trim())) rows.push(row); row = []; }
    } else {
      if (closed) throw new Error('A quoted CSV cell must end at a comma or line break.');
      cell += character;
    }
  }
  if (quoted) throw new Error('A CSV field has an unclosed quote.');
  if (rows.shift()?.map((value) => value.trim().toLowerCase()).join(',') !== 'plot,crop,minutes,deadline') {
    throw new Error('Use the header plot,crop,minutes,deadline. Enter deadlines as HH:MM IST.');
  }
  if (rows.length < 1 || rows.length > 14) throw new Error('Include between 1 and 14 plot rows.');
  const labels = new Set<string>();
  return rows.map(([name, crop, minutes, due, ...rest], index) => {
    const match = /^(?:([01]\d|2[0-3]):([0-5]\d)|(24):00)$/.exec(due?.trim() ?? '');
    const deadline = match ? Number(match[1] ?? match[3]) * 60 + Number(match[2] ?? 0) : NaN;
    const plot = plotInput.safeParse({ name, crop, minutes: Number(minutes), deadline });
    if (!plot.success || rest.length || [name, crop].some((value) => /^\s*[=+@-]|^[\t\r]/.test(value))) throw new Error(`Check the fields on CSV row ${index + 2}.`);
    const label = plot.data.name.toLowerCase();
    if (labels.has(label)) throw new Error(`Duplicate plot on CSV row ${index + 2}.`);
    labels.add(label);
    return plot.data;
  });
}
