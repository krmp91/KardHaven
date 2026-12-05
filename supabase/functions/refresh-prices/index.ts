// @ts-nocheck -- Deno runtime, see supabase/functions/sync-card/index.ts for why.
//
// Fetches Cardmarket (EUR) and TCGplayer (USD) prices from TCGdex and stores them in
// card_prices, plus one row per day and price in price_history.
//
// Two ways to call it:
//   - From the app, as a logged-in user: { cardIds: [...] } refreshes up to 100 cards
//     whose price is older than STALE_HOURS. The app sends the cards in the user's
//     collection and wishlist. The prices always come from TCGdex, never from the
//     caller, so a user can trigger a refresh but can't set a price.
//   - From a trusted script: { secret } refreshes every card in anyone's collection
//     or wishlist (secret = SYNC_SECRET).
//
// Deployed with --no-verify-jwt (the app uses the new publishable keys, which aren't
// JWTs); the user's access token is checked here instead.

import { createClient } from 'npm:@supabase/supabase-js@2';

const TCGDEX_BASE = 'https://api.tcgdex.net/v2';
const STALE_HOURS = 20;
const MAX_CARDS_PER_USER_CALL = 100;
const CONCURRENCY = 8;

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

// TCGdex reports a missing price as null or 0; both mean "no price".
const price = (v) => (typeof v === 'number' && v > 0 ? Math.round(v * 100) / 100 : null);

// TCGplayer's market price for a kind of printing: the first of these variants it has.
const TCGP_NORMAL = ['normal', 'unlimited', '1st-edition'];
const TCGP_HOLO = ['holofoil', 'unlimited-holofoil', '1st-edition-holofoil'];
const TCGP_REVERSE = ['reverse-holofoil'];
function tcgpMarket(tcgp, variants) {
  for (const v of variants) {
    const p = price(tcgp?.[v]?.marketPrice);
    if (p !== null) return p;
  }
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const isScript = typeof body?.secret === 'string' && body.secret === Deno.env.get('SYNC_SECRET');

  let cardIds;
  if (isScript) {
    const [{ data: owned }, { data: wished }] = await Promise.all([
      admin.from('collection_items').select('card_id'),
      admin.from('wishlists').select('card_id'),
    ]);
    cardIds = [...new Set([...(owned ?? []), ...(wished ?? [])].map((r) => r.card_id))];
  } else {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: userData, error: userError } = token
      ? await admin.auth.getUser(token)
      : { data: null, error: new Error('no token') };
    if (userError || !userData?.user) return json({ error: 'Unauthorized' }, 401);
    if (!Array.isArray(body?.cardIds)) return json({ error: 'cardIds is required' }, 400);
    cardIds = [...new Set(body.cardIds.filter((id) => typeof id === 'string' && UUID.test(id)))].slice(
      0,
      MAX_CARDS_PER_USER_CALL
    );
  }
  if (cardIds.length === 0) return json({ refreshed: 0, withPrice: 0 }, 200);

  // Skip cards that were refreshed recently.
  const staleBefore = new Date(Date.now() - STALE_HOURS * 3600 * 1000).toISOString();
  const fresh = new Set();
  for (let i = 0; i < cardIds.length; i += 200) {
    const { data } = await admin
      .from('card_prices')
      .select('card_id')
      .in('card_id', cardIds.slice(i, i + 200))
      .gt('fetched_at', staleBefore);
    for (const r of data ?? []) fresh.add(r.card_id);
  }
  const todo = cardIds.filter((id) => !fresh.has(id));

  const cards = [];
  for (let i = 0; i < todo.length; i += 200) {
    const { data, error } = await admin
      .from('cards')
      .select('id, tcgdex_id, catalog_language')
      .in('id', todo.slice(i, i + 200));
    if (error) return json({ error: error.message }, 500);
    cards.push(...(data ?? []));
  }

  const now = new Date().toISOString();
  const rows = await mapWithConcurrency(cards, CONCURRENCY, async (card) => {
    let cm = null;
    let tcgp = null;
    try {
      const res = await fetch(
        `${TCGDEX_BASE}/${card.catalog_language}/cards/${encodeURIComponent(card.tcgdex_id)}`,
        { signal: AbortSignal.timeout(15000) }
      );
      if (res.ok) {
        const pricing = (await res.json())?.pricing;
        cm = pricing?.cardmarket ?? null;
        tcgp = pricing?.tcgplayer ?? null;
      }
      else if (res.status !== 404) return null; // TCGdex trouble: try again next time
    } catch {
      return null;
    }
    return {
      card_id: card.id,
      currency: cm?.unit ?? 'EUR',
      trend: price(cm?.trend),
      avg30: price(cm?.avg30),
      low: price(cm?.low),
      trend_holo: price(cm?.['trend-holo']),
      avg30_holo: price(cm?.['avg30-holo']),
      source_updated_at: cm?.updated ?? null,
      tcgp_market: tcgpMarket(tcgp, TCGP_NORMAL),
      tcgp_market_holo: tcgpMarket(tcgp, TCGP_HOLO),
      tcgp_market_reverse: tcgpMarket(tcgp, TCGP_REVERSE),
      tcgp_updated_at: tcgp?.updated ?? null,
      fetched_at: now,
    };
  });
  const priceRows = rows.filter(Boolean);

  if (priceRows.length > 0) {
    const { error } = await admin.from('card_prices').upsert(priceRows, { onConflict: 'card_id' });
    if (error) return json({ error: error.message }, 500);

    // One history row per card and day for each price that exists.
    const today = now.slice(0, 10);
    const history = [];
    for (const r of priceRows) {
      if (r.trend !== null) {
        history.push({ card_id: r.card_id, source: 'cardmarket', currency: r.currency, price_type: 'trend', price: r.trend, recorded_on: today });
      }
      if (r.trend_holo !== null) {
        history.push({ card_id: r.card_id, source: 'cardmarket', currency: r.currency, variant: 'holo', price_type: 'trend', price: r.trend_holo, recorded_on: today });
      }
      for (const [variant, value] of [['normal', r.tcgp_market], ['holo', r.tcgp_market_holo], ['reverse_holo', r.tcgp_market_reverse]]) {
        if (value !== null) {
          history.push({ card_id: r.card_id, source: 'tcgplayer', currency: 'USD', variant, price_type: 'market', price: value, recorded_on: today });
        }
      }
    }
    if (history.length > 0) {
      const { error: historyError } = await admin.from('price_history').upsert(history, {
        onConflict: 'card_id,source,currency,language,variant,condition,grading_company,grade,price_type,recorded_on',
        ignoreDuplicates: true,
      });
      if (historyError) console.error('price_history insert failed:', historyError.message);
    }
  }

  return json(
    {
      requested: cardIds.length,
      refreshed: priceRows.length,
      withPrice: priceRows.filter(
        (r) => r.trend !== null || r.trend_holo !== null || r.tcgp_market !== null || r.tcgp_market_holo !== null || r.tcgp_market_reverse !== null
      ).length,
      failed: cards.length - priceRows.length,
    },
    200
  );
});

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors },
  });
}
