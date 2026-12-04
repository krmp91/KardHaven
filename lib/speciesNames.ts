import { supabase } from './supabase';

// Japanese (and other non-English) cards are shown with the English Pokémon name
// first, so they can be read without knowing the language. The name comes from the
// species table via the card's first dex number.

const BATCH = 200;

export async function loadSpeciesNames(dexIds: (number | null | undefined)[]): Promise<Record<number, string>> {
  const unique = [...new Set(dexIds.filter((id): id is number => typeof id === 'number'))];
  const names: Record<number, string> = {};
  for (let i = 0; i < unique.length; i += BATCH) {
    const { data, error } = await supabase
      .from('species')
      .select('dex_id, name_en')
      .in('dex_id', unique.slice(i, i + BATCH));
    if (error) {
      console.warn('species read failed:', error.message);
      return names;
    }
    for (const row of data ?? []) if (row.name_en) names[row.dex_id] = row.name_en;
  }
  return names;
}

type NamedCard = { name: string; catalog_language: string; dex_ids: number[] | null } | null | undefined;

/** The English name to lead with for a non-English card, or null to just use card.name. */
export function englishNameFor(card: NamedCard, names: Record<number, string>): string | null {
  if (!card || card.catalog_language === 'en' || !card.dex_ids?.length) return null;
  const en = names[card.dex_ids[0]];
  return en && en !== card.name ? en : null;
}
