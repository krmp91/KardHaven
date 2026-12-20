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
import { deletePhotos, photoLinks, pickPhoto, PhotoSource, uploadPhoto } from '../../lib/cardPhotos';
import { CARD_CONDITIONS, CARD_LANGUAGES, CardCondition, CardFinish, CardLanguage } from '../../lib/catalog';
import { useLanguage } from '../../lib/i18n';
import { CardPriceHistory } from '../../components/PriceHistory';
import { PriceSourceLine } from '../../components/PriceSourceLine';
import { CardPrice, formatDkk, loadPrices, PriceInfo, priceInfo, refreshStalePrices } from '../../lib/prices';
import { usePriceSource } from '../../lib/priceSource';
import { englishNameFor, loadSpeciesNames } from '../../lib/speciesNames';
import { supabase } from '../../lib/supabase';
import { cardImageUrl } from '../../lib/tcgdex';
import { colors } from '../../lib/theme';

const FINISHES: CardFinish[] = ['normal', 'holo', 'reverse_holo', 'other'];
const GRADING_COMPANIES = ['PSA', 'BGS', 'CGC', 'SGC', 'TAG', 'ACE'];

type StorageLocation = { id: string; name: string };

type CollectionItemDetail = {
  id: string;
  card_id: string;
  quantity: number;
  variant: CardFinish;
  condition: CardCondition | null;
  language: CardLanguage;
  is_graded: boolean;
  grading_company: string | null;
  grade: string | null;
  storage_location_id: string | null;
  notes: string | null;
  image_urls: string[] | null;
  purchase_price_per_unit: number | null;
  purchase_currency: string;
  purchase_date: string | null;
  cards: {
    name: string;
    number: string | null;
    catalog_language: string;
    dex_ids: number[] | null;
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
  const { source: priceSource } = usePriceSource();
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
  const [isGraded, setIsGraded] = useState(false);
  const [gradingCompany, setGradingCompany] = useState<string | null>(null);
  const [grade, setGrade] = useState('');
  const [locations, setLocations] = useState<StorageLocation[]>([]);
  const [locationId, setLocationId] = useState<string | null>(null);
  const [newLocation, setNewLocation] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [marketPrice, setMarketPrice] = useState<CardPrice | undefined>(undefined);
  const [englishName, setEnglishName] = useState<string | null>(null);
  // Your own photos: storage paths, their signed links, and which one is shown big
  // at the top (null = the official card image).
  const [photos, setPhotos] = useState<string[]>([]);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [shownPhoto, setShownPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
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
          'id, card_id, quantity, variant, condition, language, is_graded, grading_company, grade, storage_location_id, notes, image_urls, purchase_price_per_unit, purchase_currency, purchase_date, cards(name, number, catalog_language, dex_ids, image_url, sets(name, name_en))'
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
        setIsGraded(fetched.is_graded);
        setGradingCompany(fetched.grading_company);
        setGrade(fetched.grade ?? '');
        setLocationId(fetched.storage_location_id);
        setNotes(fetched.notes ?? '');
        const paths = fetched.image_urls ?? [];
        setPhotos(paths);
        setShownPhoto(paths[0] ?? null);
      }
      setLoading(false);
      if (fetchError || !data) return;

      // Extras that fill in after the form shows: places, English name and price.
      const fetched = data as unknown as CollectionItemDetail;
      supabase
        .from('storage_locations')
        .select('id, name')
        .order('name')
        .then(({ data: rows }) => {
          if (!cancelled) setLocations((rows as StorageLocation[]) ?? []);
        });
      photoLinks(fetched.image_urls ?? []).then((l) => {
        if (!cancelled) setLinks(l);
      });
      loadSpeciesNames([fetched.cards?.dex_ids?.[0]]).then((names) => {
        if (!cancelled) setEnglishName(englishNameFor(fetched.cards, names));
      });
      const known = await loadPrices([fetched.card_id]);
      if (cancelled) return;
      setMarketPrice(known[fetched.card_id]);
      if (await refreshStalePrices([fetched.card_id], known)) {
        const updated = await loadPrices([fetched.card_id]);
        if (!cancelled) setMarketPrice(updated[fetched.card_id]);
      }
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

    const gradeValue = grade.trim().replace(',', '.');
    if (isGraded && (!gradingCompany || gradeValue === '')) {
      Alert.alert(t('collection.gradingMissing'));
      return;
    }

    setSaving(true);
    const { error: updateError } = await supabase
      .from('collection_items')
      .update({
        variant: finish,
        // A graded card's grade replaces its condition (the database requires this).
        condition: isGraded ? null : condition,
        is_graded: isGraded,
        grading_company: isGraded ? gradingCompany : null,
        grade: isGraded ? gradeValue : null,
        language: cardLanguage,
        quantity,
        purchase_price_per_unit: priceValue,
        purchase_date: dateValue,
        storage_location_id: locationId,
        notes: notes.trim() === '' ? null : notes.trim(),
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

  const addLocation = async () => {
    const name = (newLocation ?? '').trim();
    if (!name) {
      setNewLocation(null);
      return;
    }
    const existing = locations.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setLocationId(existing.id);
      setNewLocation(null);
      return;
    }
    const { data: userData } = await supabase.auth.getUser();
    const { data: created, error: createError } = await supabase
      .from('storage_locations')
      .insert({ user_id: userData.user?.id, name })
      .select('id, name')
      .single();
    if (createError || !created) {
      console.error('storage_locations insert error:', createError);
      Alert.alert(t('collection.locationError'));
      return;
    }
    setLocations((prev) => [...prev, created as StorageLocation].sort((a, b) => a.name.localeCompare(b.name)));
    setLocationId(created.id);
    setNewLocation(null);
  };

  const addPhoto = async (source: PhotoSource) => {
    const picked = await pickPhoto(source);
    if (picked === 'denied') {
      Alert.alert(t('collection.cameraDenied'));
      return;
    }
    if (!picked) return;
    setPhotoBusy(true);
    let path: string | null = null;
    try {
      path = await uploadPhoto(id, picked);
      const next = [...photos, path];
      const { error: updateError } = await supabase
        .from('collection_items')
        .update({ image_urls: next })
        .eq('id', id);
      if (updateError) throw updateError;
      const newLinks = await photoLinks([path]);
      setLinks((prev) => ({ ...prev, ...newLinks }));
      setPhotos(next);
      setShownPhoto(path);
    } catch (e) {
      console.error('photo upload error:', e);
      if (path) deletePhotos([path]);
      Alert.alert(t('collection.photoError'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = (path: string) => {
    Alert.alert(t('collection.photoDeleteTitle'), undefined, [
      { text: t('collection.deleteConfirmCancel'), style: 'cancel' },
      {
        text: t('collection.photoDeleteConfirm'),
        style: 'destructive',
        onPress: async () => {
          setPhotoBusy(true);
          const next = photos.filter((p) => p !== path);
          const { error: updateError } = await supabase
            .from('collection_items')
            .update({ image_urls: next.length > 0 ? next : null })
            .eq('id', id);
          setPhotoBusy(false);
          if (updateError) {
            console.error('photo remove error:', updateError);
            Alert.alert(t('collection.photoError'));
            return;
          }
          deletePhotos([path]);
          setPhotos(next);
          if (shownPhoto === path) setShownPhoto(next[0] ?? null);
        },
      },
    ]);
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
          deletePhotos(photos);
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
      {shownPhoto && links[shownPhoto] ? (
        <Image source={{ uri: links[shownPhoto] }} style={styles.image} resizeMode="contain" />
      ) : item.cards?.image_url ? (
        <Image
          source={{ uri: cardImageUrl(item.cards.image_url, 'high') }}
          style={styles.image}
          resizeMode="contain"
        />
      ) : null}

      <View style={styles.photoRow}>
        {photos.length > 0 && item.cards?.image_url ? (
          <Pressable onPress={() => setShownPhoto(null)}>
            <Image
              source={{ uri: cardImageUrl(item.cards.image_url, 'low') }}
              style={[styles.thumb, shownPhoto === null && styles.thumbActive]}
            />
          </Pressable>
        ) : null}
        {photos.map((p) => (
          <Pressable key={p} onPress={() => setShownPhoto(p)} onLongPress={() => removePhoto(p)}>
            {links[p] ? (
              <Image source={{ uri: links[p] }} style={[styles.thumb, shownPhoto === p && styles.thumbActive]} />
            ) : (
              <View style={[styles.thumb, shownPhoto === p && styles.thumbActive]} />
            )}
          </Pressable>
        ))}
        {photoBusy ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <>
            <Pressable style={styles.chip} onPress={() => addPhoto('camera')}>
              <Text style={styles.chipText}>{t('collection.takePhoto')}</Text>
            </Pressable>
            <Pressable style={styles.chip} onPress={() => addPhoto('library')}>
              <Text style={styles.chipText}>{t('collection.choosePhoto')}</Text>
            </Pressable>
          </>
        )}
      </View>
      {photos.length > 0 && <Text style={styles.hint}>{t('collection.photoHint')}</Text>}

      <Text style={styles.name}>{englishName ?? item.cards?.name ?? t('collection.unknownCard')}</Text>
      {englishName && <Text style={styles.setName}>{item.cards?.name}</Text>}
      {item.cards?.sets?.name && (
        <Text style={styles.setName}>
          {item.cards.sets.name_en ?? item.cards.sets.name}
          {item.cards.number ? ` · #${item.cards.number}` : ''}
        </Text>
      )}

      <ValueBox
        t={t}
        info={priceInfo(marketPrice, finish, priceSource)}
        quantity={quantity}
        paidEach={
          item.purchase_currency === 'DKK' && price.trim() !== '' && Number.isFinite(Number(price.trim().replace(',', '.')))
            ? Number(price.trim().replace(',', '.'))
            : null
        }
      />
      <CardPriceHistory cardId={item.card_id} variant={finish} />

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
        <Text style={styles.sectionTitle}>{t('collection.gradedLabel')}</Text>
        <View style={styles.chipRow}>
          {[false, true].map((g) => (
            <Pressable
              key={String(g)}
              style={[styles.chip, isGraded === g && styles.chipActive]}
              onPress={() => setIsGraded(g)}
            >
              <Text style={[styles.chipText, isGraded === g && styles.chipTextActive]}>
                {t(g ? 'collection.graded' : 'collection.raw')}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {isGraded ? (
        <>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('collection.gradingCompanyLabel')}</Text>
            <View style={styles.chipRow}>
              {GRADING_COMPANIES.map((c) => (
                <Pressable
                  key={c}
                  style={[styles.chip, gradingCompany === c && styles.chipActive]}
                  onPress={() => setGradingCompany(c)}
                >
                  <Text style={[styles.chipText, gradingCompany === c && styles.chipTextActive]}>{c}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('collection.gradeLabel')}</Text>
            <TextInput
              style={styles.input}
              value={grade}
              onChangeText={setGrade}
              keyboardType="decimal-pad"
              placeholder={t('collection.gradePlaceholder')}
              placeholderTextColor={colors.textMuted}
            />
          </View>
        </>
      ) : (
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
      )}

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

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('collection.locationLabel')}</Text>
        <View style={styles.chipRow}>
          <Pressable
            style={[styles.chip, locationId === null && styles.chipActive]}
            onPress={() => setLocationId(null)}
          >
            <Text style={[styles.chipText, locationId === null && styles.chipTextActive]}>
              {t('collection.locationNone')}
            </Text>
          </Pressable>
          {locations.map((l) => (
            <Pressable
              key={l.id}
              style={[styles.chip, locationId === l.id && styles.chipActive]}
              onPress={() => setLocationId(l.id)}
            >
              <Text style={[styles.chipText, locationId === l.id && styles.chipTextActive]}>{l.name}</Text>
            </Pressable>
          ))}
          {newLocation === null && (
            <Pressable style={styles.chip} onPress={() => setNewLocation('')}>
              <Text style={styles.chipText}>{t('collection.locationNew')}</Text>
            </Pressable>
          )}
        </View>
        {newLocation !== null && (
          <View style={styles.dateRow}>
            <TextInput
              style={[styles.input, styles.dateInput]}
              value={newLocation}
              onChangeText={setNewLocation}
              placeholder={t('collection.locationNewPlaceholder')}
              placeholderTextColor={colors.textMuted}
              autoFocus
              onSubmitEditing={addLocation}
            />
            <Pressable style={styles.chip} onPress={addLocation}>
              <Text style={styles.chipText}>{t('collection.locationAdd')}</Text>
            </Pressable>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('collection.notesLabel')}</Text>
        <TextInput
          style={[styles.input, styles.notesInput]}
          value={notes}
          onChangeText={setNotes}
          placeholder={t('collection.notesPlaceholder')}
          placeholderTextColor={colors.textMuted}
          multiline
          textAlignVertical="top"
        />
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

function ValueBox({
  t,
  info,
  quantity,
  paidEach,
}: {
  t: (key: string) => string;
  info: PriceInfo;
  quantity: number;
  paidEach: number | null;
}) {
  const unit = info.value;
  return (
    <View style={styles.valueBox}>
      <Text style={styles.valueLabel}>{t('collection.marketValue')}</Text>
      {unit === null ? (
        <Text style={styles.valueMuted}>{t('collection.noPrice')}</Text>
      ) : (
        <>
          <Text style={styles.valueBig}>
            {formatDkk(unit * quantity)}
            {quantity > 1 ? (
              <Text style={styles.valueMuted}>
                {'  '}({formatDkk(unit)} {t('collection.each')})
              </Text>
            ) : null}
          </Text>
          {paidEach !== null && (
            <Text style={[styles.valueDelta, unit >= paidEach ? styles.gain : styles.loss]}>
              {t('collection.gainLossLabel')}: {formatDkk((unit - paidEach) * quantity, true)}
            </Text>
          )}
          {info.disagree && info.cardmarket !== null && info.tcgplayer !== null && (
            <Text style={styles.valueWarning}>
              ⚠ {t('price.disagree')} Cardmarket {formatDkk(info.cardmarket)} · TCGplayer {formatDkk(info.tcgplayer)}
            </Text>
          )}
          <PriceSourceLine info={info} />
          <Text style={styles.valueNote}>{t('collection.priceNote')}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  valueBox: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    gap: 3,
    marginTop: 4,
  },
  valueLabel: {
    color: colors.textMuted,
    fontSize: 13,
  },
  valueBig: {
    color: colors.primary,
    fontSize: 22,
    fontWeight: '800',
  },
  valueMuted: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '400',
  },
  valueDelta: {
    fontSize: 14,
  },
  valueWarning: {
    color: colors.warning,
    fontSize: 12,
    marginTop: 4,
  },
  valueNote: {
    color: colors.textMuted,
    fontSize: 11,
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
  photoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  thumb: {
    width: 44,
    height: 62,
    borderRadius: 4,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  thumbActive: {
    borderColor: colors.primary,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 11,
  },
  notesInput: {
    minHeight: 80,
  },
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
