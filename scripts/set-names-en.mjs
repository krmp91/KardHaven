// Writes SQL that fills sets.name_en for Japanese sets, so the app can show a set name
// people who don't read Japanese can recognise. Names come from TCGplayer's Japanese
// catalog (via tcgcsv.com), matched on the set code (e.g. "S8b"); the pre-2008 sets
// TCGplayer lists under other codes are mapped by hand below.
//
//   node scripts/set-names-en.mjs > set-names.sql
//   npx supabase db query --remote --yes -f set-names.sql

const OLD_SETS = {
  PMCG1: 'Expansion Pack (Base Set)',
  PMCG2: 'Pokémon Jungle',
  PMCG3: 'Mystery of the Fossils',
  PMCG4: 'Rocket Gang',
  PMCG5: "Leaders' Stadium",
  PMCG6: 'Challenge from the Darkness',
  neo1: 'Gold, Silver, to a New World...',
  neo2: 'Crossing the Ruins...',
  neo3: 'Awakening Legends',
  neo4: 'Darkness, and to Light...',
  E1: 'Base Expansion Pack',
  E2: 'The Town on No Map',
  E3: 'Wind from the Sea',
  E4: 'Split Earth',
  E5: 'Mysterious Mountains',
  PCG1: 'Flight of Legends',
  PCG2: 'Clash of the Blue Sky',
  PCG3: 'Rocket Gang Strikes Back',
  PCG4: 'Golden Sky, Silvery Ocean',
  PCG5: 'Mirage Forest',
  PCG6: 'Holon Research Tower',
  PCG7: 'Holon Phantom',
  PCG8: 'Miracle Crystal',
  PCG9: 'Offense and Defense of the Furthest Ends',
  VS1: 'Pokémon Card VS',
  web1: 'Pokémon Card web',
};

const res = await fetch('https://tcgcsv.com/tcgplayer/85/groups', {
  headers: { 'User-Agent': 'catalog-image-sync' },
});
if (!res.ok) throw new Error(`tcgcsv groups: ${res.status}`);
const groups = (await res.json()).results;

const names = new Map(); // lower-cased set code -> English name
for (const g of groups) {
  if (!g.abbreviation) continue;
  // "S8b: VMAX Climax" -> "VMAX Climax"
  names.set(g.abbreviation.toLowerCase(), g.name.replace(/^[^:]+:\s*/, ''));
}
for (const [code, name] of Object.entries(OLD_SETS)) names.set(code.toLowerCase(), name);

const q = (s) => `'${s.replace(/'/g, "''")}'`;
const values = [...names].map(([code, name]) => `(${q(code)},${q(name)})`).join(',\n');
console.log(
  `update public.sets s set name_en = v.name\nfrom (values\n${values}\n) as v(code, name)\nwhere s.catalog_language = 'ja' and lower(s.tcgdex_id) = v.code;`
);
