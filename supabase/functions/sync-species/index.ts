// @ts-nocheck -- Deno runtime, see supabase/functions/sync-card/index.ts for why.
//
// Internal sync tool: imports Pokémon species (dex id -> English/Japanese name) from
// PokeAPI, which TCGdex itself doesn't expose (it only lists valid dex ids, not their
// names). This is what lets "Pikachu" and "ピカチュウ" resolve to the same search.
// Deployed with --no-verify-jwt; protected by a shared secret instead (see sync-set).

import { createClient } from 'npm:@supabase/supabase-js@2';

const CONCURRENCY = 15;

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }

  const { from, to, secret } = body ?? {};
  if (secret !== Deno.env.get('SYNC_SECRET')) {
    return json({ error: 'Unauthorized' }, 401);
  }
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) {
    return json({ error: 'from/to must be integers with from <= to' }, 400);
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const dexIds = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  let ok = 0;
  let failed = 0;

  await mapWithConcurrency(dexIds, CONCURRENCY, async (dexId) => {
    try {
      const res = await fetch(`https://pokeapi.co/api/v2/pokemon-species/${dexId}/`);
      if (!res.ok) {
        failed++;
        return;
      }
      const species = await res.json();
      const nameEn = species.names.find((n) => n.language.name === 'en')?.name;
      const nameJa = species.names.find((n) => n.language.name === 'ja')?.name;

      if (!nameEn) {
        failed++;
        return;
      }

      const { error } = await admin.from('species').upsert(
        {
          dex_id: dexId,
          name_en: nameEn,
          name_ja: nameJa ?? null,
          aliases: [nameEn.toLowerCase()],
        },
        { onConflict: 'dex_id' }
      );

      if (error) {
        failed++;
      } else {
        ok++;
      }
    } catch {
      failed++;
    }
  });

  return json({ ok: true, imported: ok, failed }, 200);
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
