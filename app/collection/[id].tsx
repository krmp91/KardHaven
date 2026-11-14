import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CARD_CONDITIONS, CARD_LANGUAGES, CardCondition, CardFinish, CardLanguage } from '../../lib/catalog';
import { useLanguage } from '../../lib/i18n';
import { supabase } from '../../lib/supabase';
import { cardImageUrl } from '../../lib/tcgdex';
import { colors } from '../../lib/theme';

const FINISHES: CardFinish[] = ['normal', 'holo', 'reverse_holo', 'other'];

type CollectionItemDetail = {
  id: string;
  quantity: number;
  variant: CardFinish;
  condition: CardCondition | null;
  language: CardLanguage;
  purchase_price_per_unit: number | null;
  purchase_date: string | null;
  cards: {
    name: string;
    image_url: string | null;
    sets: { name: string; name_en: string | null } | null;
  } | null;
};

// The database stores dates as YYYY-MM-DD; the form shows and accepts DD-MM-YYYY.
function isoToDisplay(iso: string) {
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

// Returns null for anything that isn't a real calendar date.
function displayToIso(text: string) {
  const match = text.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (!match) return null;
  const [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

export default function EditCollectionItem() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useLanguage();
  // Android draws its navigation bar on top of the app, so bottom content needs the inset.
  const insets = useSafeAreaInsets();

  const [item, setItem] = useState<CollectionItemDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [finish, setFinish] = useState<CardFinish>('normal');
  const [condition, setCondition] = useState<CardCondition | null>(null);
  const [cardLanguage, setCardLanguage] = useState<CardLanguage>('EN');
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      const { data, error: fetchError } = await supabase
        .from('collection_items')
        .select(
          'id, quantity, variant, condition, language, purchase_price_per_unit, purchase_date, cards(name, image_url, sets(name, name_en))'
        )
        .eq('id', id)
        .single();

      if (cancelled) return;
      if (fetchError || !data) {
        setError(t('collection.notFound'));
      } else {
        const fetched = data as unknown as CollectionItemDetail;
        setItem(fetched);
        setFinish(fetched.variant);
        setCondition(fetched.condition);
        setCardLanguage(fetched.language);
        setQuantity(fetched.quantity);
        setPrice(
          fetched.purchase_price_per_unit === null
            ? ''
            : String(fetched.purchase_price_per_unit).replace('.', ',')
        );
        setPurchaseDate(fetched.purchase_date ? isoToDisplay(fetched.purchase_date) : '');
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (error || !item) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{error ?? t('collection.notFound')}</Text>
      </View>
    );
  }

  const handleSave = async () => {
    // Both fields are optional; empty means "not recorded".
    const priceValue = price.trim() === '' ? null : Number(price.trim().replace(',', '.'));
    if (priceValue !== null && (!Number.isFinite(priceValue) || priceValue < 0)) {
      Alert.alert(t('collection.invalidPrice'));
      return;
    }
    const dateValue = purchaseDate.trim() === '' ? null : displayToIso(purchaseDate);
    if (purchaseDate.trim() !== '' && dateValue === null) {
      Alert.alert(t('collection.invalidDate'));
      return;
    }

    setSaving(true);
    const { error: updateError } = await supabase
      .from('collection_items')
      .update({
        variant: finish,
        condition,
        language: cardLanguage,
        quantity,
        purchase_price_per_unit: priceValue,
        purchase_date: dateValue,
      })
      .eq('id', id);
    setSaving(false);

    if (updateError) {
      console.error('collection_items update error:', updateError);
      Alert.alert(t('collection.saveError'));
      return;
    }
    router.back();
  };

  const handleDelete = () => {
    Alert.alert(t('collection.deleteConfirmTitle'), t('collection.deleteConfirmMessage'), [
      { text: t('collection.deleteConfirmCancel'), style: 'cancel' },
      {
        text: t('collection.deleteConfirmConfirm'),
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          const { error: deleteError } = await supabase
            .from('collection_items')
            .delete()
            .eq('id', id);
          setDeleting(false);

          if (deleteError) {
            console.error('collection_items delete error:', deleteError);
            Alert.alert(t('collection.deleteError'));
            return;
          }
          router.back();
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: 20 + insets.bottom }]}
      keyboardShouldPersistTaps="handled"
    >
      {item.cards?.image_url ? (
        <Image
          source={{ uri: cardImageUrl(item.cards.image_url, 'high') }}
          style={styles.image}
          resizeMode="contain"
        />
      ) : null}

      <Text style={styles.name}>{item.cards?.name ?? t('collection.unknownCard')}</Text>
      {item.cards?.sets?.name && <Text style={styles.setName}>{item.cards.sets.name_en ?? item.cards.sets.name}</Text>}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('card.variantLabel')}</Text>
        <View style={styles.chipRow}>
          {FINISHES.map((f) => (
            <Pressable
              key={f}
              style={[styles.chip, finish === f && styles.chipActive]}
              onPress={() => setFinish(f)}
            >
              <Text style={[styles.chipText, finish === f && styles.chipTextActive]}>
                {t(`finish.${f}`)}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('card.languageLabel')}</Text>
        <View style={styles.chipRow}>
          {CARD_LANGUAGES.map((l) => (
            <Pressable
              key={l}
              style={[styles.chip, cardLanguage === l && styles.chipActive]}
              onPress={() => setCardLanguage(l)}
            >
              <Text style={[styles.chipText, cardLanguage === l && styles.chipTextActive]}>{l}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('collection.conditionLabel')}</Text>
        <View style={styles.chipRow}>
          {CARD_CONDITIONS.map((c) => (
            <Pressable
              key={c}
              style={[styles.chip, condition === c && styles.chipActive]}
              onPress={() => setCondition(condition === c ? null : c)}
            >
              <Text style={[styles.chipText, condition === c && styles.chipTextActive]}>{c}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('card.quantityLabel')}</Text>
        <View style={styles.stepper}>
          <Pressable
            style={styles.stepperButton}
            onPress={() => setQuantity((q) => Math.max(1, q - 1))}
          >
            <Text style={styles.stepperButtonText}>−</Text>
          </Pressable>
          <Text style={styles.stepperValue}>{quantity}</Text>
          <Pressable style={styles.stepperButton} onPress={() => setQuantity((q) => q + 1)}>
            <Text style={styles.stepperButtonText}>+</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('collection.purchasePriceLabel')}</Text>
        <TextInput
          style={styles.input}
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
          placeholder="0,00"
          placeholderTextColor={colors.textMuted}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('collection.purchaseDateLabel')}</Text>
        <View style={styles.dateRow}>
          <TextInput
            style={[styles.input, styles.dateInput]}
            value={purchaseDate}
            onChangeText={setPurchaseDate}
            keyboardType="numbers-and-punctuation"
            placeholder={t('collection.purchaseDatePlaceholder')}
            placeholderTextColor={colors.textMuted}
          />
          <Pressable
            style={styles.chip}
            onPress={() => {
              const now = new Date();
              const pad = (n: number) => String(n).padStart(2, '0');
              setPurchaseDate(`${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`);
            }}
          >
            <Text style={styles.chipText}>{t('collection.today')}</Text>
          </Pressable>
        </View>
      </View>

      <Pressable style={styles.saveButton} onPress={handleSave} disabled={saving || deleting}>
        {saving ? (
          <ActivityIndicator color={colors.onAccent} />
        ) : (
          <Text style={styles.saveButtonText}>{t('collection.saveButton')}</Text>
        )}
      </Pressable>

      <Pressable style={styles.deleteButton} onPress={handleDelete} disabled={saving || deleting}>
        {deleting ? (
          <ActivityIndicator color={colors.warning} />
        ) : (
          <Text style={styles.deleteButtonText}>{t('collection.deleteButton')}</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: 20,
    alignItems: 'center',
    gap: 12,
  },
  centered: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  image: {
    width: '60%',
    aspectRatio: 5 / 7,
  },
  name: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  setName: {
    color: colors.textMuted,
  },
  section: {
    width: '100%',
    marginTop: 12,
    gap: 8,
  },
  sectionTitle: {
    color: colors.text,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    color: colors.text,
  },
  chipTextActive: {
    color: colors.onAccent,
    fontWeight: '700',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  stepperButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperButtonText: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  stepperValue: {
    color: colors.text,
    fontSize: 16,
    minWidth: 24,
    textAlign: 'center',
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
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateInput: {
    flex: 1,
  },
  saveButton: {
    marginTop: 20,
    width: '100%',
    backgroundColor: colors.success,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveButtonText: {
    color: colors.onAccent,
    fontWeight: '700',
  },
  deleteButton: {
    marginTop: 12,
    width: '100%',
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
  },
  deleteButtonText: {
    color: colors.warning,
    fontWeight: '700',
  },
  error: {
    color: colors.warning,
    textAlign: 'center',
  },
});
