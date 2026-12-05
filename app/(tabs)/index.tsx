import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { photoLinks } from '../../lib/cardPhotos';
import { type CardCondition, type CardFinish, type CardLanguage } from '../../lib/catalog';
import { useLanguage } from '../../lib/i18n';
import { fetchAll } from '../../lib/fetchAll';
import { CardPrice, formatDkk, loadPrices, priceInfo, refreshStalePrices, unitValueDkk, VALUE_PROVIDERS } from '../../lib/prices';
import { usePriceSource } from '../../lib/priceSource';
import { englishNameFor, loadSpeciesNames } from '../../lib/speciesNames';
import { supabase } from '../../lib/supabase';
import { cardImageUrl } from '../../lib/tcgdex';
import { colors } from '../../lib/theme';

type CollectionItem = {
  id: string;
  card_id: string;
  quantity: number;
  variant: CardFinish;
  condition: CardCondition | null;
  language: CardLanguage;
  is_graded: boolean;
  grading_company: string | null;
  grade: string | null;
  purchase_price_per_unit: number | null;
  purchase_currency: string;
  created_at: string;
  image_urls: string[] | null;
  cards: {
    name: string;
    number: string | null;
    catalog_language: string;
    dex_ids: number[] | null;
    image_url: string | null;
    sets: { name: string; name_en: string | null } | null;
  } | null;
};

type Filter = 'all' | 'duplicates';
type Sort = 'newest' | 'value' | 'name';

