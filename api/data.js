// All routes need the team password in the x-ot-key header.
// GET  /api/data                                         -> { rows, people, imports, saved }
// POST /api/data { action: 'import', span, rows, rec, people } add a Bamboo file: replaces those people's days in its date span
// POST /api/data { action: 'remove', id }                     remove one data set's rows
// POST /api/data { action: 'people', people }                save people and schedules
// POST /api/data { action: 'saveSeed' }                       save the starting history as-is
// Every POST answers with the whole new state, like GET.
import { loadState, updateState, authorized, json, fail } from './_db.js';

const MAX_BODY = 4 * 1024 * 1024;
const bad = msg => Object.assign(new Error(msg), { status: 400, expose: true });
const DATE = /^\d{4}-\d{2}-\d{2}$/, ID = /^[A-Za-z0-9_-]{1,40}$/;

function bodyOf(req) {
  const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
  if (raw.length > MAX_BODY) throw Object.assign(new Error('File is too large'), { status: 413, expose: true });
  const b = JSON.parse(raw || '{}');
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('Send a JSON object');
  return b;
}
const cleanRow = r => {
  if (!Array.isArray(r) || r.length < 6 || typeof r[0] !== 'string' || !DATE.test(r[1])) throw bad('A timecard row is malformed');
  return [r[0].slice(0, 80), r[1], String(r[2] ?? '').slice(0, 20), String(r[3] ?? '').slice(0, 20), Number(r[4]) || 0, String(r[5] ?? '').slice(0, 2000), String(r[6] ?? '').slice(0, 40)];
};
const cleanPeople = p => { if (!p || typeof p !== 'object' || Array.isArray(p)) throw bad('People must be an object'); return p; };

function apply(state, b) {
  state.rows ||= []; state.imports ||= []; state.people ||= {};
  if (b.action === 'saveSeed') return;
  if (b.action === 'people') { state.people = cleanPeople(b.people); return; }
  if (b.action === 'remove') {
    if (!ID.test(String(b.id || ''))) throw bad('Send a data set id');
    state.rows = state.rows.filter(r => r[6] !== b.id);
    state.imports = state.imports.filter(d => d.id !== b.id);
    return;
  }
  if (b.action === 'import') {
    const rec = b.rec || {}, span = b.span || {};
    if (!ID.test(String(rec.id || ''))) throw bad('Send a data set id');
    for (const v of Object.values(span)) if (!Array.isArray(v) || !DATE.test(v[0]) || !DATE.test(v[1])) throw bad('Date span is malformed');
    const rows = (b.rows || []).map(cleanRow).map(r => (r[6] = rec.id, r));
    const inFile = r => span[r[0]] && r[1] >= span[r[0]][0] && r[1] <= span[r[0]][1];
    state.rows = state.rows.filter(r => !inFile(r)).concat(rows);
    state.imports = [{ id: rec.id, file: String(rec.file || '').slice(0, 200), from: rec.from, to: rec.to, people: (rec.people || []).slice(0, 100), rows: rows.length, at: new Date().toISOString() },
      ...state.imports.filter(d => d.id !== rec.id)];
    if (b.people) state.people = cleanPeople(b.people);
    return;
  }
  throw bad('Unknown action');
}

export default async function handler(req, res) {
  try {
    if (!authorized(req)) return json(res, 401, { error: 'Wrong or missing team password' });
    if (req.method === 'GET') { const { state, saved } = await loadState(); return json(res, 200, { ...state, saved }); }
    if (req.method === 'POST') { const b = bodyOf(req); const state = await updateState(s => apply(s, b)); return json(res, 200, { ...state, saved: true }); }
    res.setHeader('allow', 'GET, POST');
    return json(res, 405, { error: 'Use GET or POST' });
  } catch (e) { fail(res, e); }
}
