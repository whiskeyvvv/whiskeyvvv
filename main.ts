// Token launch radar: the entry program for the make.fun token-radar-01 bounty.
//
// What it does, in order:
//   1. loads the sealed protocol snapshot (JSON) from the path the grader mounts,
//   2. hands it to the radar-2 model in lib/model.ts, which ranks every pre-token
//      protocol by implied value and attaches a farm plan to each row,
//   3. refuses to ship a board that breaks the gate's own rules,
//   4. writes board.json and the dashboard's data file into the output directory,
//      mirrors dashboard/ and screenshots/ next to them, and
//   5. seals the run with dossier.json, built by the vendored make.fun library.
//
// Node 22, standard library only. Local runs can redirect the output directory
// with MAKEFUN_OUTPUT_DIR and point --input at a snapshot file or its folder.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

// Where this file lives; the dashboard and screenshots travel with the repo.
const repoDir = fileURLToPath(new URL('.', import.meta.url));

// Gate limits for the dossier: source text is capped so the judge can read the
// whole dashboard, and screenshots are capped in count and size.
const DOSSIER_TEXT_CAP = 65_536;
const DOSSIER_SHOT_CAPS = { max: 4, max_bytes: 524_288 };
const SHOT_NAME_OK = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

// Pull `--flag value` or `--flag=value` out of argv, else use the fallback.
function readArg(flag: string, fallback: string): string {
  const args = process.argv.slice(2);
  const direct = args.indexOf(`--${flag}`);
  if (direct !== -1 && args[direct + 1] !== undefined) return args[direct + 1]!;
  const glued = args.find((a) => a.startsWith(`--${flag}=`));
  return glued === undefined ? fallback : glued.slice(flag.length + 3);
}

// Stop the run with a message on stderr and a nonzero exit code.
function die(message: string, code: number): never {
  process.stderr.write(`radar: ${message}\n`);
  process.exit(code);
}

// Mirror the regular files of one directory into another, skipping dotfiles.
// Returns the names copied, in directory order.
function mirrorDir(fromDir: string, toDir: string): string[] {
  if (!existsSync(fromDir)) return [];
  mkdirSync(toDir, { recursive: true });
  const names: string[] = [];
  for (const name of readdirSync(fromDir)) {
    if (name.startsWith('.')) continue;
    const source = join(fromDir, name);
    if (!statSync(source).isFile()) continue;
    copyFileSync(source, join(toDir, name));
    names.push(name);
  }
  return names;
}

function main(): void {
  // Resolve the snapshot: --input may name the file itself or its directory.
  const inputGiven = readArg('input', '/input');
  const snapshotPath = inputGiven.endsWith('.json') ? inputGiven : join(inputGiven, 'snapshot.json');
  if (!existsSync(snapshotPath)) {
    die(`no snapshot found at ${snapshotPath}; pass --input <file|dir> or mount the sealed input`, 2);
  }
  const outDir = readArg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

  // Score the snapshot. The model returns the ranked board plus the richer
  // radar rows the dashboard renders.
  const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
  const { board, radar } = buildRadar(snapshot);

  // Never ship a board the gate would refuse; fail here, with the reason.
  const problem = boardIssue(board, snapshot);
  if (problem !== null) die(`the model produced a board the gate refuses: ${problem}`, 1);

  // Board first, then the dashboard's data file, both from the same rows.
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'board.json'), JSON.stringify({ rows: board }) + '\n');
  writeFileSync(join(outDir, 'data.js'), dataScript(radar));

  // The page and its screenshots are static cargo; copy them beside the data.
  mirrorDir(join(repoDir, 'dashboard'), join(outDir, 'dashboard'));
  const shots = mirrorDir(join(repoDir, 'screenshots'), join(outDir, 'screenshots'));
  if (shots.length < 3) {
    die(`screenshots/ holds ${shots.length} file(s); the entry needs 3: board, detail, filtered`, 1);
  }
  for (const name of shots) {
    if (!SHOT_NAME_OK.test(name)) die(`screenshots/${name}: names are letters, digits and . _ -, up to 128 chars`, 1);
  }

  // The dossier goes last: the grader rebuilds it from this very output
  // directory and compares bytes, so nothing may change after this write.
  const dossier = buildDossier(outDir, {
    text_max_bytes: DOSSIER_TEXT_CAP,
    screenshots: DOSSIER_SHOT_CAPS,
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  });
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  process.stdout.write(
    `radar: scored ${snapshot.protocols.length} protocols (${snapshot.watchlist.length} watchlisted) into ${board.length} rows; ` +
      `${radar.early_size} early-stage, ${radar.live_size} already tokenized and set aside\n` +
      `radar: output in ${outDir}: board.json, data.js, dashboard/, screenshots/ (${shots.length} images), dossier.json\n`,
  );
}

main();
