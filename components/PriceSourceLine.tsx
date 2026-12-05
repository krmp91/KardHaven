import { StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../lib/i18n';
import { formatMoney, formatPriceDate, PriceInfo, VALUE_PROVIDERS } from '../lib/prices';
import { colors } from '../lib/theme';

// Under a market value: which source it came from, the price in that source's own
// currency, when the source last updated it, and a note when it's a fallback.
export function PriceSourceLine({ info }: { info: PriceInfo }) {
  const { t, language } = useLanguage();
  const q = info.quote;
  if (!q) return null;
  const date = formatPriceDate(q.updatedAt, language);
  const parts = [
    VALUE_PROVIDERS[q.source].name,
    `${formatMoney(q.amount, q.currency)} (${q.currency})`,
    date ? `${t('price.updated')} ${date}` : null,
  ].filter(Boolean);
  return (
    <View style={styles.box}>
      <Text style={styles.line}>{parts.join(' · ')}</Text>
      {info.fallback && (
        <Text style={styles.fallback}>
          {t('price.fallback')
            .replace('{preferred}', VALUE_PROVIDERS[info.preferred].name)
            .replace('{used}', VALUE_PROVIDERS[q.source].name)}
        </Text>
      )}
      {q.currency === 'USD' && <Text style={styles.line}>{t('price.usdApprox')}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 2,
  },
  line: {
    color: colors.textMuted,
    fontSize: 12,
  },
  fallback: {
    color: colors.warning,
    fontSize: 12,
  },
});
