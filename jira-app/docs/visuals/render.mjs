// Renders every visual to PNG: node render.mjs <outDir>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? resolve(here, '..'));
const only = process.argv[3];
const sizes = { cover: [1500, 1000] };
const browser = await chromium.launch();
const frames = JSON.parse(readFileSync(resolve(here, 'frames.json'), 'utf8'));
const q = '?f=' + encodeURIComponent(JSON.stringify(frames));
const jobs = [['cover.html', 'cover'], ['architecture.html', 'architecture'],
  ['frame.html' + q + '#open', 'video-frames/video-00-open'], ['frame.html' + q + '#close', 'video-frames/video-99-close'],
  ...frames.map((f) => ['frame.html' + q + '#card:' + f.id, `video-frames/video-${f.id}-card`]),
  ...frames.map((f) => ['frame.html' + q + '#lt:' + f.id, `video-frames/lower-${f.id}`])];
for (const [f, name] of jobs) {
  if (only && !name.startsWith(only)) continue;
  const [w, h] = sizes[name] ?? [1920, 1080];
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: Number(process.env.DSF ?? 1) });
  await page.goto('file://' + resolve(here, f.split(/[?#]/)[0]) + f.slice(f.split(/[?#]/)[0].length));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: resolve(out, name + '.png'), omitBackground: name.includes('lower-') });
  await page.close();
  console.log('rendered', name);
}
await browser.close();
