import { Stack, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type CardFinish } from '../lib/catalog';
import { fetchAll } from '../lib/fetchAll';
import { useLanguage } from '../lib/i18n';
import { CardPrice, formatDkk, loadPrices, unitValueDkk } from '../lib/prices';
import { usePriceSource } from '../lib/priceSource';
import { CollectionValueHistory } from '../components/PriceHistory';
import { englishNameFor, loadSpeciesNames } from '../lib/speciesNames';
import { supabase } from '../lib/supabase';
import { colors } from '../lib/theme';

// Collection statistics: what the collection is worth, where the value sits, and
// which purchases went well or badly. Opened from the summary on the Collection tab.

type Item = {
  id: string;
  card_id: string;
  quantity: number;
  variant: CardFinish;
  purchase_price_per_unit: number | null;
  purchase_currency: string;
  cards: {
    name: string;
    number: string | null;
    catalog_language: string;
    dex_ids: number[] | null;
    sets: { id: string; name: string; name_en: string | null } | null;
  } | null;
};

const TOP = 10;

export default function Stats() {
  const { t } = useLanguage();
  const { source: priceSource } = usePriceSource();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Item[]>([]);
  const [prices, setPrices] = useState<Record<string, CardPrice>>({});
  const [names, setNames] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error: fetchError } = await fetchAll((from, to) =>
        supabase
          .from('collection_items')
          .select(
            'id, card_id, quantity, variant, purchase_price_per_unit, purchase_currency, cards(name, number, catalog_language, dex_ids, sets(id, name, name_en))'
          )
          .order('id')
          .range(from, to)
      );
      if (cancelled) return;
      if (fetchError) {
        setError(true);
        setLoading(false);
        return;
      }
      const rows = (data as unknown as Item[]) ?? [];
      const [p, n] = await Promise.all([
        loadPrices(rows.map((r) => r.card_id)),
        loadSpeciesNames(rows.map((r) => r.cards?.dex_ids?.[0])),
      ]);
      if (cancelled) return;
      setItems(rows);
      setPrices(p);
      setNames(n);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const stats = useMemo(() => {
    const unit = (i: Item) => unitValueDkk(prices[i.card_id], i.variant, priceSource);
    const label = (i: Item) => englishNameFor(i.cards, names) ?? i.cards?.name ?? '?';
    const setLabel = (i: Item) => i.cards?.sets?.name_en ?? i.cards?.sets?.name ?? '?';

    const valued = items
      .map((i) => ({ item: i, unit: unit(i) }))
      .filter((x): x is { item: Item; unit: number } => x.unit !== null);

    const mostValuable = [...valued].sort((a, b) => b.unit - a.unit).slice(0, TOP);

    const bySet = new Map<string, { name: string; value: number; copies: number }>();
    for (const { item, unit: u } of valued) {
      const key = item.cards?.sets?.id ?? '?';
      const entry = bySet.get(key) ?? { name: setLabel(item), value: 0, copies: 0 };
      entry.value += u * item.quantity;
      entry.copies += item.quantity;
      bySet.set(key, entry);
    }
    const sets = [...bySet.values()].sort((a, b) => b.value - a.value).slice(0, TOP);

    const deals = valued
      .filter(({ item }) => item.purchase_price_per_unit !== null && item.purchase_currency === 'DKK')
      .map(({ item, unit: u }) => ({ item, gain: (u - (item.purchase_price_per_unit ?? 0)) * item.quantity }));
    const best = [...deals].sort((a, b) => b.gain - a.gain).filter((d) => d.gain > 0).slice(0, 5);
    const worst = [...deals].sort((a, b) => a.gain - b.gain).filter((d) => d.gain < 0).slice(0, 5);

    const total = valued.reduce((s, x) => s + x.unit * x.item.quantity, 0);
    return { mostValuable, sets, best, worst, total, label, setLabel };
  }, [items, prices, names, priceSource]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ title: t('stats.title') }} />
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: 24 + insets.bottom }]}
    >
      <Stack.Screen options={{ title: t('stats.title') }} />
      {error && <Text style={styles.error}>{t('collection.loadError')}</Text>}

      <View style={styles.card}>
        <Text style={styles.muted}>{t('collection.totalValue')}</Text>
        <Text style={styles.big}>{formatDkk(stats.total)}</Text>
      </View>

      {items.length > 0 && <CollectionValueHistory items={items} />}

      <Section title={t('stats.mostValuable')} empty={stats.mostValuable.length === 0} t={t}>
        {stats.mostValuable.map(({ item, unit }, i) => (
          <Pressable key={item.id} style={styles.row} onPress={() => router.push(`/collection/${item.id}`)}>
            <Text style={styles.rank}>{i + 1}</Text>
            <View style={styles.rowText}>
              <Text style={styles.rowName}>{stats.label(item)}</Text>
              <Text style={styles.muted}>
                {stats.setLabel(item)}
                {item.cards?.number ? ` · #${item.cards.number}` : ''}
              </Text>
            </View>
            <Text style={styles.rowValue}>{formatDkk(unit)}</Text>
          </Pressable>
        ))}
      </Section>

      <Section title={t('stats.bySet')} empty={stats.sets.length === 0} t={t}>
        {stats.sets.map((s) => (
          <View key={s.name} style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.rowName}>{s.name}</Text>
              <Text style={styles.muted}>
                {s.copies} {t('collection.cardsCount')}
              </Text>
            </View>
            <Text style={styles.rowValue}>{formatDkk(s.value)}</Text>
          </View>
        ))}
      </Section>

      <Section title={t('stats.bestBuys')} empty={stats.best.length === 0} emptyText={t('stats.noDeals')} t={t}>
        {stats.best.map(({ item, gain }) => (
          <Pressable key={item.id} style={styles.row} onPress={() => router.push(`/collection/${item.id}`)}>
            <View style={styles.rowText}>
              <Text style={styles.rowName}>{stats.label(item)}</Text>
              <Text style={styles.muted}>{stats.setLabel(item)}</Text>
            </View>
            <Text style={[styles.rowValue, styles.gain]}>{formatDkk(gain, true)}</Text>
          </Pressable>
        ))}
      </Section>

      <Section title={t('stats.worstBuys')} empty={stats.worst.length === 0} emptyText={t('stats.noDeals')} t={t}>
        {stats.worst.map(({ item, gain }) => (
          <Pressable key={item.id} style={styles.row} onPress={() => router.push(`/collection/${item.id}`)}>
            <View style={styles.rowText}>
              <Text style={styles.rowName}>{stats.label(item)}</Text>
              <Text style={styles.muted}>{stats.setLabel(item)}</Text>
            </View>
            <Text style={[styles.rowValue, styles.loss]}>{formatDkk(gain, true)}</Text>
          </Pressable>
        ))}
      </Section>

      <Text style={styles.note}>{t('collection.priceNote')}</Text>
    </ScrollView>
  );
}

function Section({
  title,
  empty,
  emptyText,
  t,
  children,
}: {
  title: string;
  empty: boolean;
  emptyText?: string;
  t: (key: string) => string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {empty ? <Text style={styles.muted}>{emptyText ?? t('stats.noPrices')}</Text> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  centered: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    color: colors.warning,
    textAlign: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
  },
  big: {
    color: colors.primary,
    fontSize: 26,
    fontWeight: '800',
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  rank: {
    color: colors.textMuted,
    width: 20,
    fontWeight: '700',
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    color: colors.text,
    fontWeight: '600',
  },
  rowValue: {
    color: colors.text,
    fontWeight: '700',
  },
  muted: {
    color: colors.textMuted,
    fontSize: 13,
  },
  gain: {
    color: colors.success,
  },
  loss: {
    color: colors.warning,
  },
  note: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
  },
});