export default function Collection() {
  const { t } = useLanguage();
  const { source: priceSource } = usePriceSource();
  const router = useRouter();
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [prices, setPrices] = useState<Record<string, CardPrice>>({});
  const [speciesNames, setSpeciesNames] = useState<Record<number, string>>({});
  // Signed links for your own photos; a row shows its first photo instead of the official image.
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('newest');
  const [text, setText] = useState('');
  const loadIdRef = useRef(0);

  const load = useCallback(async () => {
    const loadId = ++loadIdRef.current;
    const { data, error: fetchError } = await fetchAll((from, to) =>
      supabase
        .from('collection_items')
        .select(
          'id, card_id, quantity, variant, condition, language, is_graded, grading_company, grade, purchase_price_per_unit, purchase_currency, created_at, image_urls, cards(name, number, catalog_language, dex_ids, image_url, sets(name, name_en))'
        )
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to)
    );
    if (loadId !== loadIdRef.current) return;

    if (fetchError) {
      setError(t('collection.loadError'));
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const rows = (data as unknown as CollectionItem[]) ?? [];
    setError(null);
    setItems(rows);
    setLoading(false);
    setRefreshing(false);

    // Names and prices are extras: the list shows first, these fill in afterwards.
    const cardIds = rows.map((r) => r.card_id);
    photoLinks(rows.flatMap((r) => (r.image_urls?.[0] ? [r.image_urls[0]] : []))).then((links) => {
      if (loadId === loadIdRef.current) setPhotoUrls(links);
    });
    loadSpeciesNames(rows.map((r) => r.cards?.dex_ids?.[0])).then((names) => {
      if (loadId === loadIdRef.current) setSpeciesNames(names);
    });
    const known = await loadPrices(cardIds);
    if (loadId !== loadIdRef.current) return;
    setPrices(known);
    if (await refreshStalePrices(cardIds, known)) {
      const updated = await loadPrices(cardIds);
      if (loadId === loadIdRef.current) setPrices(updated);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // card id -> how many copies in total, across all rows for that card
  const copiesPerCard = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) counts[item.card_id] = (counts[item.card_id] ?? 0) + item.quantity;
    return counts;
  }, [items]);

  const summary = useMemo(() => {
    let copies = 0;
    let value = 0;
    let withoutPrice = 0;
    // Copies valued with the other source because the chosen one had no price.
    let fallback = 0;
    let paid = 0;
    // Gain/loss only counts copies that have both a purchase price (in DKK) and a value.
    let gainBase = 0;
    let gainValue = 0;
    for (const item of items) {
      copies += item.quantity;
      const info = priceInfo(prices[item.card_id], item.variant, priceSource);
      const unit = info.value;
      if (unit === null) withoutPrice += item.quantity;
      else value += unit * item.quantity;
      if (info.fallback) fallback += item.quantity;
      if (item.purchase_price_per_unit !== null && item.purchase_currency === 'DKK') {
        paid += item.purchase_price_per_unit * item.quantity;
        if (unit !== null) {
          gainBase += item.purchase_price_per_unit * item.quantity;
          gainValue += unit * item.quantity;
        }
      }
    }
    return {
      copies,
      distinct: Object.keys(copiesPerCard).length,
      value,
      withoutPrice,
      fallback,
      paid,
      gain: gainValue - gainBase,
      hasGain: gainBase > 0 || gainValue > 0,
    };
  }, [items, prices, copiesPerCard, priceSource]);

  const displayName = useCallback(
    (item: CollectionItem) => englishNameFor(item.cards, speciesNames) ?? item.cards?.name ?? t('collection.unknownCard'),
    [speciesNames, t]
  );

  const shown = useMemo(() => {
    const needle = text.trim().toLowerCase();
    let list = items.filter((item) => {
      if (filter === 'duplicates' && (copiesPerCard[item.card_id] ?? 0) < 2) return false;
      if (!needle) return true;
      const haystack = [
        item.cards?.name,
        englishNameFor(item.cards, speciesNames),
        item.cards?.sets?.name,
        item.cards?.sets?.name_en,
        item.cards?.number,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
    if (sort === 'value') {
      const v = (item: CollectionItem) => unitValueDkk(prices[item.card_id], item.variant, priceSource) ?? -1;
      list = [...list].sort((a, b) => v(b) - v(a));
    } else if (sort === 'name') {
      list = [...list].sort((a, b) => displayName(a).localeCompare(displayName(b)));
    } else if (filter === 'duplicates') {
      // Keep copies of the same card next to each other.
      list = [...list].sort((a, b) => displayName(a).localeCompare(displayName(b)) || a.card_id.localeCompare(b.card_id));
    }
    return list;
  }, [items, filter, sort, text, prices, copiesPerCard, speciesNames, displayName, priceSource]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const header = (
    <View style={styles.headerBlock}>
      {items.length > 0 && (
        <Pressable style={styles.summary} onPress={() => router.push('/stats')}>
          <View style={styles.summaryTop}>
            <Text style={styles.summaryLabel}>{t('collection.totalValue')}</Text>
            <Text style={styles.summaryLink}>{t('stats.open')}</Text>
          </View>
          <Text style={styles.summaryValue}>{formatDkk(summary.value)}</Text>
          <Text style={styles.summaryMeta}>
            {summary.copies} {t('collection.cardsCount')} · {summary.distinct} {t('collection.distinctCount')}
            {summary.withoutPrice > 0 ? ` · ${summary.withoutPrice} ${t('collection.withoutPrice')}` : ''}
          </Text>
          <Text style={styles.summaryMeta}>
            {t('price.valuesFrom')} {VALUE_PROVIDERS[priceSource].name}
            {summary.fallback > 0
              ? ` · ${summary.fallback} ${t('price.viaOther')} ${VALUE_PROVIDERS[priceSource === 'cardmarket' ? 'tcgplayer' : 'cardmarket'].name}`
              : ''}
          </Text>
          {summary.paid > 0 && (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryMeta}>
                {t('collection.totalPaid')}: {formatDkk(summary.paid)}
              </Text>
              {summary.hasGain && (
                <Text style={[styles.summaryMeta, summary.gain >= 0 ? styles.gain : styles.loss]}>
                  {t('collection.gainLoss')}: {formatDkk(summary.gain, true)}
                </Text>
              )}
            </View>
          )}
        </Pressable>
      )}

      {items.length > 0 && (
        <>
          <TextInput
            style={styles.filterInput}
            placeholder={t('collection.filterPlaceholder')}
            placeholderTextColor={colors.textMuted}
            value={text}
            onChangeText={setText}
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
          <View style={styles.chipRow}>
            {(['all', 'duplicates'] as Filter[]).map((f) => (
              <Chip
                key={f}
                label={t(f === 'all' ? 'collection.filterAll' : 'collection.filterDuplicates')}
                active={filter === f}
                onPress={() => setFilter(f)}
              />
            ))}
            <View style={styles.chipGap} />
            {(['newest', 'value', 'name'] as Sort[]).map((s) => (
              <Chip
                key={s}
                label={t(`collection.sort${s[0].toUpperCase()}${s.slice(1)}`)}
                active={sort === s}
                onPress={() => setSort(s)}
              />
            ))}
          </View>
        </>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      {error && <Text style={styles.error}>{error}</Text>}
      <FlatList
        data={shown}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.primary}
          />
        }
        renderItem={({ item }) => {
          const info = priceInfo(prices[item.card_id], item.variant, priceSource);
          const unit = info.value;
          const enName = englishNameFor(item.cards, speciesNames);
          const totalCopies = copiesPerCard[item.card_id] ?? item.quantity;
          const ownPhoto = item.image_urls?.[0] ? photoUrls[item.image_urls[0]] : undefined;
          return (
            <Pressable style={styles.row} onPress={() => router.push(`/collection/${item.id}`)}>
              {ownPhoto ? (
                <Image source={{ uri: ownPhoto }} style={styles.thumb} />
              ) : item.cards?.image_url ? (
                <Image
                  source={{ uri: cardImageUrl(item.cards.image_url, 'low') }}
                  style={styles.thumb}
                />
              ) : (
                <View style={styles.thumb} />
              )}
              <View style={styles.info}>
                <Text style={styles.name}>{enName ?? item.cards?.name ?? t('collection.unknownCard')}</Text>
                {enName && <Text style={styles.subName}>{item.cards?.name}</Text>}
                <Text style={styles.meta}>
                  {item.cards?.sets?.name_en ?? item.cards?.sets?.name}
                  {item.cards?.number ? ` · #${item.cards.number}` : ''}
                </Text>
                <View style={styles.badgeRow}>
                  <Text style={styles.badge}>{item.language}</Text>
                  <Text style={styles.badge}>{t(`finish.${item.variant}`)}</Text>
                  {item.is_graded ? (
                    <Text style={[styles.badge, styles.gradedBadge]}>
                      {item.grading_company} {item.grade}
                    </Text>
                  ) : (
                    item.condition && <Text style={styles.badge}>{item.condition}</Text>
                  )}
                  <Text style={styles.badge}>×{item.quantity}</Text>
                  {filter === 'duplicates' && totalCopies > item.quantity && (
                    <Text style={[styles.badge, styles.dupBadge]}>
                      {t('collection.youOwn')} {totalCopies}
                    </Text>
                  )}
                </View>
              </View>
              {unit !== null && (
                <View style={styles.valueCol}>
                  <Text style={styles.value}>
                    {info.disagree ? '⚠ ' : ''}
                    {formatDkk(unit * item.quantity)}
                  </Text>
                  {info.fallback && info.source && (
                    <Text style={styles.valueSource}>{VALUE_PROVIDERS[info.source].name}</Text>
                  )}
                  {item.purchase_price_per_unit !== null && item.purchase_currency === 'DKK' && (
                    <Text
                      style={[
                        styles.valueDelta,
                        unit >= item.purchase_price_per_unit ? styles.gain : styles.loss,
                      ]}
                    >
                      {formatDkk((unit - item.purchase_price_per_unit) * item.quantity, true)}
                    </Text>
                  )}
                </View>
              )}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <Text style={styles.hint}>
            {items.length === 0
              ? t('collection.empty')
              : filter === 'duplicates' && !text.trim()
                ? t('collection.noDuplicates')
                : t('collection.noMatches')}
          </Text>
        }
      />
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.chip, active && styles.chipActive]} onPress={onPress}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 16,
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
    marginTop: 12,
  },
  headerBlock: {
    gap: 10,
    marginBottom: 2,
  },
  summary: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    gap: 2,
  },
  summaryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summaryLink: {
    color: colors.primary,
    fontSize: 13,
  },
  summaryLabel: {
    color: colors.textMuted,
    fontSize: 13,
  },
  summaryValue: {
    color: colors.primary,
    fontSize: 26,
    fontWeight: '800',
  },
  summaryMeta: {
    color: colors.textMuted,
    fontSize: 13,
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    marginTop: 4,
  },
  gain: {
    color: colors.success,
    fontWeight: '700',
  },
  loss: {
    color: colors.warning,
    fontWeight: '700',
  },
  filterInput: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  chipGap: {
    width: 6,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    color: colors.textMuted,
    fontSize: 13,
  },
  chipTextActive: {
    color: colors.onAccent,
    fontWeight: '700',
  },
  list: {
    paddingVertical: 12,
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 8,
  },
  thumb: {
    width: 44,
    height: 61,
    borderRadius: 4,
    backgroundColor: colors.border,
  },
  info: {
    flex: 1,
    gap: 3,
  },
  name: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  subName: {
    color: colors.textMuted,
    fontSize: 12,
    fontStyle: 'italic',
  },
  meta: {
    color: colors.textMuted,
    fontSize: 13,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  badge: {
    color: colors.text,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 12,
    overflow: 'hidden',
  },
  gradedBadge: {
    borderColor: colors.primary,
    color: colors.primary,
  },
  dupBadge: {
    borderColor: colors.favorite,
    color: colors.favorite,
  },
  valueSource: {
    color: colors.textMuted,
    fontSize: 11,
  },
  valueCol: {
    alignItems: 'flex-end',
    gap: 2,
  },
  value: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 13,
  },
  valueDelta: {
    fontSize: 12,
  },
  hint: {
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 32,
  },
});
