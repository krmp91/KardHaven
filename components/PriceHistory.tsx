import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../lib/i18n';
import { formatDkk, formatPriceDate, PriceSource, VALUE_PROVIDERS } from '../lib/prices';
import { usePriceSource } from '../lib/priceSource';
import {
  cardChart,
  ChartPoint,
  collectionSeries,
  daysAgo,
  HistoryRow,
  loadHistory,
  ValueItem,
} from '../lib/priceHistory';
import { colors } from '../lib/theme';
import { LineChart } from './LineChart';

// Price development: one card's price, or what the cards you own now were worth, over
// time. History is loaded for up to a year back; the chips narrow what's shown.

type Range = 30 | 90 | 365;
const RANGES: Range[] = [30, 90, 365];
const LOAD_DAYS = 365;

function useHistory(cardIds: string[]) {
  const key = [...new Set(cardIds)].sort().join(',');
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!key) {
      setRows([]);
      return;
    }
    let cancelled = false;
    setRows(null);
    setFailed(false);
    loadHistory(key.split(','), daysAgo(LOAD_DAYS))
      .then((r) => !cancelled && setRows(r))
      .catch((err) => {
        console.warn('price history load failed:', err);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [key]);
  return { rows, failed };
}

function Panel({
  title,
  points,
  loading,
  failed,
  notes,
}: {
  title: string;
  points: ChartPoint[];
  loading: boolean;
  failed: boolean;
  notes: string[];
}) {
  const { t, language } = useLanguage();
  const [range, setRange] = useState<Range>(365);
  const shown = useMemo(() => {
    const since = daysAgo(range);
    return points.filter((p) => p.date >= since);
  }, [points, range]);
  const fmtDate = (d: string) => formatPriceDate(d, language) ?? d;

  let body;
  if (loading) body = <ActivityIndicator color={colors.primary} style={styles.spinner} />;
  else if (failed) body = <Text style={styles.muted}>{t('history.loadError')}</Text>;
  else if (shown.length === 0)
    body = <Text style={styles.muted}>{points.length === 0 ? t('history.noData') : t('history.noDataInRange')}</Text>;
  else {
    const first = shown[0];
    const last = shown[shown.length - 1];
    const change = last.dkk - first.dkk;
    const pct = first.dkk > 0 ? (change / first.dkk) * 100 : null;
    const low = Math.min(...shown.map((p) => p.dkk));
    const high = Math.max(...shown.map((p) => p.dkk));
    body = (
      <>
        <LineChart
          points={shown.map((p) => ({ date: p.date, value: p.dkk }))}
          formatValue={(v) => formatDkk(v)}
          formatDate={fmtDate}
        />
        {shown.length === 1 ? (
          <Text style={styles.muted}>{t('history.onePoint')}</Text>
        ) : (
          <>
            <Text style={styles.summary}>
              {t('history.since')} {fmtDate(first.date)}:{' '}
              <Text style={change >= 0 ? styles.gain : styles.loss}>
                {formatDkk(change, true)}
                {pct !== null ? ` (${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1).replace('.', language === 'da' ? ',' : '.')} %)` : ''}
              </Text>
            </Text>
            <Text style={styles.muted}>
              {t('history.low')} {formatDkk(low)} · {t('history.high')} {formatDkk(high)} · {shown.length}{' '}
              {t('history.days')}
            </Text>
            <Text style={styles.muted}>{t('history.dragHint')}</Text>
          </>
        )}
      </>
    );
  }

  return (
    <View style={styles.box}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.chips}>
          {RANGES.map((r) => (
            <Pressable
              key={r}
              style={[styles.chip, range === r && styles.chipActive]}
              onPress={() => setRange(r)}
              hitSlop={4}
            >
              <Text style={[styles.chipText, range === r && styles.chipTextActive]}>{t(`history.range${r}`)}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {body}
      {!loading &&
        notes.map((n) => (
          <Text key={n} style={styles.note}>
            {n}
          </Text>
        ))}
    </View>
  );
}

/** One card's price over time, for the variant shown on the page. */
export function CardPriceHistory({ cardId, variant }: { cardId: string; variant: string }) {
  const { t } = useLanguage();
  const { source } = usePriceSource();
  const { rows, failed } = useHistory([cardId]);
  const chart = useMemo(() => (rows ? cardChart(rows, cardId, variant, source) : null), [rows, cardId, variant, source]);
  const notes: string[] = [];
  if (chart?.source) {
    notes.push(`${VALUE_PROVIDERS[chart.source].name} · ${t('history.convertedDkk')}`);
    if (chart.fallback) notes.push(fallbackNote(t, source, chart.source));
  }
  return (
    <Panel
      title={t('history.title')}
      points={chart?.points ?? []}
      loading={rows === null && !failed}
      failed={failed}
      notes={notes}
    />
  );
}

/** What the cards you own now were worth on each day there's history for. */
export function CollectionValueHistory({ items }: { items: ValueItem[] }) {
  const { t } = useLanguage();
  const { source } = usePriceSource();
  const { rows, failed } = useHistory(items.map((i) => i.card_id));
  const result = useMemo(() => (rows ? collectionSeries(items, rows, source) : null), [rows, items, source]);
  const notes = [t('history.currentCards')];
  if (result?.filled) notes.push(t('history.filled'));
  if (result && result.withoutHistory > 0)
    notes.push(t('history.withoutHistory').replace('{n}', String(result.withoutHistory)));
  return (
    <Panel
      title={t('history.collectionTitle')}
      points={result?.points ?? []}
      loading={rows === null && !failed}
      failed={failed}
      notes={notes}
    />
  );
}

function fallbackNote(t: (key: string) => string, preferred: PriceSource, used: PriceSource) {
  return t('history.fallback')
    .replace('{preferred}', VALUE_PROVIDERS[preferred].name)
    .replace('{used}', VALUE_PROVIDERS[used].name);
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  title: {
    color: colors.text,
    fontWeight: '700',
  },
  chips: {
    flexDirection: 'row',
    gap: 6,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    color: colors.textMuted,
    fontSize: 12,
  },
  chipTextActive: {
    color: colors.onAccent,
    fontWeight: '700',
  },
  spinner: {
    marginVertical: 24,
  },
  muted: {
    color: colors.textMuted,
    fontSize: 12,
  },
  summary: {
    color: colors.text,
    fontSize: 13,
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
  note: {
    color: colors.textMuted,
    fontSize: 11,
  },
});
