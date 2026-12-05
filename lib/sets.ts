import { fetchAll } from './fetchAll';
import { supabase } from './supabase';

// Card sets for browsing and for the set filter on search. Pokémon TCG Pocket sets
// are left out: they're from a phone game, not physical cards.

export const POCKET_SERIES = 'Pokémon TCG Pocket';

export type CardSet = {
  id: string;
  tcgdex_id: string;
  catalog_language: string;
  name: string;
  name_en: string | null;
  series: string | null;
  release_date: string | null;
  card_count: number | null;
  logo_url: string | null;
};

export function setLabel(set: Pick<CardSet, 'name' | 'name_en'>) {
  return set.name_en ?? set.name;
}

/** All physical sets, newest first. */
export async function loadSets(): Promise<{ data: CardSet[]; error: unknown }> {
  const result = await fetchAll<CardSet>((from, to) =>
    supabase
      .from('sets')
      .select('id, tcgdex_id, catalog_language, name, name_en, series, release_date, card_count, logo_url')
      .or(`series.is.null,series.neq."${POCKET_SERIES}"`)
      .order('release_date', { ascending: false, nullsFirst: false })
      .order('id')
      .range(from, to) as unknown as PromiseLike<{ data: CardSet[] | null; error: unknown }>
  );
  return result;
}

/** True if the set matches typed text: its name, English name, series or code. */
export function setMatches(set: CardSet, text: string) {
  const needle = text.trim().toLowerCase();
  if (!needle) return true;
  return [set.name, set.name_en, set.series, set.tcgdex_id].some((v) => v?.toLowerCase().includes(needle));
}

/**
 * Collector-number order: by the number's digits ("SWSH020" is 20), then the whole
 * text, so 1, 2, 10, 100 rather than 1, 10, 100, 2, and "TG01" after the main cards.
 */
export function compareCardNumbers(a: string | null, b: string | null) {
  const prefixA = (a ?? '').replace(/\d.*$/, '');
  const prefixB = (b ?? '').replace(/\d.*$/, '');
  if (prefixA !== prefixB) {
    if (prefixA === '') return -1;
    if (prefixB === '') return 1;
    return prefixA.localeCompare(prefixB);
  }
  const numA = parseInt((a ?? '').replace(/\D/g, ''), 10);
  const numB = parseInt((b ?? '').replace(/\D/g, ''), 10);
  if (Number.isNaN(numA) !== Number.isNaN(numB)) return Number.isNaN(numA) ? 1 : -1;
  if (!Number.isNaN(numA) && numA !== numB) return numA - numB;
  return (a ?? '').localeCompare(b ?? '');
}
