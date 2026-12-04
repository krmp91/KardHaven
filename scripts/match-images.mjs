// Finds images for catalog cards TCGdex has no image for, from two other sources:
//   - English:  pokemon-tcg-data (the data behind pokemontcg.io), then TCGplayer
//   - Japanese: TCGplayer's catalog, via tcgcsv.com
// It only matches; it writes SQL files that set cards.image_url, which you then apply.
//
//   1. Export the cards without an image (run from the project root):
//        npx supabase db query --remote --read-only -o json "select c.id, c.catalog_language l,
//          c.number, c.name, s.tcgdex_id set_id, s.name set_name,
//          (select sp.name_en from public.species sp where sp.dex_id = c.dex_ids[1]) species_en
//          from public.cards c join public.sets s on s.id = c.set_id
//          where c.image_url is null" > missing.json
//   2. node scripts/match-images.mjs missing.json out-dir
//   3. Apply each out-dir/images-N.sql with: npx supabase db query --remote --yes -f <file>
//
// A card is matched on set + card number, and the name must agree too (for Japanese
// cards the English species name is compared, since TCGplayer lists them in English).
// Japanese Trainer/Energy cards have no English name to compare, so those match on
// set + number alone. Every image found is checked to load before it's used.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { imageWorks } from './image-check.mjs';

const [inFile, outDir] = process.argv.slice(2);
if (!inFile || !outDir) {
  console.error('Usage: node scripts/match-images.mjs <missing.json> <out-dir>');
  process.exit(1);
}

