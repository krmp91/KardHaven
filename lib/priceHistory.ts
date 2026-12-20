import { fetchAll } from './fetchAll';
import { PRICE_SOURCES, PriceSource, VALUE_PROVIDERS } from './prices';
import { supabase } from './supabase';

// Price history: one row per card, source, variant and day, saved by the refresh-prices
// Edge Function whenever it fetches prices. Days on which nothing was fetched have no row.

export type HistoryRow = {
  card_id: string;
  source: string;
  /** Cardmarket's normal price is saved without a variant. */
  variant: string | null;
  price: number;
  recorded_on: string;
};

export type ChartPoint = {
  /** The day, as YYYY-MM-DD. */
  date: string;
  /** Value in DKK. */
  dkk: number;
};

// Card ids per request, keeping the request URL short.
const ID_BATCH = 100;

/** History rows for these cards since `since` (YYYY-MM-DD), oldest first. */
export async function loadHistory(cardIds: string[], since: string): Promise<HistoryRow[]> {
  const unique = [...new Set(cardIds)];
  const out: HistoryRow[] = [];
  for (let i = 0; i < unique.length; i += ID_BATCH) {
    const batch = unique.slice(i, i + ID_BATCH);
    const { data, error } = await fetchAll<HistoryRow>((from, to) =>
      supabase
        .from('price_history')
        .select('card_id, source, variant, price, recorded_on')
        .in('card_id', batch)
        .gte('recorded_on', since)
        .order('recorded_on')
        .order('id')
        .range(from, to) as unknown as PromiseLike<{ data: HistoryRow[] | null; error: unknown }>
    );
    if (error) throw error;
    out.push(...data.map((r) => ({ ...r, price: Number(r.price) })));
  }
  return out;
}

// Which saved variants stand for a copy's variant, best first. The same rules as the
// current value in lib/prices.ts: a holo copy falls back to Cardmarket's normal price.
function variantKeys(source: PriceSource, variant: string): string[] {
  if (source === 'cardmarket') return variant === 'holo' || variant === 'reverse_holo' ? ['holo', 'normal'] : ['normal'];
  if (variant === 'reverse_holo') return ['reverse_holo', 'holo'];
  if (variant === 'holo') return ['holo', 'reverse_holo'];
  return ['normal'];
}

/** One card's daily price from one source, in DKK, oldest first. */
export function cardSeries(rows: HistoryRow[], cardId: string, variant: string, source: PriceSource): ChartPoint[] {
  const keys = variantKeys(source, variant);
  const byDay = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (r.card_id !== cardId || r.source !== source) continue;
    const key = r.variant ?? 'normal';
    if (!keys.includes(key)) continue;
    if (!byDay.has(r.recorded_on)) byDay.set(r.recorded_on, new Map());
    byDay.get(r.recorded_on)!.set(key, r.price);
  }
  const toDkk = VALUE_PROVIDERS[source].toDkk;
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([date, prices]) => {
      const key = keys.find((k) => prices.has(k));
      return key ? [{ date, dkk: prices.get(key)! * toDkk }] : [];
    });
}

/** A card's history from the chosen source, or from the other one when the chosen has none. */
export function cardChart(rows: HistoryRow[], cardId: string, variant: string, preferred: PriceSource) {
  const order = [preferred, ...PRICE_SOURCES.filter((s) => s !== preferred)];
  for (const source of order) {
    const points = cardSeries(rows, cardId, variant, source);
    if (points.length > 0) return { source, points, fallback: source !== preferred };
  }
  return { source: null, points: [] as ChartPoint[], fallback: false };
}

export type ValueItem = { card_id: string; variant: string; quantity: number };

/**
 * What the cards you own now were worth on each day there is history for. Each card uses
 * the chosen source, or the other when the chosen has no history for it. On a day a card
 * has no saved price, its nearest earlier price is used (or, before its first saved day,
 * its first price); `filled` says that happened.
 */
export function collectionSeries(items: ValueItem[], rows: HistoryRow[], preferred: PriceSource) {
  const series: { quantity: number; prices: Map<string, number>; dates: string[] }[] = [];
  let withoutHistory = 0;
  const cache = new Map<string, ChartPoint[]>();
  for (const item of items) {
    const key = `${item.card_id}|${item.variant}`;
    if (!cache.has(key)) cache.set(key, cardChart(rows, item.card_id, item.variant, preferred).points);
    const points = cache.get(key)!;
    if (points.length === 0) {
      withoutHistory += item.quantity;
      continue;
    }
    series.push({
      quantity: item.quantity,
      prices: new Map(points.map((p) => [p.date, p.dkk])),
      dates: points.map((p) => p.date),
    });
  }
  const days = [...new Set(series.flatMap((s) => s.dates))].sort();
  let filled = false;
  // The last price seen for each card, walking the days in order; starts at its first price.
  const last = series.map((s) => s.prices.get(s.dates[0])!);
  const points: ChartPoint[] = days.map((day) => {
    let total = 0;
    series.forEach((s, i) => {
      const price = s.prices.get(day);
      if (price === undefined) filled = true;
      else last[i] = price;
      total += last[i] * s.quantity;
    });
    return { date: day, dkk: total };
  });
  return { points, filled, withoutHistory };
}

/** YYYY-MM-DD for `days` days before today (UTC). */
export function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}
