import { Stack, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SetList } from '../components/SetList';
import { useLanguage } from '../lib/i18n';
import { colors } from '../lib/theme';

// Browse sets: pick one to see all its cards in collector-number order.
export default function Sets() {
  const { t } = useLanguage();
  const router = useRouter();
  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('sets.title') }} />
      <SetList onSelect={(set) => router.push(`/set/${set.id}`)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
});