const raw = readFileSync(inFile, 'utf8');
const parsed = JSON.parse(raw.slice(raw.search(/[[{]/)));
const missing = Array.isArray(parsed) ? parsed : parsed.rows;

const norm = (s) =>
  (s ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
// "001/184" -> "1", "SV001" -> "SV1", "GG01" -> "GG1"
const normNumber = (s) =>
  (s ?? '')
    .split('/')[0]
    .trim()
    .toUpperCase()
    .replace(/^([A-Z-]*)0+(?=\d)/, '$1');
const namesAgree = (a, b) => {
  const x = norm(a);
  const y = norm(b);
  return x.length > 0 && y.length > 0 && (x.includes(y) || y.includes(x));
};

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'catalog-image-sync' } });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt === 3) throw new Error(`${url}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

const bySet = new Map(); // "en base1" -> cards still without an image
for (const card of missing) {
  const key = `${card.l} ${card.set_id}`;
  if (!bySet.has(key)) bySet.set(key, []);
  bySet.get(key).push(card);
}

const found = new Map(); // card id -> image url
const stats = {};
const count = (source, lang) => {
  stats[`${source} ${lang}`] = (stats[`${source} ${lang}`] ?? 0) + 1;
};

// --- English: pokemon-tcg-data -------------------------------------------------------
const PTCG = 'https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master';
const ptcgSets = await getJson(`${PTCG}/sets/en.json`);
const ptcgByName = new Map(ptcgSets.map((s) => [norm(s.name), s.id]));
const ptcgIds = new Set(ptcgSets.map((s) => s.id));

for (const [key, cards] of bySet) {
  if (!key.startsWith('en ')) continue;
  const { set_id: setId, set_name: setName } = cards[0];
  // TCGdex "sv01" / "swsh4.5" vs pokemontcg "sv1" / "swsh45"
  const idGuess = setId.toLowerCase().replace(/\./g, '').replace(/([a-z])0+(\d)/, '$1$2');
  const ptcgId = ptcgByName.get(norm(setName)) ?? (ptcgIds.has(idGuess) ? idGuess : null);
  if (!ptcgId) continue;
  const ptcgCards = await getJson(`${PTCG}/cards/en/${ptcgId}.json`);
  if (!ptcgCards) continue;
  const byNumber = new Map(ptcgCards.map((c) => [normNumber(c.number), c]));
  for (const card of cards) {
    const hit = byNumber.get(normNumber(card.number));
    // pokemontcg.io lists some images it doesn't actually have (McDonald's 2014-2018),
    // so each one is checked; a card whose image doesn't load moves on to TCGplayer.
    if (hit?.images?.small && namesAgree(hit.name, card.name) && (await imageWorks(hit.images.small))) {
      found.set(card.id, hit.images.small);
      count('pokemontcg', 'en');
    }
  }
}

// --- English leftovers + Japanese: TCGplayer via tcgcsv.com --------------------------
const TCGCSV = 'https://tcgcsv.com/tcgplayer';
const CATEGORY = { en: 3, ja: 85 };
const unmatchedSets = [];

for (const lang of ['en', 'ja']) {
  const groups = (await getJson(`${TCGCSV}/${CATEGORY[lang]}/groups`)).results;
  const byAbbreviation = new Map(groups.map((g) => [norm(g.abbreviation), g]));
  // Group names look like "SWSH04: Vivid Voltage" — compare the part after the prefix.
  const byName = new Map(groups.map((g) => [norm(g.name.replace(/^[^:]+:\s*/, '')), g]));

  for (const [key, allCards] of bySet) {
    if (!key.startsWith(`${lang} `)) continue;
    const cards = allCards.filter((c) => !found.has(c.id));
    if (cards.length === 0) continue;
    const { set_id: setId, set_name: setName } = cards[0];
    const group =
      lang === 'ja'
        ? byAbbreviation.get(norm(setId))
        : (byName.get(norm(setName)) ??
          // TCGdex "McDonald's Collection 2014" is TCGplayer's "McDonald's Promos 2014"
          byName.get(norm(setName.replace(/McDonald's Collection/i, "McDonald's Promos"))) ??
          byAbbreviation.get(norm(setId)));
    if (!group) {
      unmatchedSets.push(`${lang} ${setId} (${cards.length}) ${setName}`);
      continue;
    }
    const products = (await getJson(`${TCGCSV}/${CATEGORY[lang]}/${group.groupId}/products`))?.results ?? [];
    const byNumber = new Map();
    for (const p of products) {
      const number = p.extendedData?.find((e) => e.name === 'Number')?.value;
      if (!number || !/\.jpg$/.test(p.imageUrl ?? '')) continue;
      const k = normNumber(number);
      if (!byNumber.has(k)) byNumber.set(k, []);
      byNumber.get(k).push(p);
    }
    let matched = 0;
    for (const card of cards) {
      const candidates = byNumber.get(normNumber(card.number)) ?? [];
      const expectedName = lang === 'en' ? card.name : card.species_en;
      const named = expectedName
        ? candidates.filter((p) => namesAgree(p.cleanName ?? p.name, expectedName))
        : candidates.slice(0, 1);
      // Take the first candidate whose image actually loads.
      let hit = null;
      for (const p of named) {
        if (await imageWorks(p.imageUrl)) {
          hit = p;
          break;
        }
      }
      if (hit) {
        found.set(card.id, hit.imageUrl);
        count('tcgplayer', lang);
        matched++;
      }
    }
    if (matched === 0) unmatchedSets.push(`${lang} ${setId} (${cards.length}) ${setName} [set found, no cards matched]`);
  }
}

// --- Output ---------------------------------------------------------------------------
mkdirSync(outDir, { recursive: true });
const rows = [...found];
const CHUNK = 1000;
for (let i = 0; i < rows.length; i += CHUNK) {
  const values = rows
    .slice(i, i + CHUNK)
    .map(([id, url]) => `('${id}','${url.replace(/'/g, "''")}')`)
    .join(',\n');
  writeFileSync(
    `${outDir}/images-${i / CHUNK + 1}.sql`,
    `update public.cards c set image_url = v.url\nfrom (values\n${values}\n) as v(id, url)\nwhere c.id = v.id::uuid and c.image_url is null;\n`
  );
}
writeFileSync(`${outDir}/matched.json`, JSON.stringify(rows));

for (const lang of ['en', 'ja']) {
  const total = missing.filter((c) => c.l === lang).length;
  const got = missing.filter((c) => c.l === lang && found.has(c.id)).length;
  console.log(`${lang}: ${got} of ${total} missing images found`);
}
console.log(stats);
console.log(`\nSets with nothing matched (${unmatchedSets.length}):\n  ${unmatchedSets.join('\n  ')}`);
