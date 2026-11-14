// @ts-nocheck -- Deno runtime, see supabase/functions/sync-card/index.ts for why.
//
// Internal sync tool (not for end users): imports one TCGdex set — its metadata and
// every card in it, with full per-card detail (rarity, types, dexId, category) — into
// our own sets/cards tables for the given catalog_language. Deployed with
// --no-verify-jwt since this is driven by a trusted local script, not app users;
// protected instead by a shared secret checked against the SYNC_SECRET env var.
//
// A set's own detail endpoint only returns brief card info (id/name/image), so every
// card still needs its own detail fetch — this is the bulk of the work per set.

import { createClient } from 'npm:@supabase/supabase-js@2';

const TCGDEX_BASE = 'https://api.tcgdex.net/v2';
const CONCURRENCY = 10;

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

  const { tcgdexId, catalogLanguage, secret } = body ?? {};
  if (secret !== Deno.env.get('SYNC_SECRET')) {
    return json({ error: 'Unauthorized' }, 401);
  }
  if (typeof tcgdexId !== 'string' || typeof catalogLanguage !== 'string') {
    return json({ error: 'tcgdexId and catalogLanguage are required' }, 400);
  }

  const setRes = await fetch(`${TCGDEX_BASE}/${catalogLanguage}/sets/${encodeURIComponent(tcgdexId)}`);
  if (!setRes.ok) {
    return json({ error: `Set not found on TCGdex (${setRes.status})` }, 404);
  }
  const set = await setRes.json();

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: setRow, error: setError } = await admin
    .from('sets')
    .upsert(
      {
        tcgdex_id: set.id,
        catalog_language: catalogLanguage,
        name: set.name,
        series: set.serie?.name ?? null,
        release_date: set.releaseDate ?? null,
        card_count: set.cardCount?.official ?? set.cardCount?.total ?? null,
        logo_url: set.logo ?? null,
        symbol_url: set.symbol ?? null,
      },
      { onConflict: 'catalog_language,tcgdex_id' }
    )
    .select('id')
    .single();

  if (setError) {
    return json({ error: `Set upsert failed: ${setError.message}` }, 500);
  }

  const briefCards: Array<{ id: string }> = set.cards ?? [];
  let ok = 0;
  let failed = 0;

  await mapWithConcurrency(briefCards, CONCURRENCY, async (brief) => {
    try {
      const cardRes = await fetch(`${TCGDEX_BASE}/${catalogLanguage}/cards/${encodeURIComponent(brief.id)}`);
      if (!cardRes.ok) {
        failed++;
        return;
      }
      const card = await cardRes.json();

      const { error: cardError } = await admin.from('cards').upsert(
        {
          tcgdex_id: card.id,
          catalog_language: catalogLanguage,
          set_id: setRow.id,
          category: card.category ?? null,
          name: card.name,
          number: card.localId ?? null,
          rarity: card.rarity ?? null,
          // Left out when TCGdex has no image, so a re-sync doesn't wipe an image
          // filled in from another source (scripts/match-images.mjs).
          ...(card.image ? { image_url: card.image } : {}),
          types: card.types ?? null,
          dex_ids: card.dexId ?? null,
        },
        { onConflict: 'catalog_language,tcgdex_id' }
      );

      if (cardError) {
        failed++;
      } else {
        ok++;
      }
    } catch {
      failed++;
    }
  });

  return json({ ok: true, set: set.id, cards: { imported: ok, failed } }, 200);
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
