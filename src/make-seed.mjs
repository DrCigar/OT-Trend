// Builds seed.json: the timecard history the tool offers to load once into an empty database.
// Rows: [employee, date, clockIn, clockOut, hours, note]. Skips blank days ("--") and open punches.
import fs from 'fs';
const here = new URL('.', import.meta.url);
const read = f => JSON.parse(fs.readFileSync(new URL(f, here)));
const CUT = '2026-10-18';   // last full week of the Oct 22 export; later weeks come from HR drops
const keep = (r, max) => r[1] && r[2] && r[2] <= max && r[3] && r[3] !== '--' && r[4] !== 'Clocked In';
const fmt = r => [r[1].trim(), r[2], r[3], r[4], Math.round(parseFloat(String(r[5]).replace(/,/g, '')) * 100) / 100 || 0, r[9] ? String(r[9]).replace(/\r/g, '').trim() : ''];
const rows = [
  ...read('history-2025-2026.json').slice(1).filter(r => keep(r, CUT)).map(fmt),
  ...read('hr-2026-11-16.json').slice(1).filter(r => keep(r, '9999')).map(fmt),
];
fs.writeFileSync(new URL('../seed.json', here), JSON.stringify({ source: 'Bamboo timecard exports: Mar 2025 – Oct 18 2026, and Nov 16–29 2026', rows }));
const by = {}; for (const r of rows) { const k = r[0]; by[k] ??= [r[1], r[1], 0]; by[k][0] = r[1] < by[k][0] ? r[1] : by[k][0]; by[k][1] = r[1] > by[k][1] ? r[1] : by[k][1]; by[k][2]++; }
console.log(rows.length, 'rows'); console.log(by);
