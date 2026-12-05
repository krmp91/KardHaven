import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SetList } from '../../components/SetList';
import { useAuth } from '../../lib/AuthProvider';
import { CARD_CONDITIONS, CardCondition, CardFinish } from '../../lib/catalog';
import { useLanguage } from '../../lib/i18n';
import { CardSet, setLabel } from '../../lib/sets';
import { supabase } from '../../lib/supabase';
import { cardImageUrl } from '../../lib/tcgdex';
import { colors } from '../../lib/theme';

type SearchResult = {
  id: string;
  tcgdex_id: string;
  catalog_language: string;
  name: string;
  name_en: string | null;
  number: string | null;
  image_url: string | null;
  category: string | null;
  set_name: string;
  set_name_en: string | null;
  set_tcgdex_id: string;
};

type LangFilter = 'all' | 'en' | 'ja';
// Everything that narrows a search besides the text.
type Filters = { lang: LangFilter; set: CardSet | null };

const PAGE_SIZE = 50;
// Search as you type: how long typing must pause, and how many letters are needed.
const SEARCH_PAUSE_MS = 400;
const MIN_SEARCH_CHARS = 2;
// Card ids per owned-count request, keeping the request URL short.
const OWNED_BATCH = 50;

function ResultThumb({ image }: { image?: string | null }) {
  const [failed, setFailed] = useState(false);

  if (!image || failed) {
    return <View style={styles.thumb} />;
  }

  return (
    <Image
      source={{ uri: cardImageUrl(image, 'low') }}
      style={styles.thumb}
      onError={() => setFailed(true)}
    />
  );
}

