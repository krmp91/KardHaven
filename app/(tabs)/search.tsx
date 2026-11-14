import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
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
import { useLanguage } from '../../lib/i18n';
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
  set_tcgdex_id: string;
};

type LangFilter = 'all' | 'en' | 'ja';

const PAGE_SIZE = 20;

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
  const [query, setQuery] = useState('');
  const [langFilter, setLangFilter] = useState<LangFilter>('all');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const loadingMoreRef = useRef(false);

  const runSearch = async (trimmed: string, filter: LangFilter, pageOffset: number) => {
    const { data, error: searchError } = await supabase.rpc('search_cards', {
      search_query: trimmed,
      languages: filter === 'all' ? null : [filter],
      page_limit: PAGE_SIZE,
      page_offset: pageOffset,
    });
    if (searchError) throw searchError;
    return (data as SearchResult[]) ?? [];
  };

  const handleSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;

    setLoading(true);
    setError(null);
    loadingMoreRef.current = false;
    try {
      const cards = await runSearch(trimmed, langFilter, 0);
      setResults(cards);
      setPage(0);
      setHasMore(cards.length === PAGE_SIZE);
    } catch (e) {
      console.error('search_cards error:', e);
      setError(t('search.failed'));
    } finally {
      setLoading(false);
      setSearched(true);
    }
  };

  const handleFilterChange = (filter: LangFilter) => {
    setLangFilter(filter);
    if (query.trim() && searched) {
      setLoading(true);
      setError(null);
      loadingMoreRef.current = false;
      runSearch(query.trim(), filter, 0)
        .then((cards) => {
          setResults(cards);
          setPage(0);
          setHasMore(cards.length === PAGE_SIZE);
        })
        .catch((e) => {
          console.error('search_cards error:', e);
          setError(t('search.failed'));
        })
        .finally(() => setLoading(false));
    }
  };

  const loadMore = async () => {
    if (loadingMoreRef.current || !hasMore || loading) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const cards = await runSearch(query.trim(), langFilter, nextPage * PAGE_SIZE);
      setResults((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...cards.filter((c) => !seen.has(c.id))];
      });
      setPage(nextPage);
      setHasMore(cards.length === PAGE_SIZE);
    } catch (e) {
      console.error('search_cards loadMore error:', e);
      setHasMore(false);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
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
        />
        <Pressable style={styles.searchButton} onPress={handleSearch}>
          <Text style={styles.searchButtonText}>{t('search.button')}</Text>
        </Pressable>
      </View>

      <View style={styles.filterRow}>
        {(['all', 'en', 'ja'] as LangFilter[]).map((f) => (
          <Pressable
            key={f}
            style={[styles.filterChip, langFilter === f && styles.filterChipActive]}
            onPress={() => handleFilterChange(f)}
          >
            <Text style={[styles.filterChipText, langFilter === f && styles.filterChipTextActive]}>
              {f === 'all' ? 'All' : f.toUpperCase()}
            </Text>
          </Pressable>
        ))}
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
              <Text style={styles.resultName}>{item.name}</Text>
              {item.name_en && item.name_en !== item.name && (
                <Text style={styles.resultNameEn}>{item.name_en}</Text>
              )}
              <Text style={styles.resultMeta}>
                {item.set_name} · #{item.number}
              </Text>
            </View>
            <Text style={styles.langBadge}>{item.catalog_language.toUpperCase()}</Text>
          </Pressable>
        )}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} /> : null}
        ListEmptyComponent={
          !loading ? (
            <Text style={styles.hint}>{searched ? t('search.noResults') : t('search.prompt')}</Text>
          ) : null
        }
      />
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
  searchButton: {
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  searchButtonText: {
    color: colors.onAccent,
    fontWeight: '700',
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
});
