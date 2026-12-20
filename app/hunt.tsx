import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { fetchAll } from '../lib/fetchAll';
import { useLanguage } from '../lib/i18n';
import { CardPrice, formatDkk, loadPrices, priceInfo, refreshStalePrices } from '../lib/prices';
import { CardSet, loadSets, POCKET_SERIES, setMatches } from '../lib/sets';
import { supabase } from '../lib/supabase';
import { cardImageUrl } from '../lib/tcgdex';
import { colors } from '../lib/theme';

// Bulk hunt: every English card of one Pokémon and/or one set or series with one rarity, at or under a price,
// marked with whether it's already in the collection. Made for standing at a bulk box.

// 'all' leaves the rarity out of the search.
const RARITIES = ['all', 'Common', 'Uncommon', 'Rare'] as const;
const DEFAULT_MAX_DKK = 85; // about 13 US dollars
// Card ids per request, keeping the request URL short.
const ID_BATCH = 100;

type HuntCard = {
  id: string;
  name: string;
  number: string | null;
  image_url: string | null;
  sets: { name: string; name_en: string | null; series: string | null; release_date: string | null; card_count: number | null } | null;
};

type Show = 'all' | 'missing' | 'owned';
type Sort = 'price' | 'year';

export default function Hunt() {
  const { t } = useLanguage();
  const router = useRouter();
  const [pokemon, setPokemon] = useState('Pikachu');
  const [setText, setSetText] = useState('');
  const setsRef = useRef<CardSet[] | null>(null);
  const [rarity, setRarity] = useState<string>('Common');
  const [maxText, setMaxText] = useState(String(DEFAULT_MAX_DKK));
  const [show, setShow] = useState<Show>('all');
  const [sort, setSort] = useState<Sort>('price');
  const [cards, setCards] = useState<HuntCard[] | null>(null);
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [prices, setPrices] = useState<Record<string, CardPrice>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const runIdRef = useRef(0);

  const loadOwned = useCallback(async (ids: string[]) => {
    const have = new Set<string>();
    for (let i = 0; i < ids.length; i += ID_BATCH) {
      const { data, error: ownErr } = await supabase
        .from('collection_items')
        .select('card_id')
        .in('card_id', ids.slice(i, i + ID_BATCH));
      if (ownErr) throw ownErr;
      for (const row of data ?? []) have.add(row.card_id as string);
    }
    return have;
  }, []);

  const run = async () => {
    const runId = ++runIdRef.current;
    const name = pokemon.trim();
    const setQuery = setText.trim();
    if (!name && !setQuery) {
      setError(t('hunt.needSomething'));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      // The Pokémon's dex number, so every card of it is found whatever the card's name ("Lt. Surge's Pikachu").
      let dexId: number | undefined;
      if (name) {
        const { data: species, error: spErr } = await supabase
          .from('species')
          .select('dex_id')
          .ilike('name_en', name.replace(/[\\%_]/g, (c) => '\\' + c))
          .limit(1);
        if (spErr) throw spErr;
        dexId = species?.[0]?.dex_id as number | undefined;
        if (dexId === undefined) {
          if (runId !== runIdRef.current) return;
          setCards([]);
          setError(t('hunt.noPokemon'));
          return;
        }
      }
      // Sets whose name, series or code matches the typed text ("hidden fates", "sword & shield", "sm115").
      let setIds: string[] | null = null;
      if (setQuery) {
        if (!setsRef.current) {
          const { data: sets, error: setErr } = await loadSets();
          if (setErr) throw setErr;
          setsRef.current = sets;
        }
        setIds = setsRef.current.filter((st) => st.catalog_language === 'en' && setMatches(st, setQuery)).map((st) => st.id);
        if (setIds.length === 0) {
          if (runId !== runIdRef.current) return;
          setCards([]);
          setError(t('hunt.noSet'));
          return;
        }
      }
      const query = (ids: string[] | null) =>
        fetchAll((from, to) => {
          let q = supabase
            .from('cards')
            .select('id, name, number, image_url, sets(name, name_en, series, release_date, card_count)')
            .eq('catalog_language', 'en');
          if (rarity !== 'all') q = q.eq('rarity', rarity);
          if (dexId !== undefined) q = q.contains('dex_ids', [dexId]);
          if (ids) q = q.in('set_id', ids);
          return q.order('id').range(from, to);
        });
      const found: HuntCard[] = [];
      // A few set ids per request, keeping the request URL short.
      const chunks = setIds ? Array.from({ length: Math.ceil(setIds.length / 50) }, (_, i) => setIds!.slice(i * 50, i * 50 + 50)) : [null];
      for (const chunk of chunks) {
        const { data, error: cardErr } = await query(chunk);
        if (cardErr) throw cardErr;
        found.push(...((data as unknown as HuntCard[]) ?? []));
      }
      const rows = found.filter((c) => c.sets?.series !== POCKET_SERIES);
      const ids = rows.map((c) => c.id);
      const [have, known] = await Promise.all([loadOwned(ids), loadPrices(ids)]);
      if (runId !== runIdRef.current) return;
      setCards(rows);
      setOwned(have);
      setPrices(known);
      setLoading(false);
      // Missing or old prices fill in afterwards.
      if (await refreshStalePrices(ids, known)) {
        const updated = await loadPrices(ids);
        if (runId === runIdRef.current) setPrices(updated);
      }
    } catch (e) {
      console.warn('hunt failed:', e);
      if (runId === runIdRef.current) setError(t('hunt.loadError'));
    } finally {
      if (runId === runIdRef.current) setLoading(false);
    }
  };

  // Back from a card you just added: update what you have.
  useFocusEffect(
    useCallback(() => {
      if (!cards?.length) return;
      loadOwned(cards.map((c) => c.id))
        .then(setOwned)
        .catch(() => {});
    }, [cards, loadOwned])
  );

  const maxDkk = Number(maxText.replace(',', '.'));
  const limit = Number.isFinite(maxDkk) && maxDkk > 0 ? maxDkk : Infinity;

  // The cheapest of the two markets, as in a bulk box you pay what someone will sell for.
  const cheapest = useCallback(
    (id: string) => {
      const info = priceInfo(prices[id], 'normal');
      const vals = [info.cardmarket, info.tcgplayer].filter((v): v is number => v !== null);
      return { value: vals.length ? Math.min(...vals) : null, info };
    },
    [prices]
  );

  const inBudget = useMemo(
    () => (cards ?? []).filter((c) => {
      const v = cheapest(c.id).value;
      return v === null || v <= limit;
    }),
    [cards, cheapest, limit]
  );

  const shown = useMemo(() => {
    const rows = inBudget.filter((c) => show === 'all' || (show === 'owned') === owned.has(c.id));
    const year = (c: HuntCard) => c.sets?.release_date ?? '9999';
    return rows.sort((a, b) => {
      if (sort === 'year') return year(a).localeCompare(year(b)) || (a.sets?.name ?? '').localeCompare(b.sets?.name ?? '');
      const pa = cheapest(a.id).value ?? Infinity;
      const pb = cheapest(b.id).value ?? Infinity;
      return pa - pb;
    });
  }, [inBudget, show, sort, owned, cheapest]);

  const missing = inBudget.filter((c) => !owned.has(c.id));
  const restCost = missing.reduce((s, c) => s + (cheapest(c.id).value ?? 0), 0);
  const tooExpensive = (cards?.length ?? 0) - inBudget.length;

  const chip = (active: boolean, label: string, onPress: () => void) => (
    <Pressable key={label} style={[styles.chip, active && styles.chipActive]} onPress={onPress}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );

  const header = (
    <View style={styles.header}>
      <View style={styles.row}>
        <TextInput
          style={[styles.input, styles.grow]}
          value={pokemon}
          onChangeText={setPokemon}
          placeholder={t('hunt.pokemon')}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={run}
        />
        <TextInput
          style={[styles.input, styles.max]}
          value={maxText}
          onChangeText={setMaxText}
          keyboardType="decimal-pad"
          placeholder={t('hunt.maxPrice')}
          placeholderTextColor={colors.textMuted}
        />
        <Text style={styles.unit}>kr.</Text>
      </View>
      <TextInput
        style={styles.input}
        value={setText}
        onChangeText={setSetText}
        placeholder={t('hunt.setOrSeries')}
        placeholderTextColor={colors.textMuted}
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={run}
      />
      <View style={styles.row}>
        {RARITIES.map((r) => chip(rarity === r, r === 'all' ? t('hunt.allRarities') : r, () => setRarity(r)))}
        <Pressable style={styles.findButton} onPress={run} disabled={loading}>
          <Text style={styles.findText}>{t('hunt.find')}</Text>
        </Pressable>
      </View>
      {cards && cards.length > 0 && (
        <>
          <View style={styles.stats}>
            <View style={styles.stat}>
              <Text style={styles.statNum}>{inBudget.length - missing.length}</Text>
              <Text style={styles.statLabel}>{t('hunt.have')}</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statNum}>{missing.length}</Text>
              <Text style={styles.statLabel}>{t('hunt.missing')}</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statNum}>{Math.round(restCost)} kr.</Text>
              <Text style={styles.statLabel}>{t('hunt.restCost')}</Text>
            </View>
          </View>
          <View style={styles.row}>
            {chip(show === 'all', t('hunt.showAll'), () => setShow('all'))}
            {chip(show === 'missing', t('hunt.missing'), () => setShow('missing'))}
            {chip(show === 'owned', t('hunt.have'), () => setShow('owned'))}
            <View style={styles.grow} />
            {chip(sort === 'price', t('hunt.byPrice'), () => setSort('price'))}
            {chip(sort === 'year', t('hunt.byYear'), () => setSort('year'))}
          </View>
          {tooExpensive > 0 && (
            <Text style={styles.hint}>{t('hunt.overBudget').replace('{n}', String(tooExpensive))}</Text>
          )}
        </>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
      {loading && <ActivityIndicator color={colors.primary} style={{ marginTop: 12 }} />}
    </View>
  );

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('hunt.title') }} />
      <FlatList
        data={loading ? [] : shown}
        keyExtractor={(c) => c.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          !loading && cards ? <Text style={styles.hint}>{t('hunt.none')}</Text> : !loading ? <Text style={styles.hint}>{t('hunt.intro')}</Text> : undefined
        }
        renderItem={({ item }) => {
          const have = owned.has(item.id);
          const { value, info } = cheapest(item.id);
          const year = item.sets?.release_date?.slice(0, 4);
          const total = item.sets?.card_count;
          return (
            <Pressable style={[styles.card, have && styles.cardOwned]} onPress={() => router.push(`/card/${item.id}`)}>
              {item.image_url ? (
                <Image source={{ uri: cardImageUrl(item.image_url, 'low') }} style={styles.thumb} />
              ) : (
                <View style={styles.thumb} />
              )}
              <View style={styles.info}>
                {pokemon.trim() ? (
                  <>
                    <Text style={styles.setName}>{item.sets?.name_en ?? item.sets?.name}</Text>
                    {item.name !== pokemon.trim() && <Text style={styles.meta}>{item.name}</Text>}
                  </>
                ) : (
                  <>
                    <Text style={styles.setName}>{item.name}</Text>
                    <Text style={styles.meta}>{item.sets?.name_en ?? item.sets?.name}</Text>
                  </>
                )}
                <Text style={styles.meta}>
                  {[year, `#${item.number}${total ? '/' + total : ''}`].filter(Boolean).join(' · ')}
                </Text>
                {have && <Text style={styles.ownedTag}>✓ {t('hunt.inCollection')}</Text>}
              </View>
              <View style={styles.priceCol}>
                <Text style={styles.price}>{value !== null ? formatDkk(value) : '–'}</Text>
                {info.disagree && <Text style={styles.warn}>{t('hunt.disagree')}</Text>}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: 16, paddingBottom: 32, gap: 8 },
  header: { gap: 10, paddingTop: 12, paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  grow: { flex: 1 },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  max: { width: 72, textAlign: 'right' },
  unit: { color: colors.textMuted },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: 13 },
  chipTextActive: { color: colors.onAccent, fontWeight: '700' },
  findButton: {
    marginLeft: 'auto',
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  findText: { color: colors.onAccent, fontWeight: '700' },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: 10, padding: 10 },
  statNum: { color: colors.primary, fontSize: 20, fontWeight: '800' },
  statLabel: { color: colors.textMuted, fontSize: 12 },
  hint: { color: colors.textMuted, fontSize: 13, textAlign: 'center', marginTop: 8 },
  error: { color: colors.warning, textAlign: 'center' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 8,
  },
  cardOwned: { opacity: 0.5 },
  thumb: { width: 80, height: 111, borderRadius: 5, backgroundColor: colors.border },
  info: { flex: 1, gap: 2 },
  setName: { color: colors.text, fontWeight: '700', fontSize: 16 },
  meta: { color: colors.textMuted, fontSize: 12 },
  ownedTag: { color: colors.success, fontSize: 12, fontWeight: '700' },
  priceCol: { alignItems: 'flex-end' },
  price: { color: colors.text, fontWeight: '700', fontSize: 14 },
  warn: { color: colors.warning, fontSize: 11 },
});
