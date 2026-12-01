// Renders the dashboard in headless Chromium and writes the three hand-in screenshots, each at
// 1440x900 and sized into the 300–350 KB band the dossier wants (well under the 512 KiB gate cap).
//
//   node tools/shoot.mjs
//
// Reads the snapshot from ../token-radar-01-kit/input/snapshot.json unless SNAPSHOT names another path.
// Playwright is a development dependency: the entrypoint never imports it.
import { chromium } from 'playwright-core';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { buildRadar, parseSnapshot } from '../lib/model.ts';
import { compactRadar } from '../lib/page.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const snapshotPath = process.env.SNAPSHOT ?? join(root, '..', 'token-radar-01-kit', 'input', 'snapshot.json');
const out = join(root, 'out');

const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
const built = buildRadar(snapshot);
built.dataJs = compactRadar(built.radar);

// A local /output: the page and data it will be handed in with.
mkdirSync(join(out, 'dashboard'), { recursive: true });
for (const name of readdirSync(join(root, 'dashboard'))) {
  const from = join(root, 'dashboard', name);
  if (statSync(from).isFile()) copyFileSync(from, join(out, 'dashboard', name));
}
writeFileSync(join(out, 'data.js'), built.dataJs);
const stale = join(out, 'dashboard', 'data.js');
if (existsSync(stale)) rmSync(stale);

// The protocol the detail screenshot opens: Yuzu Money when the snapshot holds it, else the top FARM.
const yuzu = built.rows.find((r) => r.slug === 'yuzu-money');
const farm = built.rows.filter((r) => r.verdict === 'FARM').sort((a, b) => a.rank - b.rank);
const detail = yuzu ?? farm[0] ?? built.rows[0];
process.stdout.write(`shoot: detail row ${detail.name} (rank ${detail.rank}, ${detail.verdict})\n`);

const chrome = process.env.CHROME_PATH ?? join(homedir(), '.cache', 'ms-playwright', 'chromium-1255', 'chrome-linux64', 'chrome');
if (!existsSync(chrome)) throw new Error(`no chromium at ${chrome}: set CHROME_PATH`);
const browser = await chromium.launch({ executablePath: chrome, args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

const url = 'file://' + join(out, 'dashboard', 'index.html');
await page.goto(url, { waitUntil: 'load' });
await page.waitForSelector('#rows tr');
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(250);

const shots = join(root, 'screenshots');
mkdirSync(shots, { recursive: true });

/** JPEG bytes at the quality whose byte count lands nearest 325 KiB (the 300–350 KB band). */
async function shoot(name) {
  let best = null;
  for (const quality of [100, 99, 98, 97, 96, 95, 94, 93, 92, 91, 90, 89, 88, 87, 86, 85, 84, 82, 80, 78, 76, 74, 72, 70, 68, 66, 64, 62, 60, 58, 56, 54, 52, 50, 48, 46, 42, 38]) {
    const buf = await page.screenshot({ type: 'jpeg', quality });
    const target = 320 * 1024;
    if (best === null || Math.abs(buf.length - target) < Math.abs(best.buf.length - target)) best = { buf, quality };
    if (buf.length >= 305 * 1024 && buf.length <= 345 * 1024) { best = { buf, quality }; break; }
  }
  writeFileSync(join(shots, name), best.buf);
  process.stdout.write(`shoot: ${name} ${(best.buf.length / 1024).toFixed(0)} KiB at quality ${best.quality}\n`);
}

await shoot('1-board.jpg');

await page.fill('#f-q', detail.name);
await page.waitForSelector(`tr[data-slug="${detail.slug}"]`);
await page.click(`tr[data-slug="${detail.slug}"]`);
await page.waitForSelector('#view-detail .planlist li');
await page.waitForTimeout(750);
await shoot('2-detail.jpg');

await page.click('#d-back');
await page.waitForSelector('#rows tr');
await page.fill('#f-q', '');
await page.click('#seg-verdict button[data-v="FARM"]');
await page.waitForTimeout(750);
await shoot('3-filtered.jpg');

await browser.close();
process.stdout.write(`shoot: wrote 3 screenshots to ${shots}\n`);
