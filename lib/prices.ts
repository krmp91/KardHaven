import { CardFinish } from './catalog';
import { supabase } from './supabase';

// Market prices come from Cardmarket (via TCGdex) in EUR. The Danish krone is pegged
// to the euro, so a fixed rate is close enough for showing values in DKK.
export const EUR_TO_DKK = 7.46;
// TCGplayer prices are in US dollars. The dollar isn't pegged, so this is only
// approximate; it's used for a fallback value and for comparing with Cardmarket.
export const USD_TO_DKK = 6.5;
// Cardmarket and TCGplayer this many times apart counts as "disagree".
const DISAGREE_FACTOR = 3;

export type CardPrice = {
  card_id: string;
  currency: string;
  trend: number | null;
  avg30: number | null;
  low: number | null;
  trend_holo: number | null;
  avg30_holo: number | null;
  source_updated_at: string | null;
  tcgp_market?: number | null;
  tcgp_market_holo?: number | null;
  tcgp_market_reverse?: number | null;
  fetched_at: string;
};

export type PriceInfo = {
  /** The value of one copy in DKK, or null when there's no price. */
  value: number | null;
  /** Where the value comes from. */
  source: 'cardmarket' | 'tcgplayer' | null;
  cardmarket: number | null;
  tcgplayer: number | null;
  /** Both sources have a price and they're far apart: worth checking by hand. */
  disagree: boolean;
};

// Prices older than this are refreshed when the user opens their collection.
const STALE_MS = 20 * 3600 * 1000;
// Matches the refresh-prices Edge Function's limit per call.
const REFRESH_BATCH = 100;
// Card ids per read request, keeping the request URL short.
const READ_BATCH = 100;

/** Reads the stored prices for these cards. Missing cards just aren't in the result. */
export async function loadPrices(cardIds: string[]): Promise<Record<string, CardPrice>> {
  const unique = [...new Set(cardIds)];
  const out: Record<string, CardPrice> = {};
  for (let i = 0; i < unique.length; i += READ_BATCH) {
    const { data, error } = await supabase
      .from('card_prices')
      .select('*')
      .in('card_id', unique.slice(i, i + READ_BATCH));
    if (error) {
      // Prices are extra information: without them the app still works.
      console.warn('card_prices read failed:', error.message);
      return out;
    }
    for (const row of (data ?? []) as CardPrice[]) out[row.card_id] = row;
  }
  return out;
}

/**
 * Asks the server to fetch fresh prices for cards whose price is missing or old.
 * Returns true if anything was refreshed, so the caller can reload the prices.
 */
export async function refreshStalePrices(
  cardIds: string[],
  known: Record<string, CardPrice>
): Promise<boolean> {
  const now = Date.now();
  const stale = [...new Set(cardIds)].filter((id) => {
    const p = known[id];
    return !p || now - new Date(p.fetched_at).getTime() > STALE_MS;
  });
  let refreshed = false;
  for (let i = 0; i < stale.length; i += REFRESH_BATCH) {
    const { data, error } = await supabase.functions.invoke('refresh-prices', {
      body: { cardIds: stale.slice(i, i + REFRESH_BATCH) },
    });
    if (error) {
      console.warn('refresh-prices failed:', error.message);
      return refreshed;
    }
    if ((data?.refreshed ?? 0) > 0) refreshed = true;
  }
  return refreshed;
}

/**
 * The market value of one copy in DKK. Cardmarket's trend price first (holo and
 * reverse holo copies use its holo price when there is one); TCGplayer's market price
 * when Cardmarket has none. The price is for an ungraded card; grading and wear aren't
 * taken into account.
 */
export function priceInfo(p: CardPrice | undefined, variant: CardFinish | string): PriceInfo {
  if (!p) return { value: null, source: null, cardmarket: null, tcgplayer: null, disagree: false };
  const isHolo = variant === 'holo' || variant === 'reverse_holo';
  const eur = (isHolo ? (p.trend_holo ?? p.avg30_holo) : null) ?? p.trend ?? p.avg30 ?? p.low ?? null;
  const usd =
    variant === 'reverse_holo'
      ? (p.tcgp_market_reverse ?? p.tcgp_market_holo ?? null)
      : variant === 'holo'
        ? (p.tcgp_market_holo ?? p.tcgp_market_reverse ?? null)
        : (p.tcgp_market ?? null);
  const cardmarket = eur === null ? null : eur * EUR_TO_DKK;
  const tcgplayer = usd === null ? null : usd * USD_TO_DKK;
  const disagree =
    cardmarket !== null &&
    tcgplayer !== null &&
    Math.max(cardmarket, tcgplayer) >= DISAGREE_FACTOR * Math.min(cardmarket, tcgplayer);
  return {
    value: cardmarket ?? tcgplayer,
    source: cardmarket !== null ? 'cardmarket' : tcgplayer !== null ? 'tcgplayer' : null,
    cardmarket,
    tcgplayer,
    disagree,
  };
}

/** The market value of one copy in DKK, or null when there's no price. See priceInfo. */
export function unitValueDkk(p: CardPrice | undefined, variant: CardFinish | string): number | null {
  return priceInfo(p, variant).value;
}

const TCGP_NORMAL = ['normal', 'unlimited', '1st-edition'];
const TCGP_HOLO = ['holofoil', 'unlimited-holofoil', '1st-edition-holofoil'];
const TCGP_REVERSE = ['reverse-holofoil'];

/** TCGplayer market prices from TCGdex's pricing.tcgplayer, the same way the server reads them. */
export function tcgplayerFields(tcgp: Record<string, any> | null | undefined) {
  const pick = (variants: string[]) => {
    for (const v of variants) {
      const p = tcgp?.[v]?.marketPrice;
      if (typeof p === 'number' && p > 0) return p;
    }
    return null;
  };
  return {
    tcgp_market: pick(TCGP_NORMAL),
    tcgp_market_holo: pick(TCGP_HOLO),
    tcgp_market_reverse: pick(TCGP_REVERSE),
  };
}

export function formatDkk(value: number, withSign = false): string {
  const rounded = Math.round(value * 100) / 100;
  const text = Math.abs(rounded).toLocaleString('da-DK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = rounded < 0 ? '−' : withSign && rounded > 0 ? '+' : '';
  return `${sign}${text} kr.`;
}
