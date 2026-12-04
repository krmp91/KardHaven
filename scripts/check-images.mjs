// Finds catalog image links that don't load (the source lists an image that doesn't
// exist, or it was removed later) and writes SQL that clears them, so the app shows
// its placeholder and scripts/match-images.mjs can look for a replacement.
//
//   1. Export the cards with an image (run from the project root):
//        npx supabase db query --remote --read-only -o json
//          "select id, image_url from public.cards where image_url is not null" > images.json
//   2. node scripts/check-images.mjs images.json out-dir
//   3. Apply out-dir/clear-broken.sql with: npx supabase db query --remote --yes -f <file>
//
// TCGdex links are stored without a file name, so their small webp is checked, which
// is the one the app's lists load. A link is only counted as broken on a 403/404/410:
// timeouts and server errors are retried and otherwise left alone.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { imageWorks } from './image-check.mjs';

const [inFile, outDir] = process.argv.slice(2);
if (!inFile || !outDir) {
  console.error('Usage: node scripts/check-images.mjs <images.json> <out-dir>');
  process.exit(1);
}

const raw = readFileSync(inFile, 'utf8');
const parsed = JSON.parse(raw.slice(raw.search(/[[{]/)));
const cards = Array.isArray(parsed) ? parsed : parsed.rows;

const checkUrl = (url) => (/\.(png|jpg)$/.test(url) ? url : `${url}/low.webp`);

const broken = [];
const unsure = [];
let done = 0;
const queue = [...cards];
async function worker() {
  for (let card = queue.shift(); card; card = queue.shift()) {
    const result = await imageWorks(checkUrl(card.image_url));
    if (result === false) broken.push(card);
    if (result === null) unsure.push(card);
    if (++done % 2000 === 0) console.log(`${done} of ${cards.length} checked, ${broken.length} broken`);
  }
}
await Promise.all(Array.from({ length: 24 }, worker));

const host = (url) => new URL(url).host;
const byHost = {};
for (const c of broken) byHost[host(c.image_url)] = (byHost[host(c.image_url)] ?? 0) + 1;

mkdirSync(outDir, { recursive: true });
const ids = broken.map((c) => `'${c.id}'`).join(',\n');
writeFileSync(
  `${outDir}/clear-broken.sql`,
  broken.length === 0
    ? '-- nothing broken\n'
    : `update public.cards set image_url = null\nwhere id in (\n${ids}\n);\n`
);
writeFileSync(`${outDir}/broken.json`, JSON.stringify(broken, null, 1));
console.log(`checked ${cards.length}: ${broken.length} broken, ${unsure.length} could not be checked`);
console.log(byHost);
