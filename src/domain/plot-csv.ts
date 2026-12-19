import { plotInput, type PlotInput } from './validation';
import { directoryInput, type DirectoryInput } from './workspace';

function csvRows(contents: string): string[][] {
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
  return rows;
}

const unsafe = (value: string) => /^\s*[=+@-]|^[\t\r]/.test(value);

export function parsePlotCsv(contents: string): PlotInput[] {
  const rows = csvRows(contents);
  if (rows.shift()?.map((value) => value.trim().toLowerCase()).join(',') !== 'plot,crop,minutes,deadline') {
    throw new Error('Use the header plot,crop,minutes,deadline. Enter deadlines as HH:MM IST.');
  }
  if (rows.length < 1 || rows.length > 14) throw new Error('Include between 1 and 14 plot rows.');
  const labels = new Set<string>();
  return rows.map(([name, crop, minutes, due, ...rest], index) => {
    const match = /^(?:([01]\d|2[0-3]):([0-5]\d)|(24):00)$/.exec(due?.trim() ?? '');
    const deadline = match ? Number(match[1] ?? match[3]) * 60 + Number(match[2] ?? 0) : NaN;
    const plot = plotInput.safeParse({ name, crop, minutes: Number(minutes), deadline });
    if (!plot.success || rest.length || [name, crop].some(unsafe)) throw new Error(`Check the fields on CSV row ${index + 2}.`);
    const label = plot.data.name.normalize('NFKC').toLowerCase();
    if (labels.has(label)) throw new Error(`Duplicate plot on CSV row ${index + 2}.`);
    labels.add(label);
    return plot.data;
  });
}

export function parseDirectoryCsv(contents: string): DirectoryInput[] {
  const rows = csvRows(contents);
  if (rows.shift()?.map((value) => value.trim().toLowerCase()).join(',') !== 'plot,grower,crop,phone,language,minutes,notes') {
    throw new Error('Use this header: plot,grower,crop,phone,language,minutes,notes');
  }
  if (!rows.length || rows.length > 14) throw new Error('Import between 1 and 14 plots at a time.');
  const labels = new Set<string>();
  return rows.map(([name, grower, crop, phone, language, minutes, notes, ...rest], index) => {
    const plot = directoryInput.safeParse({ name, grower, crop, phone, language: language?.trim().toLowerCase(), minutes: Number(minutes), notes });
    if (!plot.success || rest.length || [name, grower, crop, notes].some(unsafe)) throw new Error(`Check the fields on CSV row ${index + 2}.`);
    const label = plot.data.name.normalize('NFKC').toLowerCase();
    if (labels.has(label)) throw new Error(`Duplicate plot on CSV row ${index + 2}.`);
    labels.add(label);
    return plot.data;
  });
}
