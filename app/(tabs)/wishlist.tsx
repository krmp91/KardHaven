import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../../lib/i18n';
import { fetchAll } from '../../lib/fetchAll';
import { CardPrice, formatDkk, loadPrices, refreshStalePrices, unitValueDkk } from '../../lib/prices';
import { usePriceSource } from '../../lib/priceSource';
import { englishNameFor, loadSpeciesNames } from '../../lib/speciesNames';
import { supabase } from '../../lib/supabase';
import { cardImageUrl } from '../../lib/tcgdex';
import { colors } from '../../lib/theme';

type WishlistItem = {
  id: string;
  cards: {
    id: string;
    name: string;
    number: string | null;
    catalog_language: string;
    dex_ids: number[] | null;
    image_url: string | null;
    sets: { name: string; name_en: string | null } | null;
  } | null;
};

export default function Wishlist() {
  const { t } = useLanguage();
  const { source: priceSource } = usePriceSource();
  const router = useRouter();
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, CardPrice>>({});
  const [speciesNames, setSpeciesNames] = useState<Record<number, string>>({});
  const loadIdRef = useRef(0);

  const load = useCallback(async () => {
    const loadId = ++loadIdRef.current;
    const { data, error: fetchError } = await fetchAll((from, to) =>
      supabase
        .from('wishlists')
        .select('id, cards(id, name, number, catalog_language, dex_ids, image_url, sets(name, name_en))')
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to)
    );

    if (loadId !== loadIdRef.current) return;
    if (fetchError) {
      setError(t('wishlist.loadError'));
      setLoading(false);
      return;
    }
    const rows = (data as unknown as WishlistItem[]) ?? [];
    setError(null);
    setItems(rows);
    setLoading(false);

    // Names and prices fill in after the list shows.
    const cardIds = rows.flatMap((r) => (r.cards ? [r.cards.id] : []));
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

  // What the whole wishlist would cost at today's prices.
  const total = useMemo(
    () =>
      items.reduce((sum, item) => sum + (item.cards ? (unitValueDkk(prices[item.cards.id], 'normal', priceSource) ?? 0) : 0), 0),
    [items, prices, priceSource]
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const remove = async (id: string) => {
    const { error: deleteError } = await supabase.from('wishlists').delete().eq('id', id);
    if (deleteError) {
      console.error('wishlists delete error:', deleteError);
      setError(t('wishlist.removeError'));
      return;
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {error && <Text style={styles.error}>{error}</Text>}
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={{ gap: 8 }}>
            <Pressable style={styles.huntButton} onPress={() => router.push('/hunt')}>
              <Text style={styles.huntText}>{t('hunt.open')}</Text>
            </Pressable>
            {total > 0 && (
              <Text style={styles.total}>
                {t('wishlist.total')}: {formatDkk(total)}
              </Text>
            )}
          </View>
        }
        renderItem={({ item }) => {
          const enName = englishNameFor(item.cards, speciesNames);
          const unit = item.cards ? unitValueDkk(prices[item.cards.id], 'normal', priceSource) : null;
          return (
          <Pressable
            style={styles.row}
            onPress={() => item.cards && router.push(`/card/${item.cards.id}`)}
          >
            {item.cards?.image_url ? (
              <Image source={{ uri: cardImageUrl(item.cards.image_url, 'low') }} style={styles.thumb} />
            ) : (
              <View style={styles.thumb} />
            )}
            <View style={styles.info}>
              <Text style={styles.name}>{enName ?? item.cards?.name}</Text>
              {enName && <Text style={styles.subName}>{item.cards?.name}</Text>}
              <Text style={styles.meta}>
                {item.cards?.sets?.name_en ?? item.cards?.sets?.name} · #{item.cards?.number}
              </Text>
            </View>
            {unit !== null && <Text style={styles.price}>{formatDkk(unit)}</Text>}
            <Pressable style={styles.removeButton} hitSlop={8} onPress={() => remove(item.id)}>
              <Text style={styles.removeButtonText}>×</Text>
            </Pressable>
          </Pressable>
          );
        }}
        ListEmptyComponent={<Text style={styles.hint}>{t('wishlist.empty')}</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  huntButton: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  huntText: {
    color: colors.primary,
    fontWeight: '700',
  },
  total: {
    color: colors.textMuted,
    marginBottom: 2,
  },
  subName: {
    color: colors.textMuted,
    fontSize: 12,
    fontStyle: 'italic',
  },
  price: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 13,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: 12,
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
    marginBottom: 8,
  },
  list: {
    paddingVertical: 8,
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
    gap: 4,
  },
  name: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  meta: {
    color: colors.textMuted,
    fontSize: 13,
  },
  removeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeButtonText: {
    color: colors.textMuted,
    fontSize: 20,
    lineHeight: 22,
  },
  hint: {
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 32,
  },
});
