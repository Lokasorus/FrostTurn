import { expect, it } from 'vitest';
import { parsePlotCsv } from './plot-csv';

it('parses quoted UTF-8 CSV and rejects formulas, bad times and duplicate plots', () => {
  const header = 'plot,crop,minutes,deadline\r\n';
  expect(parsePlotCsv(`\uFEFF${header}"North, Lot",सरसों,30,17:15`)).toEqual([{ name: 'North, Lot', crop: 'सरसों', minutes: 30, deadline: 1035 }]);
  for (const contents of ['"open,Peas,15,17:15', '=cmd,Peas,30,17:15', 'Canal,Peas,30,30:00', 'Canal,Peas,30,17:17', 'Canal,Peas,30,17:15\ncanal,Peas,30,18:00']) {
    expect(() => parsePlotCsv(header + contents)).toThrow();
  }
});
