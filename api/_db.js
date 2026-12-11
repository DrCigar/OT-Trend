// Storage for /api/data. All of the tool's state is one JSON document:
//   { rows: [[employee, date, clockIn, clockOut, hours, note, dataSetId]], people: {name: settings}, imports: [dataSet] }
// Two backends, picked automatically:
//   - Neon Postgres, when DATABASE_URL (or POSTGRES_URL) is set by the Neon integration: table ot_store(k, body, ver)
//   - otherwise a private Vercel Blob store: ot/state.json
// Until the first save, reads return the starting history from _seed.js. Saves only land if nobody else saved in
// between (row version / blob ETag); otherwise they re-read and retry.
import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import { neon } from '@neondatabase/serverless';
import { createHash, timingSafeEqual } from 'crypto';
import { seedState } from './_seed.js';

// Team password. Change it in Vercel: Settings → Environment Variables → OT_PASSWORD, then redeploy.
const TEAM_PASSWORD = 'Payments123$';

const CONFLICT = Symbol('conflict');

/* ---------- Neon ---------- */
const dbUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL;
let sqlClient = null, tableReady = null;
async function sql() {
  if (!sqlClient) sqlClient = neon(dbUrl());
  if (!tableReady) tableReady = sqlClient`CREATE TABLE IF NOT EXISTS ot_store (
      k text PRIMARY KEY, body jsonb NOT NULL, ver integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now())`
    .catch(e => { tableReady = null; throw e; });
  await tableReady;
  return sqlClient;
}
const neonStore = {
  async read(k) { const q = await sql(); const r = await q`SELECT body, ver FROM ot_store WHERE k = ${k}`; return r.length ? { body: r[0].body, tag: r[0].ver } : null; },
  async writeIf(k, body, tag) {
    const q = await sql(), json = JSON.stringify(body);
    const r = tag == null
      ? await q`INSERT INTO ot_store (k, body) VALUES (${k}, ${json}::jsonb) ON CONFLICT DO NOTHING RETURNING k`
      : await q`UPDATE ot_store SET body = ${json}::jsonb, ver = ver + 1, updated_at = now() WHERE k = ${k} AND ver = ${tag} RETURNING k`;
    if (!r.length) throw CONFLICT;
  },
};

/* ---------- Vercel Blob (private) ---------- */
const WRITE = { access: 'private', contentType: 'application/json', addRandomSuffix: false };
const path = k => `ot/${k}.json`;
const blobStore = {
  async read(k) { const r = await get(path(k), { access: 'private', useCache: false });
    return r && r.statusCode === 200 ? { body: JSON.parse(await new Response(r.stream).text()), tag: r.blob.etag } : null; },
  async writeIf(k, body, tag) {
    try { await put(path(k), JSON.stringify(body), tag == null ? { ...WRITE, allowOverwrite: false } : { ...WRITE, allowOverwrite: true, ifMatch: tag }); }
    catch (e) { if (e instanceof BlobPreconditionFailedError || /precondition|already exists/i.test(e?.message || '')) throw CONFLICT; throw e; }
  },
};

const store = () => (dbUrl() ? neonStore : blobStore);

export async function loadState() {
  const r = await store().read('state');
  return r ? { state: r.body, tag: r.tag, saved: true } : { state: seedState(), tag: null, saved: false };
}

// Read, change, write back only if nobody else saved in between; retry a few times if they did.
export async function updateState(change) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { state, tag } = await loadState();
    change(state);
    try { await store().writeIf('state', state, tag); return state; }
    catch (e) { if (e !== CONFLICT) throw e; }
  }
  throw Object.assign(new Error('Someone else was saving at the same moment. Try again.'), { status: 409, expose: true });
}

const digest = s => createHash('sha256').update(String(s)).digest();

// Every request carries the team password in x-ot-key; compare in constant time.
export function authorized(req) {
  const want = process.env.OT_PASSWORD || TEAM_PASSWORD;
  return timingSafeEqual(digest(req.headers['x-ot-key'] || ''), digest(want));
}

export function json(res, status, body) {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.status(status).send(JSON.stringify(body));
}

export function fail(res, e) {
  const status = e && e.status ? e.status : 500;
  const msg = e && e.expose ? e.message
    : status === 500 ? 'Storage is not available. Connect a Neon database (or a Blob store) to this Vercel project, then redeploy.'
    : (e.message || 'Request failed');
  json(res, status, { error: msg });
}
