// File-level self-check of the seven make.fun gates against entry/out (no network, no CLI submit paths).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from '/home/hatch/workspace/makefun/entry/vendor/makefun-board.ts';

const OUT = '/home/hatch/workspace/makefun/entry/out';
const SNAP = JSON.parse(readFileSync('/home/hatch/workspace/makefun/token-radar-01-kit/input/snapshot.json', 'utf8'));
const results = [];
const check = (gate, ok, detail) => results.push({ gate, ok, detail });

// ---- board_file + sorted_by_value + coverage + farm_steps ----
const board = JSON.parse(readFileSync(join(OUT, 'board.json'), 'utf8'));
const rows = board.rows;
let boardOk = Array.isArray(rows) && rows.length >= 100 && rows.length <= 4000;
for (const r of rows) {
  if (typeof r.slug !== 'string' || r.slug.length > 200) boardOk = false;
  if (typeof r.name !== 'string' || r.name.length > 300) boardOk = false;
  if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) boardOk = false;
}
check('board_file', boardOk, `${rows.length} rows, slugs/names/implied within caps`);

let sortedOk = rows.every((r, i) => r.rank === i + 1);
for (let i = 1; i < rows.length; i++) if (rows[i].implied_value_usd > rows[i - 1].implied_value_usd) sortedOk = false;
check('sorted_by_value', sortedOk, 'ranks exactly 1..N in file order, implied non-increasing');

const slugs = new Set(rows.map((r) => r.slug));
const missing = SNAP.watchlist.filter((s) => !slugs.has(s));
check('coverage', missing.length === 0, missing.length === 0 ? `all ${SNAP.watchlist.length} watchlist slugs on the board` : `missing: ${missing.join(', ')}`);

let farmOk = true; let farmDetail = '';
for (const r of rows) {
  if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) { farmOk = false; farmDetail = `${r.slug}: ${r.farm_steps?.length} steps`; break; }
  for (const s of r.farm_steps) {
    const t = String(s).trim();
    if (t.length < 20 || t.length > 600) { farmOk = false; farmDetail = `${r.slug}: step of ${t.length} chars`; break; }
  }
  if (!farmOk) break;
}
check('farm_steps', farmOk, farmOk ? 'every row 3-12 steps, each trimmed 20-600 chars' : farmDetail);

// ---- dashboard_files ----
const dashDir = join(OUT, 'dashboard');
const dashFiles = readdirSync(dashDir);
let dashBytes = 0; let remote = [];
for (const f of dashFiles) {
  const text = readFileSync(join(dashDir, f), 'utf8');
  dashBytes += Buffer.byteLength(text, 'utf8');
  if (f.endsWith('.html') && /(src|href)\s*=\s*["']https?:/i.test(text)) remote.push(`${f}: remote attribute`);
  if (f.endsWith('.css') && (/@import|url\(\s*["']?https?:/i.test(text))) remote.push(`${f}: remote css`);
  if (f.endsWith('.js') && /(from\s+["']https?:|import\s*\(\s*["']https?:|require\(\s*["']https?:)/i.test(text)) remote.push(`${f}: remote import`);
}
const dashOk = ['index.html', 'app.css', 'app.js'].every((f) => dashFiles.includes(f)) && dashFiles.length <= 400 && dashBytes <= 4_194_304 && remote.length === 0;
check('dashboard_files', dashOk, `${dashFiles.length} files (${dashFiles.join(', ')}), ${dashBytes} bytes total, remote refs: ${remote.length ? remote.join('; ') : 'none'}`);

// ---- screenshots ----
const shotDir = join(OUT, 'screenshots');
const shots = readdirSync(shotDir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
let shotOk = shots.length >= 3 && shots.length <= 4; const shotDetails = [];
for (const f of shots) {
  const buf = readFileSync(join(shotDir, f));
  const isPng = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  let w = 0, h = 0, whole = false;
  if (isPng) {
    w = buf.readUInt32BE(16); h = buf.readUInt32BE(20);
    whole = buf.includes(Buffer.from([0x49, 0x45, 0x4e, 0x44])); // IEND
  }
  const ok = isPng && whole && buf.length <= 524_288 && Math.max(w, h) <= 1440 && Math.min(w, h) >= 800;
  if (!ok) shotOk = false;
  shotDetails.push(`${f}: ${buf.length}B ${w}x${h}${whole ? '' : ' NO-IEND'}`);
}
check('screenshots', shotOk, shotDetails.join(' | '));

// ---- dossier_matches ----
const dossierText = readFileSync(join(OUT, 'dossier.json'), 'utf8');
let rebuilt = null; let dossierErr = '';
try {
  rebuilt = buildDossier(OUT, { text_max_bytes: 65536, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } });
} catch (e) { dossierErr = String(e && e.message || e); }
const dossierBytes = Buffer.byteLength(dossierText, 'utf8');
const rebuiltText = rebuilt === null ? null : Buffer.from(rebuilt).toString('utf8');
const match = rebuiltText !== null && rebuiltText === dossierText;
check('dossier_matches', match && dossierBytes <= 1_572_864, rebuilt === null ? `buildDossier refused: ${dossierErr}` : `byte-identical rebuild: ${match}; dossier ${dossierBytes} bytes (cap 1572864); dashboard text in dossier capped at 65536, actual ${dashBytes}`);

let allOk = true;
for (const r of results) { console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.gate}  -- ${r.detail}`); if (!r.ok) allOk = false; }
console.log(allOk ? 'ALL SEVEN GATES PASS (file-level)' : 'SOME GATES FAILED');
process.exit(allOk ? 0 : 1);
