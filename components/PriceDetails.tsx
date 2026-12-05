import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../lib/i18n';
import { formatMoney, formatPriceDate, PriceSource } from '../lib/prices';
import { colors } from '../lib/theme';

// Every price we have for a card, shown when you tap the market value: one section per
// provider, each in its own currency with its update date. Cardmarket's numbers cover
// all conditions together; there's no Near Mint price here.
//
// Adding a provider = adding a builder to SECTION_BUILDERS. A provider that's only for
// comparison (e.g. eBay asking prices, later) sets `kind: 'comparison'` and must not be
// added to VALUE_PROVIDERS in lib/prices.ts, so it never feeds the collection value.

type Cardmarket = Record<string, number | string | null | undefined>;
type TcgplayerVariant = Record<string, number | null | undefined>;
export type LivePricing = {
  cardmarket?: Cardmarket | null;
  tcgplayer?: Record<string, TcgplayerVariant | string | null | undefined> | null;
};

type Section = {
  id: string;
  title: string;
  /** Short note after the title, e.g. the region. */
  subtitle?: string;
  currency: string;
  updatedAt: string | null;
  /** 'market': may be used for the collection value. 'comparison': shown for reference only. */
  kind: 'market' | 'comparison';
  columns: string[];
  rows: { label: string; cells: (number | null)[] }[];
  link?: { label: string; url: string };
};

type Builder = (pricing: LivePricing, searchName: string, t: (key: string) => string) => Section | null;

const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : null);

const CM_ROWS: { key: string; label: string }[] = [
  { key: 'trend', label: 'price.trend' },
  { key: 'avg30', label: 'price.avg30' },
  { key: 'avg7', label: 'price.avg7' },
  { key: 'avg1', label: 'price.avg1' },
  { key: 'low', label: 'price.low' },
];

const cardmarketSection: Builder = (pricing, searchName, t) => {
  const cm = pricing.cardmarket;
  if (!cm) return null;
  const hasHolo = CM_ROWS.some((r) => num(cm[`${r.key}-holo`]) !== null);
  const rows = CM_ROWS.map((r) => ({
    label: t(r.label),
    cells: hasHolo ? [num(cm[r.key]), num(cm[`${r.key}-holo`])] : [num(cm[r.key])],
  }));
  if (rows.every((r) => r.cells.every((c) => c === null))) return null;
  return {
    id: 'cardmarket',
    title: 'Cardmarket',
    subtitle: t('price.regionEu'),
    currency: str(cm.unit) ?? 'EUR',
    updatedAt: str(cm.updated),
    kind: 'market',
    columns: hasHolo ? [t('finish.normal'), t('finish.holo')] : [t('finish.normal')],
    rows,
    link: {
      label: t('price.openCardmarket'),
      url: `https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=${encodeURIComponent(searchName)}`,
    },
  };
};

const TCGP_VARIANTS: Record<string, string> = {
  normal: 'finish.normal',
  holofoil: 'finish.holo',
  'reverse-holofoil': 'finish.reverse_holo',
  '1st-edition': 'price.firstEdition',
  '1st-edition-holofoil': 'price.firstEditionHolo',
  unlimited: 'price.unlimited',
  'unlimited-holofoil': 'price.unlimitedHolo',
};

const tcgplayerSection: Builder = (pricing, searchName, t) => {
  const variants = Object.entries(pricing.tcgplayer ?? {}).filter(
    (entry): entry is [string, TcgplayerVariant] => typeof entry[1] === 'object' && entry[1] !== null
  );
  if (variants.length === 0) return null;
  return {
    id: 'tcgplayer',
    title: 'TCGplayer',
    subtitle: t('price.regionUs'),
    currency: str(pricing.tcgplayer?.unit) ?? 'USD',
    updatedAt: str(pricing.tcgplayer?.updated),
    kind: 'market',
    columns: [t('price.market'), t('price.lowShort')],
    rows: variants.map(([variant, p]) => ({
      label: TCGP_VARIANTS[variant] ? t(TCGP_VARIANTS[variant]) : variant,
      cells: [num(p.marketPrice), num(p.lowPrice)],
    })),
    link: {
      label: t('price.openTcgplayer'),
      url: `https://www.tcgplayer.com/search/pokemon/product?productLineName=pokemon&q=${encodeURIComponent(searchName)}`,
    },
  };
};

const SECTION_BUILDERS: Builder[] = [cardmarketSection, tcgplayerSection];

export function PriceDetails({
  pricing,
  searchName,
  usedSource,
}: {
  pricing: LivePricing;
  searchName: string;
  /** The source the shown market value comes from; its section is marked. */
  usedSource: PriceSource | null;
}) {
  const { t, language } = useLanguage();
  const sections = SECTION_BUILDERS.map((build) => build(pricing, searchName, t)).filter(
    (s): s is Section => s !== null
  );

  return (
    <View style={styles.box}>
      {sections.map((s, i) => {
        const date = formatPriceDate(s.updatedAt, language);
        return (
          <View key={s.id} style={[styles.section, i > 0 && styles.spaced]}>
            <View style={styles.titleRow}>
              <Text style={styles.title}>
                {s.title}
                {s.subtitle ? <Text style={styles.subtitle}> · {s.subtitle}</Text> : null}
              </Text>
              {s.id === usedSource && <Text style={styles.usedBadge}>{t('price.usedForValue')}</Text>}
              {s.kind === 'comparison' && <Text style={styles.comparisonBadge}>{t('price.comparisonOnly')}</Text>}
            </View>
            <Text style={styles.meta}>
              {[s.currency, date ? `${t('price.updated')} ${date}` : null].filter(Boolean).join(' · ')}
            </Text>
            <View style={styles.row}>
              <Text style={[styles.cell, styles.label]} />
              {s.columns.map((c) => (
                <Text key={c} style={[styles.cell, styles.head]}>
                  {c}
                </Text>
              ))}
            </View>
            {s.rows.map((r) => (
              <View key={r.label} style={styles.row}>
                <Text style={[styles.cell, styles.label]}>{r.label}</Text>
                {r.cells.map((v, j) => (
                  <Text key={j} style={styles.cell}>
                    {v === null ? '–' : formatMoney(v, s.currency)}
                  </Text>
                ))}
              </View>
            ))}
            {s.link && (
              <Pressable onPress={() => Linking.openURL(s.link!.url)} hitSlop={6}>
                <Text style={styles.link}>{s.link.label} ↗</Text>
              </Pressable>
            )}
          </View>
        );
      })}
      {sections.length === 0 && <Text style={styles.meta}>{t('collection.noPrice')}</Text>}
      <Text style={styles.note}>{t('price.conditionNote')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  section: {
    gap: 4,
  },
  spaced: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  title: {
    color: colors.text,
    fontWeight: '700',
  },
  subtitle: {
    color: colors.textMuted,
    fontWeight: '400',
  },
  usedBadge: {
    color: colors.onAccent,
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 6,
    fontSize: 11,
    fontWeight: '700',
    overflow: 'hidden',
  },
  comparisonBadge: {
    color: colors.text,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 6,
    fontSize: 11,
    overflow: 'hidden',
  },
  meta: {
    color: colors.textMuted,
    fontSize: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  cell: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    textAlign: 'right',
  },
  label: {
    flex: 1.3,
    color: colors.textMuted,
    textAlign: 'left',
  },
  head: {
    color: colors.textMuted,
    fontWeight: '700',
  },
  note: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 8,
  },
  link: {
    color: colors.primary,
    fontWeight: '700',
    marginTop: 4,
  },
});
