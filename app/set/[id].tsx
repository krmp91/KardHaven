import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { fetchAll } from '../../lib/fetchAll';
import { useLanguage } from '../../lib/i18n';
import { CardSet, compareCardNumbers, setLabel } from '../../lib/sets';
import { englishNameFor, loadSpeciesNames } from '../../lib/speciesNames';
import { supabase } from '../../lib/supabase';
import { cardImageUrl } from '../../lib/tcgdex';
import { colors } from '../../lib/theme';

// One set: every card in collector-number order, with how many of them you own.

type SetCard = {
  id: string;
  name: string;
  number: string | null;
  image_url: string | null;
  catalog_language: string;
  dex_ids: number[] | null;
};

const COLUMNS = 3;

function CardTile({ card, owned, label, onPress }: { card: SetCard; owned: number; label: string; onPress: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <Pressable style={styles.tile} onPress={onPress}>
      {card.image_url && !failed ? (
        <Image
          source={{ uri: cardImageUrl(card.image_url, 'low') }}
          style={[styles.tileImage, owned === 0 && styles.notOwned]}
          onError={() => setFailed(true)}
        />
      ) : (
        <View style={[styles.tileImage, styles.noImage]}>
          <Text style={styles.noImageText} numberOfLines={3}>
            {label}
          </Text>
        </View>
      )}
      <View style={styles.tileFooter}>
        <Text style={styles.tileNumber}>#{card.number}</Text>
        {owned > 0 && <Text style={styles.ownedBadge}>×{owned}</Text>}
      </View>
    </Pressable>
  );
}

export default function SetPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useLanguage();
  const [set, setSet] = useState<CardSet | null>(null);
  const [cards, setCards] = useState<SetCard[]>([]);
  const [names, setNames] = useState<Record<number, string>>({});
  const [owned, setOwned] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [setResult, cardResult] = await Promise.all([
        supabase
          .from('sets')
          .select('id, tcgdex_id, catalog_language, name, name_en, series, release_date, card_count, logo_url')
          .eq('id', id)
          .single(),
        fetchAll<SetCard>((from, to) =>
          supabase
            .from('cards')
            .select('id, name, number, image_url, catalog_language, dex_ids')
            .eq('set_id', id)
            .order('id')
            .range(from, to) as unknown as PromiseLike<{ data: SetCard[] | null; error: unknown }>
        ),
      ]);
      if (cancelled) return;
      if (setResult.error || cardResult.error) {
        console.error('set page load error:', setResult.error ?? cardResult.error);
        setError(true);
        setLoading(false);
        return;
      }
      const sorted = [...cardResult.data].sort((a, b) => compareCardNumbers(a.number, b.number));
      setSet(setResult.data as CardSet);
      setCards(sorted);
      setLoading(false);
      if (setResult.data.catalog_language !== 'en') {
        const n = await loadSpeciesNames(sorted.map((c) => c.dex_ids?.[0]));
        if (!cancelled) setNames(n);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Your copies of this set's cards; refreshed when coming back from a card page.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      fetchAll<{ card_id: string; quantity: number }>((from, to) =>
        supabase
          .from('collection_items')
          .select('card_id, quantity, cards!inner(set_id)')
          .eq('cards.set_id', id)
          .order('id')
          .range(from, to) as unknown as PromiseLike<{ data: { card_id: string; quantity: number }[] | null; error: unknown }>
      ).then(({ data, error: ownedError }) => {
        if (cancelled) return;
        if (ownedError) {
          console.error('set owned counts error:', ownedError);
          return;
        }
        const counts: Record<string, number> = {};
        for (const row of data) counts[row.card_id] = (counts[row.card_id] ?? 0) + row.quantity;
        setOwned(counts);
      });
      return () => {
        cancelled = true;
      };
    }, [id])
  );

  const ownedDistinct = useMemo(() => cards.filter((c) => (owned[c.id] ?? 0) > 0).length, [cards, owned]);
  const shown = onlyMissing ? cards.filter((c) => !owned[c.id]) : cards;

  if (loading) {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ title: '' }} />
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (error || !set) {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ title: '' }} />
        <Text style={styles.error}>{t('sets.loadError')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: setLabel(set) }} />
      <FlatList
        data={shown}
        keyExtractor={(c) => c.id}
        numColumns={COLUMNS}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.grid}
        initialNumToRender={18}
        ListHeaderComponent={
          <View style={styles.header}>
            {set.name_en && set.name_en !== set.name ? <Text style={styles.muted}>{set.name}</Text> : null}
            <Text style={styles.muted}>
              {[set.series, set.release_date?.slice(0, 4), set.catalog_language.toUpperCase()].filter(Boolean).join(' · ')}
            </Text>
            <Text style={styles.progress}>
              {t('sets.youHave')} {ownedDistinct} / {cards.length}
            </Text>
            <View style={styles.chipRow}>
              {[false, true].map((m) => (
                <Pressable
                  key={String(m)}
                  style={[styles.chip, onlyMissing === m && styles.chipActive]}
                  onPress={() => setOnlyMissing(m)}
                >
                  <Text style={[styles.chipText, onlyMissing === m && styles.chipTextActive]}>
                    {t(m ? 'sets.missing' : 'sets.allCards')}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <CardTile
            card={item}
            owned={owned[item.id] ?? 0}
            label={englishNameFor(item, names) ?? item.name}
            onPress={() => router.push(`/card/${item.id}`)}
          />
        )}
        ListEmptyComponent={<Text style={styles.hint}>{t(onlyMissing ? 'sets.allOwned' : 'sets.noCards')}</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  error: {
    color: colors.warning,
    textAlign: 'center',
  },
  header: {
    gap: 6,
    marginBottom: 12,
  },
  muted: {
    color: colors.textMuted,
  },
  progress: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: 16,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 6,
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
  grid: {
    padding: 12,
    gap: 10,
  },
  gridRow: {
    gap: 10,
  },
  tile: {
    flex: 1 / COLUMNS,
    gap: 4,
  },
  tileImage: {
    width: '100%',
    aspectRatio: 5 / 7,
    borderRadius: 6,
  },
  // Cards you don't own yet are dimmed, like an empty pocket in a binder.
  notOwned: {
    opacity: 0.45,
  },
  noImage: {
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  noImageText: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
  },
  tileFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tileNumber: {
    color: colors.textMuted,
    fontSize: 12,
  },
  ownedBadge: {
    color: colors.onAccent,
    backgroundColor: colors.success,
    borderRadius: 8,
    paddingHorizontal: 5,
    fontSize: 11,
    fontWeight: '700',
    overflow: 'hidden',
  },
  hint: {
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 32,
  },
});
