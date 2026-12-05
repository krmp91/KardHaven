import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { collectionCsv, ExportItem } from './collectionCsv';
import { fetchAll } from './fetchAll';
import { loadPrices, PriceSource } from './prices';
import { englishNameFor, loadSpeciesNames } from './speciesNames';
import { supabase } from './supabase';

// Exports the signed-in user's collection as a CSV file and opens the share sheet, so it
// can be saved to Files/Drive, mailed, or opened in a spreadsheet app.

type Row = Omit<ExportItem, 'englishName' | 'cards'> & {
  cards: (NonNullable<ExportItem['cards']> & { catalog_language: string; dex_ids: number[] | null }) | null;
};

export type ExportResult = 'shared' | 'empty' | 'unavailable';

export async function exportCollection(
  source: PriceSource,
  language: 'da' | 'en',
  t: (key: string) => string
): Promise<ExportResult> {
  const { data, error } = await fetchAll<Row>((from, to) =>
    supabase
      .from('collection_items')
      .select(
        'quantity, language, variant, condition, is_graded, grading_company, grade, purchase_price_per_unit, purchase_currency, purchase_date, notes, created_at, card_id, cards(name, number, catalog_language, dex_ids, sets(name, name_en, tcgdex_id))'
      )
      .order('created_at', { ascending: true })
      .order('id')
      .range(from, to) as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>
  );
  if (error) throw error;
  if (data.length === 0) return 'empty';

  const [prices, names] = await Promise.all([
    loadPrices(data.map((r) => r.card_id)),
    loadSpeciesNames(data.map((r) => r.cards?.dex_ids?.[0])),
  ]);
  const items: ExportItem[] = data.map((r) => ({ ...r, englishName: englishNameFor(r.cards, names) }));
  const csv = collectionCsv(items, prices, source, language, t);
  const fileName = `kardhaven-${new Date().toISOString().slice(0, 10)}.csv`;

  if (Platform.OS === 'web') {
    // Browsers can't share a local file; download it instead.
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    return 'shared';
  }

  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  await file.write(csv);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
    dialogTitle: t('export.dialogTitle'),
  });
  return 'shared';
}
