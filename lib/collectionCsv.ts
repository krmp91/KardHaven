import { CardPrice, priceInfo, PriceSource, VALUE_PROVIDERS } from './prices';

// Turns the collection into a CSV file's text. No phone or network code here, so it can
// be tested on its own; lib/exportCollection.ts fetches the data and shares the file.
//
// Danish: semicolons and decimal commas (what Danish Excel expects). English: commas and
// decimal points. A byte-order mark at the start makes Excel read æ, ø, å and é right.

export type ExportItem = {
  quantity: number;
  language: string;
  variant: string;
  condition: string | null;
  is_graded: boolean;
  grading_company: string | null;
  grade: string | null;
  purchase_price_per_unit: number | null;
  purchase_currency: string;
  purchase_date: string | null;
  notes: string | null;
  created_at: string;
  card_id: string;
  /** The English Pokémon name for a non-English card, if known. */
  englishName: string | null;
  cards: {
    name: string;
    number: string | null;
    sets: { name: string; name_en: string | null; tcgdex_id: string | null } | null;
  } | null;
};

const HEADERS = {
  da: [
    'Navn', 'Trykt navn', 'Sæt', 'Sætkode', 'Nummer', 'Kortets sprog', 'Variant', 'Stand',
    'Graderet', 'Graderingsfirma', 'Karakter', 'Antal', 'Købspris pr. stk.', 'Købsvaluta',
    'Købsdato', 'Værdi pr. stk. (DKK)', 'Værdi i alt (DKK)', 'Priskilde', 'Kildens pris',
    'Kildens valuta', 'Pris opdateret', 'Noter', 'Tilføjet',
  ],
  en: [
    'Name', 'Printed name', 'Set', 'Set code', 'Number', 'Card language', 'Variant', 'Condition',
    'Graded', 'Grading company', 'Grade', 'Quantity', 'Paid each', 'Paid currency',
    'Purchase date', 'Value each (DKK)', 'Value total (DKK)', 'Price source', 'Source price',
    'Source currency', 'Price updated', 'Notes', 'Added',
  ],
};

type Cell = string | number | null | undefined;

/** One field, quoted when needed. Text that a spreadsheet would run as a formula gets a leading '. */
function field(value: Cell, sep: string, decimalComma: boolean): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    const text = (Math.round(value * 100) / 100).toFixed(2);
    return decimalComma ? text.replace('.', ',') : text;
  }
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return text.includes(sep) || /["\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The date part of an ISO time, or null. */
function day(iso: string | null | undefined): string | null {
  return iso ? iso.slice(0, 10) : null;
}

export function collectionCsv(
  items: ExportItem[],
  prices: Record<string, CardPrice>,
  source: PriceSource,
  language: 'da' | 'en',
  t: (key: string) => string
): string {
  const sep = language === 'da' ? ';' : ',';
  const decimalComma = language === 'da';
  const rows: Cell[][] = [HEADERS[language]];
  for (const item of items) {
    const info = priceInfo(prices[item.card_id], item.variant, source);
    const q = info.quote;
    const set = item.cards?.sets;
    rows.push([
      item.englishName ?? item.cards?.name ?? '',
      item.cards?.name ?? '',
      set?.name_en ?? set?.name ?? '',
      set?.tcgdex_id ?? '',
      item.cards?.number ?? '',
      item.language,
      t(`finish.${item.variant}`),
      item.is_graded ? '' : item.condition,
      t(item.is_graded ? 'export.yes' : 'export.no'),
      item.grading_company,
      // "9.5" would turn into a date in Danish Excel.
      decimalComma && item.grade ? item.grade.replace(/^(\d+)\.(\d+)$/, '$1,$2') : item.grade,
      String(item.quantity),
      item.purchase_price_per_unit,
      item.purchase_price_per_unit === null ? null : item.purchase_currency,
      item.purchase_date,
      info.value,
      info.value === null ? null : info.value * item.quantity,
      q ? VALUE_PROVIDERS[q.source].name : null,
      q?.amount ?? null,
      q?.currency ?? null,
      day(q?.updatedAt),
      item.notes,
      day(item.created_at),
    ]);
  }
  return '﻿' + rows.map((r) => r.map((c) => field(c, sep, decimalComma)).join(sep)).join('\r\n') + '\r\n';
}
