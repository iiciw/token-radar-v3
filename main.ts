// The token radar's build (Node 22, standard library only).
//
// Reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>), fits the value and odds
// models in lib/model.ts on the snapshot's own comps and peers, scores the 198 rankable pre-token
// protocols, writes the ranked board to /output/board.json and the page's compact data to
// /output/data.js, copies dashboard/ and screenshots/ to /output, and writes /output/dossier.json with
// the vendored make.fun library. Two runs write the same bytes: no clock, no randomness but the seed.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, parseSnapshot } from './lib/model.ts';
import type { BoardRow, Radar } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const built = buildRadar(snapshot);
const issue = boardIssue(built.rows, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

/** The board.json row: the gate's five fields first, then everything a reader needs. */
function boardRow(r: BoardRow): Record<string, unknown> {
  return {
    rank: r.rank,
    slug: r.slug,
    name: r.name,
    implied_value_usd: r.implied_value_usd,
    farm_steps: r.farm_steps,
    category: r.category,
    chains: r.chains,
    tvl_usd: r.tvl_usd,
    change_7d: r.change_7d,
    listed_at: r.listed_at,
    age_years: r.age_years,
    launch_value_usd: r.launch_value_usd,
    multiple: r.multiple,
    odds: r.odds,
    verdict: r.verdict,
    economics: r.economics,
    rank_low: r.rank_low,
    rank_high: r.rank_high,
    watchlist: r.watchlist,
  };
}

mkdirSync(out, { recursive: true });
const boardText = `${JSON.stringify({ as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd, checksum: built.radar.checksum, model: built.model, lanes: built.lanes, rows: built.rows.map(boardRow) }, null, 1)}\n`;
writeFileSync(join(out, 'board.json'), boardText);

/**
 * The page's data as one script. Rows are positional arrays to keep the dossier's source text small:
 * [rank, slug, name, category, first chain, TVL, growth %, age years, launch value, odds, implied
 * value, verdict, rank low, rank high, on watchlist]. The farm plan is rebuilt in the page from the
 * same record, so board.json and the drawer agree without shipping the text twice.
 */
function compact(r: Radar): string {
  const rows = r.rows.map((x) => [
    x.rank,
    x.slug,
    x.name,
    x.category,
    x.chains[0] ?? '',
    x.tvl_usd,
    x.change_7d === null ? null : Math.round(x.change_7d * 100) / 100,
    x.age_years,
    x.launch_value_usd,
    x.odds,
    x.implied_value_usd,
    x.verdict,
    x.rank_low,
    x.rank_high,
    x.watchlist ? 1 : 0,
  ]);
  const data = {
    as_of: r.as_of,
    floor_usd: r.floor_usd,
    checksum: r.checksum,
    lanes: r.lanes,
    model: r.model,
    total_implied_usd: r.total_implied_usd,
    live: r.live.map((p) => [p.slug, p.name, p.tvl_usd, p.mcap_usd]),
    rows,
  };
  return `window.RADAR=${JSON.stringify(data)};\n`;
}
writeFileSync(join(out, 'data.js'), compact(built.radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dash = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

const verdicts = { FARM: 0, MARGINAL: 0, SKIP: 0 };
for (const r of built.rows) verdicts[r.verdict]++;
const dollars = (n: number): string => `$${(n / 1e9).toFixed(2)}B`;
process.stdout.write(
  `token radar ${built.model.version}: ${snapshot.protocols.length} protocols in ${built.lanes.rankable} rankable + ${built.lanes.live_token} live-token + ${built.lanes.set_aside} set aside\n` +
    `  board ${built.rows.length} rows, ${dollars(built.radar.total_implied_usd)} implied in all, ${verdicts.FARM} FARM / ${verdicts.MARGINAL} MARGINAL / ${verdicts.SKIP} SKIP at a $5,000 ticket\n` +
    `  value model: ${built.comps.length} comps, LOO x${built.valueValidation.loo.toFixed(2)} (flat x${built.valueValidation.flatLoo.toFixed(2)}), walk-forward x${built.valueValidation.walkForward.toFixed(2)}\n` +
    `  odds model: ${built.oddsValidation.looN} peers, Brier ${built.oddsValidation.brierLoo.toFixed(3)} (base ${built.oddsValidation.brierBase.toFixed(3)}), walk-forward ${built.oddsValidation.brierWalkForward.toFixed(3)}\n` +
    `  checksum ${built.radar.checksum}\n` +
    `  wrote ${join(out, 'board.json')} (${boardText.length} bytes), data.js, dashboard (${dash.length} files), screenshots (${shots.length}), dossier.json\n`,
);
