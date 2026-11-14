// Fills the catalog by calling the sync-species and sync-set Edge Functions.
// Safe to re-run: both functions upsert.
//
//   node --env-file=.env scripts/sync-catalog.mjs            (species + all en/ja sets)
//   node --env-file=.env scripts/sync-catalog.mjs en base1   (one set)
//
// Needs EXPO_PUBLIC_SUPABASE_URL in .env, plus either SYNC_SECRET (one shared key) or
// SYNC_SET_SECRET and SYNC_SPECIES_SECRET (one key per function).

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const secrets = {
  'sync-set': process.env.SYNC_SET_SECRET ?? process.env.SYNC_SECRET,
  'sync-species': process.env.SYNC_SPECIES_SECRET ?? process.env.SYNC_SECRET,
};
if (!url || !secrets['sync-set'] || !secrets['sync-species']) {
  console.error('Missing EXPO_PUBLIC_SUPABASE_URL or the sync secrets in .env');
  process.exit(1);
}

const LANGUAGES = ['en', 'ja'];
const MAX_DEX_ID = 1025;
const SPECIES_CHUNK = 100;

async function call(fn, body) {
  const res = await fetch(`${url}/functions/v1/${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, secret: secrets[fn] }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

const failures = [];

async function syncSet(lang, id) {
  try {
    const r = await call('sync-set', { tcgdexId: id, catalogLanguage: lang });
    console.log(`${lang} ${id}: ${r.cards.imported} imported, ${r.cards.failed} failed`);
    if (r.cards.failed > 0) failures.push(`${lang} ${id} (${r.cards.failed} cards)`);
  } catch (e) {
    console.log(`${lang} ${id}: ERROR ${e.message}`);
    failures.push(`${lang} ${id}`);
  }
}

const [onlyLang, onlySet] = process.argv.slice(2);

if (onlyLang && onlySet) {
  await syncSet(onlyLang, onlySet);
} else {
  for (let from = 1; from <= MAX_DEX_ID; from += SPECIES_CHUNK) {
    const to = Math.min(from + SPECIES_CHUNK - 1, MAX_DEX_ID);
    try {
      const r = await call('sync-species', { from, to });
      console.log(`species ${from}-${to}: ${r.imported} imported, ${r.failed} failed`);
      if (r.failed > 0) failures.push(`species ${from}-${to} (${r.failed})`);
    } catch (e) {
      console.log(`species ${from}-${to}: ERROR ${e.message}`);
      failures.push(`species ${from}-${to}`);
    }
  }

  for (const lang of LANGUAGES) {
    const sets = await (await fetch(`https://api.tcgdex.net/v2/${lang}/sets`)).json();
    console.log(`--- ${lang}: ${sets.length} sets`);
    for (const set of sets) await syncSet(lang, set.id);
  }
}

if (failures.length) {
  console.log(`\nFailed (re-run to retry):\n  ${failures.join('\n  ')}`);
  process.exitCode = 1;
} else {
  console.log('\nDone, no failures.');
}
