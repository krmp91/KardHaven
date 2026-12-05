import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLanguage } from '../lib/i18n';
import { CardSet, loadSets, setLabel, setMatches } from '../lib/sets';
import { colors } from '../lib/theme';

// A searchable list of card sets, newest first. Used to browse sets and to pick a
// set as a search filter.

/** TCGdex set logos are stored without a file ending. */
function logoUrl(url: string | null) {
  if (!url) return undefined;
  return /\.(png|webp|jpg)$/.test(url) ? url : `${url}.png`;
}

function SetLogo({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  const uri = logoUrl(url);
  if (!uri || failed) return <View style={styles.logo} />;
  return <Image source={{ uri }} style={styles.logo} resizeMode="contain" onError={() => setFailed(true)} />;
}

export function SetList({
  onSelect,
  language,
  header,
}: {
  onSelect: (set: CardSet) => void;
  /** 'en' or 'ja' shows only that language's sets; null shows all. */
  language?: string | null;
  header?: React.ReactElement;
}) {
  const { t } = useLanguage();
  const [sets, setSets] = useState<CardSet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [text, setText] = useState('');

  useEffect(() => {
    let cancelled = false;
    loadSets().then(({ data, error: loadError }) => {
      if (cancelled) return;
      if (loadError) console.error('sets load error:', loadError);
      setError(!!loadError);
      setSets(data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const shown = useMemo(
    () => sets.filter((s) => (!language || s.catalog_language === language) && setMatches(s, text)),
    [sets, language, text]
  );

  return (
    <View style={styles.container}>
      {header}
      <TextInput
        style={styles.input}
        placeholder={t('sets.searchPlaceholder')}
        placeholderTextColor={colors.textMuted}
        value={text}
        onChangeText={setText}
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
      {loading && <ActivityIndicator color={colors.primary} style={styles.loading} />}
      {error && <Text style={styles.error}>{t('sets.loadError')}</Text>}
      <FlatList
        data={shown}
        keyExtractor={(s) => s.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={20}
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => onSelect(item)}>
            <SetLogo url={item.logo_url} />
            <View style={styles.info}>
              <Text style={styles.name}>{setLabel(item)}</Text>
              {item.name_en && item.name_en !== item.name ? <Text style={styles.sub}>{item.name}</Text> : null}
              <Text style={styles.sub}>
                {[item.series, item.release_date?.slice(0, 4), item.card_count ? `${item.card_count} ${t('sets.cards')}` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <Text style={styles.badge}>{item.catalog_language.toUpperCase()}</Text>
          </Pressable>
        )}
        ListEmptyComponent={!loading && !error ? <Text style={styles.hint}>{t('sets.none')}</Text> : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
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
    paddingVertical: 12,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 10,
  },
  logo: {
    width: 64,
    height: 32,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  name: {
    color: colors.text,
    fontWeight: '600',
  },
  sub: {
    color: colors.textMuted,
    fontSize: 12,
  },
  badge: {
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontSize: 11,
    fontWeight: '700',
  },
});