export default function Search() {
  const router = useRouter();
  const { t } = useLanguage();
  const { session } = useAuth();
  // Android draws its navigation bar on top of the app, so the sheet needs the inset.
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [langFilter, setLangFilter] = useState<LangFilter>('all');
  const [setFilter, setSetFilter] = useState<CardSet | null>(null);
  const [pickingSet, setPickingSet] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const loadingMoreRef = useRef(false);
  // The text and filter the shown results belong to. Paging uses these, not the
  // live text box, so editing the box without searching doesn't mix in other results.
  const activeSearchRef = useRef<{ text: string; filter: Filters } | null>(null);
  // Bumped on every new search, so a slow response for an older search is dropped.
  const searchIdRef = useRef(0);
  // card id -> how many copies the user owns, shown as a badge on each result.
  const [owned, setOwned] = useState<Record<string, number>>({});
  const resultsRef = useRef<SearchResult[]>([]);
  resultsRef.current = results;
  const [adding, setAdding] = useState<SearchResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [addError, setAddError] = useState(false);
  // Quick add's variant; TCGdex isn't asked which ones exist, so the common three are offered.
  const [quickFinish, setQuickFinish] = useState<CardFinish>('normal');

  // Owned counts are fetched for the cards on screen only (in small batches), so the
  // badge stays right no matter how large the collection is.
  const loadOwned = useCallback(async (cardIds: string[], replace: boolean) => {
    const counts: Record<string, number> = {};
    for (const id of cardIds) counts[id] = 0;
    for (let i = 0; i < cardIds.length; i += OWNED_BATCH) {
      const { data, error: ownedError } = await supabase
        .from('collection_items')
        .select('card_id, quantity')
        .in('card_id', cardIds.slice(i, i + OWNED_BATCH));
      if (ownedError) {
        console.error('collection_items owned counts error:', ownedError);
        return;
      }
      for (const row of data ?? []) {
        counts[row.card_id] = (counts[row.card_id] ?? 0) + row.quantity;
      }
    }
    setOwned((prev) => (replace ? counts : { ...prev, ...counts }));
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Coming back from a card page: refresh the badges for the results on screen.
      const ids = resultsRef.current.map((c) => c.id);
      if (ids.length > 0) loadOwned(ids, true);
    }, [loadOwned])
  );

  const quickAdd = async (condition: CardCondition | null) => {
    if (!adding || !session) return;
    setSaving(true);
    setAddError(false);
    const { error: insertError } = await supabase.from('collection_items').insert({
      user_id: session.user.id,
      card_id: adding.id,
      quantity: 1,
      variant: quickFinish,
      condition,
      language: adding.catalog_language.toUpperCase(),
    });
    setSaving(false);
    if (insertError) {
      console.error('collection_items quick add error:', insertError);
      setAddError(true);
      return;
    }
    setOwned((prev) => ({ ...prev, [adding.id]: (prev[adding.id] ?? 0) + 1 }));
    setAdding(null);
  };

  const runSearch = async (trimmed: string, filter: Filters, pageOffset: number) => {
    const { data, error: searchError } = await supabase.rpc('search_cards', {
      search_query: trimmed,
      languages: filter.lang === 'all' ? null : [filter.lang],
      page_limit: PAGE_SIZE,
      page_offset: pageOffset,
      ...(filter.set ? { set_filter: filter.set.id } : {}),
    });
    if (searchError) throw searchError;
    return (data as SearchResult[]) ?? [];
  };

  const startSearch = async (text: string, filter: Filters) => {
    const searchId = ++searchIdRef.current;
    activeSearchRef.current = { text, filter };
    setLoading(true);
    setError(null);
    setHasMore(false);
    loadingMoreRef.current = false;
    setLoadingMore(false);
    try {
      const cards = await runSearch(text, filter, 0);
      if (searchId !== searchIdRef.current) return;
      setResults(cards);
      setPage(0);
      setHasMore(cards.length === PAGE_SIZE);
      loadOwned(
        cards.map((c) => c.id),
        true
      );
    } catch (e) {
      if (searchId !== searchIdRef.current) return;
      console.error('search_cards error:', e);
      setError(t('search.failed'));
    } finally {
      if (searchId === searchIdRef.current) {
        setLoading(false);
        setSearched(true);
      }
    }
  };

  const isActiveSearch = (text: string, filter: Filters) =>
    activeSearchRef.current?.text === text &&
    activeSearchRef.current?.filter.lang === filter.lang &&
    activeSearchRef.current?.filter.set?.id === filter.set?.id;

  const filters: Filters = { lang: langFilter, set: setFilter };

  // Enter on the keyboard searches right away, without waiting for the pause.
  const handleSearch = () => {
    const trimmed = query.trim();
    if (!trimmed || isActiveSearch(trimmed, filters)) return;
    startSearch(trimmed, filters);
  };

  // Search as you type: wait until typing pauses, and only from MIN_SEARCH_CHARS
  // letters, so "charizard" sends one or two searches, not one per letter.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      // Box cleared: drop the results and any search still on its way.
      searchIdRef.current++;
      activeSearchRef.current = null;
      setResults([]);
      setHasMore(false);
      setLoading(false);
      setLoadingMore(false);
      setError(null);
      setSearched(false);
      return;
    }
    if (trimmed.length < MIN_SEARCH_CHARS) return;
    const timer = setTimeout(() => {
      if (!isActiveSearch(trimmed, filters)) startSearch(trimmed, filters);
    }, SEARCH_PAUSE_MS);
    return () => clearTimeout(timer);
    // Only typing starts a search here; the filter chips re-run it themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Re-run the search the results came from, with the new filters.
  const applyFilters = (next: Filters) => {
    setLangFilter(next.lang);
    setSetFilter(next.set);
    // Also while a search is still loading, so its results match the chips.
    if (activeSearchRef.current) {
      startSearch(activeSearchRef.current.text, next);
    }
  };

  const handleFilterChange = (lang: LangFilter) => {
    // A set only exists in one language, so switching language away from it clears it.
    const set = setFilter && lang !== 'all' && setFilter.catalog_language !== lang ? null : setFilter;
    applyFilters({ lang, set });
  };

  const loadMore = async () => {
    const active = activeSearchRef.current;
    if (!active || loadingMoreRef.current || !hasMore || loading) return;
    const searchId = searchIdRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const cards = await runSearch(active.text, active.filter, nextPage * PAGE_SIZE);
      if (searchId !== searchIdRef.current) return;
      setResults((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...cards.filter((c) => !seen.has(c.id))];
      });
      setPage(nextPage);
      setHasMore(cards.length === PAGE_SIZE);
      loadOwned(
        cards.map((c) => c.id),
        false
      );
    } catch (e) {
      if (searchId !== searchIdRef.current) return;
      console.error('search_cards loadMore error:', e);
      setHasMore(false);
    } finally {
      if (searchId === searchIdRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.searchRow}>
        <TextInput
          style={[styles.input, styles.nameInput]}
          placeholder={t('search.placeholder')}
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={handleSearch}
          returnKeyType="search"
          clearButtonMode="while-editing"
          autoCorrect={false}
        />
      </View>

      <View style={styles.filterRow}>
        {(['all', 'en', 'ja'] as LangFilter[]).map((f) => (
          <Pressable
            key={f}
            style={[styles.filterChip, langFilter === f && styles.filterChipActive]}
            onPress={() => handleFilterChange(f)}
          >
            <Text style={[styles.filterChipText, langFilter === f && styles.filterChipTextActive]}>
              {f === 'all' ? t('search.all') : f.toUpperCase()}
            </Text>
          </Pressable>
        ))}
        <Pressable
          style={[styles.filterChip, styles.setChip, setFilter && styles.filterChipActive]}
          onPress={() => setPickingSet(true)}
        >
          <Text
            style={[styles.filterChipText, setFilter && styles.filterChipTextActive]}
            numberOfLines={1}
          >
            {setFilter ? setLabel(setFilter) : t('search.anySet')} ▾
          </Text>
        </Pressable>
        {setFilter && (
          <Pressable style={styles.filterChip} hitSlop={6} onPress={() => applyFilters({ lang: langFilter, set: null })}>
            <Text style={styles.filterChipText}>✕</Text>
          </Pressable>
        )}
      </View>

      {loading && <ActivityIndicator color={colors.primary} style={styles.loading} />}
      {error && <Text style={styles.error}>{error}</Text>}

      <FlatList
        data={results}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        onEndReachedThreshold={0.4}
        onEndReached={loadMore}
        renderItem={({ item }) => (
          <Pressable style={styles.resultRow} onPress={() => router.push(`/card/${item.id}`)}>
            <ResultThumb image={item.image_url} />
            <View style={styles.resultInfo}>
              {/* Non-English cards lead with the English Pokémon name and card number,
                  so they can be identified without reading the card's own language.
                  Japanese cards print the set code (e.g. "SM11a") next to the number. */}
              {item.catalog_language !== 'en' && item.name_en ? (
                <>
                  <Text style={styles.resultName}>
                    {item.name_en} · {item.set_tcgdex_id} ({item.number})
                  </Text>
                  <Text style={styles.resultNameEn}>{item.name}</Text>
                </>
              ) : (
                <>
                  <Text style={styles.resultName}>{item.name}</Text>
                  {item.name_en && item.name_en !== item.name && (
                    <Text style={styles.resultNameEn}>{item.name_en}</Text>
                  )}
                </>
              )}
              <Text style={styles.resultMeta}>
                {item.set_name_en ?? item.set_name} · #{item.number}
              </Text>
            </View>
            <Text style={styles.langBadge}>{item.catalog_language.toUpperCase()}</Text>
            {owned[item.id] ? <Text style={styles.ownedBadge}>×{owned[item.id]}</Text> : null}
            <Pressable
              style={styles.addButton}
              hitSlop={8}
              onPress={() => {
                setAddError(false);
                setQuickFinish('normal');
                setAdding(item);
              }}
            >
              <Text style={styles.addButtonText}>+</Text>
            </Pressable>
          </Pressable>
        )}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} /> : undefined}
        ListEmptyComponent={
          !loading ? (
            <View>
              <Text style={styles.hint}>
                {searched ? t('search.noResults') : setFilter ? t('search.promptInSet') : t('search.prompt')}
              </Text>
              {!searched && (
                <Pressable
                  style={styles.browseButton}
                  onPress={() => (setFilter ? router.push(`/set/${setFilter.id}`) : router.push('/sets'))}
                >
                  <Text style={styles.browseButtonText}>
                    {setFilter ? `${t('search.showWholeSet')} ${setLabel(setFilter)}` : t('search.browseSets')}
                  </Text>
                </Pressable>
              )}
            </View>
          ) : undefined
        }
      />

      <Modal visible={pickingSet} animationType="slide" onRequestClose={() => setPickingSet(false)}>
        <View style={[styles.pickerScreen, { paddingTop: 12 + insets.top, paddingBottom: insets.bottom }]}>
          <SetList
            language={langFilter === 'all' ? null : langFilter}
            onSelect={(set) => {
              setPickingSet(false);
              applyFilters({ lang: langFilter, set });
            }}
            header={
              <View style={styles.pickerHeader}>
                <Text style={styles.sheetTitle}>{t('search.pickSet')}</Text>
                <Pressable hitSlop={10} onPress={() => setPickingSet(false)}>
                  <Text style={styles.pickerClose}>{t('search.close')}</Text>
                </Pressable>
              </View>
            }
          />
        </View>
      </Modal>

      <Modal
        visible={adding !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setAdding(null)}
      >
        <Pressable style={styles.backdrop} onPress={() => setAdding(null)}>
          <Pressable
            style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}
            onPress={() => {}}
          >
            <Text style={styles.sheetTitle}>
              {adding && adding.catalog_language !== 'en' && adding.name_en
                ? `${adding.name_en} · ${adding.name}`
                : adding?.name}
            </Text>
            <Text style={styles.resultMeta}>
              {adding?.set_name_en ?? adding?.set_name} · #{adding?.number}
            </Text>
            <Text style={styles.sheetLabel}>{t('card.variantLabel')}</Text>
            <View style={styles.conditionRow}>
              {(['normal', 'holo', 'reverse_holo'] as CardFinish[]).map((f) => (
                <Pressable
                  key={f}
                  style={[styles.finishChip, quickFinish === f && styles.finishChipActive]}
                  disabled={saving}
                  onPress={() => setQuickFinish(f)}
                >
                  <Text style={[styles.finishChipText, quickFinish === f && styles.finishChipTextActive]}>
                    {t(`finish.${f}`)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.sheetLabel}>{t('search.quickAddCondition')}</Text>
            <View style={styles.conditionRow}>
              {CARD_CONDITIONS.map((c) => (
                <Pressable
                  key={c}
                  style={styles.conditionChip}
                  disabled={saving}
                  onPress={() => quickAdd(c)}
                >
                  <Text style={styles.conditionChipText}>{c}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={styles.skipButton} disabled={saving} onPress={() => quickAdd(null)}>
              <Text style={styles.skipButtonText}>{t('search.quickAddSkip')}</Text>
            </Pressable>
            {saving && <ActivityIndicator color={colors.primary} style={styles.loading} />}
            {addError && <Text style={styles.error}>{t('card.addError')}</Text>}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: 12,
    paddingHorizontal: 16,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  nameInput: {
    flex: 1,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  filterChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipText: {
    color: colors.textMuted,
    fontSize: 13,
  },
  filterChipTextActive: {
    color: colors.onAccent,
    fontWeight: '700',
  },
  setChip: {
    flexShrink: 1,
  },
  browseButton: {
    alignSelf: 'center',
    marginTop: 16,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  browseButtonText: {
    color: colors.primary,
    fontWeight: '700',
  },
  pickerScreen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 16,
  },
  pickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  pickerClose: {
    color: colors.primary,
    fontWeight: '700',
  },
  loading: {
    marginTop: 16,
  },
  error: {
    color: colors.warning,
    marginTop: 12,
    textAlign: 'center',
  },
  hint: {
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 32,
  },
  list: {
    paddingVertical: 16,
    gap: 10,
  },
  resultRow: {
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
  resultInfo: {
    flex: 1,
    gap: 2,
  },
  resultName: {
    color: colors.text,
    fontSize: 15,
  },
  resultNameEn: {
    color: colors.textMuted,
    fontSize: 12,
    fontStyle: 'italic',
  },
  resultMeta: {
    color: colors.textMuted,
    fontSize: 12,
  },
  langBadge: {
    color: colors.text,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontSize: 11,
    fontWeight: '700',
  },
  ownedBadge: {
    color: colors.onAccent,
    backgroundColor: colors.success,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontSize: 11,
    fontWeight: '700',
    overflow: 'hidden',
  },
  addButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: {
    color: colors.onAccent,
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 20,
    gap: 6,
  },
  sheetTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  sheetLabel: {
    color: colors.text,
    marginTop: 14,
  },
  conditionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  finishChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  finishChipActive: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
  finishChipText: {
    color: colors.text,
  },
  finishChipTextActive: {
    color: colors.onAccent,
    fontWeight: '700',
  },
  conditionChip: {
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  conditionChipText: {
    color: colors.onAccent,
    fontWeight: '700',
  },
  skipButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  skipButtonText: {
    color: colors.text,
  },
});
