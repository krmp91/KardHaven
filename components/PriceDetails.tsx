import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../lib/i18n';
import { EUR_TO_DKK, formatDkk } from '../lib/prices';
import { colors } from '../lib/theme';

// Every price TCGdex has for a card, shown when you tap the market value: Cardmarket's
// numbers for the normal and holo versions, and TCGplayer's (US) where there are any.
// Cardmarket's numbers cover all conditions together; there's no Near Mint price here.

type Cardmarket = Record<string, number | string | null | undefined>;
type TcgplayerVariant = Record<string, number | null | undefined>;
export type LivePricing = {
  cardmarket?: Cardmarket | null;
  tcgplayer?: Record<string, TcgplayerVariant | string | null | undefined> | null;
};

const CM_ROWS: { key: string; label: string }[] = [
  { key: 'trend', label: 'price.trend' },
  { key: 'avg30', label: 'price.avg30' },
  { key: 'avg7', label: 'price.avg7' },
  { key: 'avg1', label: 'price.avg1' },
  { key: 'low', label: 'price.low' },
];

const TCGP_VARIANTS: Record<string, string> = {
  normal: 'finish.normal',
  holofoil: 'finish.holo',
  'reverse-holofoil': 'finish.reverse_holo',
  '1st-edition': 'price.firstEdition',
  '1st-edition-holofoil': 'price.firstEditionHolo',
  unlimited: 'price.unlimited',
  'unlimited-holofoil': 'price.unlimitedHolo',
};

function eur(value: unknown) {
  return typeof value === 'number' && value > 0 ? formatDkk(value * EUR_TO_DKK) : '–';
}

function usd(value: unknown) {
  return typeof value === 'number' && value > 0 ? `$${value.toFixed(2)}` : '–';
}

export function PriceDetails({ pricing, searchName }: { pricing: LivePricing; searchName: string }) {
  const { t } = useLanguage();
  const cm = pricing.cardmarket;
  const hasHolo = !!cm && CM_ROWS.some((r) => typeof cm[`${r.key}-holo`] === 'number');
  const tcgp = Object.entries(pricing.tcgplayer ?? {}).filter(
    (entry): entry is [string, TcgplayerVariant] => typeof entry[1] === 'object' && entry[1] !== null
  );

  return (
    <View style={styles.box}>
      {cm ? (
        <>
          <Text style={styles.title}>Cardmarket</Text>
          <View style={styles.row}>
            <Text style={[styles.cell, styles.label]} />
            <Text style={[styles.cell, styles.head]}>{t('finish.normal')}</Text>
            {hasHolo && <Text style={[styles.cell, styles.head]}>{t('finish.holo')}</Text>}
          </View>
          {CM_ROWS.map((r) => (
            <View key={r.key} style={styles.row}>
              <Text style={[styles.cell, styles.label]}>{t(r.label)}</Text>
              <Text style={styles.cell}>{eur(cm[r.key])}</Text>
              {hasHolo && <Text style={styles.cell}>{eur(cm[`${r.key}-holo`])}</Text>}
            </View>
          ))}
        </>
      ) : null}

      {tcgp.length > 0 && (
        <>
          <Text style={[styles.title, styles.spaced]}>TCGplayer (USA)</Text>
          <View style={styles.row}>
            <Text style={[styles.cell, styles.label]} />
            <Text style={[styles.cell, styles.head]}>{t('price.market')}</Text>
            <Text style={[styles.cell, styles.head]}>{t('price.lowShort')}</Text>
          </View>
          {tcgp.map(([variant, p]) => (
            <View key={variant} style={styles.row}>
              <Text style={[styles.cell, styles.label]}>{TCGP_VARIANTS[variant] ? t(TCGP_VARIANTS[variant]) : variant}</Text>
              <Text style={styles.cell}>{usd(p.marketPrice)}</Text>
              <Text style={styles.cell}>{usd(p.lowPrice)}</Text>
            </View>
          ))}
        </>
      )}

      <Text style={styles.note}>{t('price.conditionNote')}</Text>
      <Pressable
        onPress={() =>
          Linking.openURL(
            `https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=${encodeURIComponent(searchName)}`
          )
        }
      >
        <Text style={styles.link}>{t('price.openCardmarket')} ↗</Text>
      </Pressable>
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
  title: {
    color: colors.text,
    fontWeight: '700',
  },
  spaced: {
    marginTop: 10,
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
    marginTop: 6,
  },
});
