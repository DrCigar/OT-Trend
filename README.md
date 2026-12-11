# OT Trend Analysis

POS360 Supply Chain Ops · Deployments Team. Overtime trend tool for install techs: add each Bamboo "Timesheet Entries" export and the dashboard updates with California OT rules (including 4×10 alternative workweeks), OT by week / pay period / month, a by-person table, flags, and the list of data sets feeding it.

## Using it
- Open the Vercel URL and enter the team password.
- **Add Bamboo file**: pick or drop the export, check the preview, Save. Re-adding a file replaces those people's days.
- **Data sets**: see every file in the history; Remove takes out that file's rows.
- **People and schedules**: include/exclude people, set 5×8 or 4×10 (and the first week of 10-hr days), add techs.

## Setup (one time, in Vercel)
1. Import this GitHub repo as a new project. No build settings needed.
2. Storage → create **Neon** (or Blob, Private) → connect it to the project.
3. Redeploy. The team password is in `api/_db.js`; set `OT_PASSWORD` in Environment Variables to change it without code.

## Files
- `src/template.html`: the page source. Run `node build.mjs` after editing; it writes `public/index.html` (Vercel page), `api/_seed.js` (starting history) and `artifact.html` (claude.ai copy).
- `api/data.js`, `api/_db.js`: the API (Neon table `ot_store`, or Blob `ot/state.json`).
