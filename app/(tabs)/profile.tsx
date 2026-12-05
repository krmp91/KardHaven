import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../lib/AuthProvider';
import { exportCollection } from '../../lib/exportCollection';
import { useLanguage } from '../../lib/i18n';
import { PRICE_SOURCES, VALUE_PROVIDERS } from '../../lib/prices';
import { usePriceSource } from '../../lib/priceSource';
import { colors } from '../../lib/theme';

export default function Profile() {
  const { session, signOut } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { source, setSource } = usePriceSource();
  const [exporting, setExporting] = useState(false);

  const runExport = async () => {
    setExporting(true);
    try {
      const result = await exportCollection(source, language, t);
      if (result === 'empty') Alert.alert(t('export.button'), t('export.empty'));
      if (result === 'unavailable') Alert.alert(t('export.button'), t('export.unavailable'));
    } catch (err) {
      console.error('collection export failed:', err);
      Alert.alert(t('export.button'), t('export.error'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.email}>{session?.user.email}</Text>

      <View style={styles.languageSection}>
        <Text style={styles.languageLabel}>{t('profile.language')}</Text>
        <View style={styles.languageRow}>
          <Pressable
            style={[styles.languageChip, language === 'da' && styles.languageChipActive]}
            onPress={() => setLanguage('da')}
          >
            <Text style={[styles.languageChipText, language === 'da' && styles.languageChipTextActive]}>
              Dansk
            </Text>
          </Pressable>
          <Pressable
            style={[styles.languageChip, language === 'en' && styles.languageChipActive]}
            onPress={() => setLanguage('en')}
          >
            <Text style={[styles.languageChipText, language === 'en' && styles.languageChipTextActive]}>
              English
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.languageSection}>
        <Text style={styles.languageLabel}>{t('profile.priceSource')}</Text>
        <View style={styles.languageRow}>
          {PRICE_SOURCES.map((s) => (
            <Pressable
              key={s}
              style={[styles.languageChip, source === s && styles.languageChipActive]}
              onPress={() => setSource(s)}
            >
              <Text style={[styles.languageChipText, source === s && styles.languageChipTextActive]}>
                {VALUE_PROVIDERS[s].name} ({VALUE_PROVIDERS[s].currency})
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.sourceHelp}>{t('profile.priceSourceHelp')}</Text>
      </View>

      <View style={styles.languageSection}>
        <Pressable style={[styles.exportButton, exporting && styles.disabled]} onPress={runExport} disabled={exporting}>
          {exporting ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Text style={styles.exportText}>{t('export.button')}</Text>
          )}
        </Pressable>
        <Text style={styles.sourceHelp}>{t('export.help')}</Text>
      </View>

      <Pressable style={styles.button} onPress={signOut}>
        <Text style={styles.buttonText}>{t('profile.signOut')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingHorizontal: 32,
  },
  email: {
    color: colors.text,
    fontSize: 16,
  },
  languageSection: {
    alignItems: 'center',
    gap: 8,
  },
  languageLabel: {
    color: colors.textMuted,
    fontSize: 13,
  },
  languageRow: {
    flexDirection: 'row',
    gap: 8,
  },
  languageChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  languageChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  languageChipText: {
    color: colors.text,
  },
  languageChipTextActive: {
    color: colors.onAccent,
    fontWeight: '700',
  },
  sourceHelp: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
  exportButton: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 20,
    minWidth: 200,
    alignItems: 'center',
  },
  exportText: {
    color: colors.primary,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.6,
  },
  button: {
    backgroundColor: colors.warning,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
  },
  buttonText: {
    color: colors.onAccent,
    fontWeight: '700',
  },
});
