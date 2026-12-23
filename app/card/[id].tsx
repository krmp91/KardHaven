import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LivePricing, PriceDetails } from '../../components/PriceDetails';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/AuthProvider';
import { CARD_CONDITIONS, CARD_LANGUAGES, CardCondition, CardFinish, CardLanguage } from '../../lib/catalog';
import { useLanguage } from '../../lib/i18n';
import { CardPriceHistory } from '../../components/PriceHistory';
import { PriceSourceLine } from '../../components/PriceSourceLine';
import { CardPrice, formatDkk, priceInfo, tcgplayerFields } from '../../lib/prices';
import { usePriceSource } from '../../lib/priceSource';
import { englishNameFor, loadSpeciesNames } from '../../lib/speciesNames';
import { supabase } from '../../lib/supabase';
import { cardImageUrl, tcgdex } from '../../lib/tcgdex';
import { colors } from '../../lib/theme';

type CardRow = {
  id: string;
  tcgdex_id: string;
  catalog_language: string;
  name: string;
  number: string | null;
  rarity: string | null;
  image_url: string | null;
  category: string | null;
  dex_ids: number[] | null;
  sets: { name: string; name_en: string | null } | null;
};

type TCGdexVariants = {
  normal?: boolean;
  holo?: boolean;
  reverse?: boolean;
  firstEdition?: boolean;
  wPromo?: boolean;
};

// How long to wait for TCGdex's variant list before keeping the plain "Normal" option.
const VARIANTS_TIMEOUT_MS = 8000;

function availableFinishes(variants: TCGdexVariants | null): CardFinish[] {
  if (!variants) return ['normal'];
  const finishes: CardFinish[] = [];
  if (variants.normal) finishes.push('normal');
  if (variants.holo) finishes.push('holo');
  if (variants.reverse) finishes.push('reverse_holo');
  if (finishes.length === 0) finishes.push('other');
  return finishes;
}

export default function CardDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const { t } = useLanguage();
  const { source: priceSource } = usePriceSource();
  // Android draws its navigation bar on top of the app, so bottom content needs the inset.
  const insets = useSafeAreaInsets();

  const [card, setCard] = useState<CardRow | null>(null);
  const [finishes, setFinishes] = useState<CardFinish[]>(['normal']);
  const [variantsLoading, setVariantsLoading] = useState(false);
  // Cardmarket's price from the same TCGdex answer as the variants (EUR, shown in DKK).
  const [livePrice, setLivePrice] = useState<CardPrice | undefined>(undefined);
  // All of TCGdex's prices for the card, shown when the market value is tapped.
  const [livePricing, setLivePricing] = useState<LivePricing | null>(null);
  const [showPrices, setShowPrices] = useState(false);
  const [englishName, setEnglishName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [finish, setFinish] = useState<CardFinish>('normal');
  const [condition, setCondition] = useState<CardCondition | null>(null);
  const [cardLanguage, setCardLanguage] = useState<CardLanguage>('EN');
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [addResult, setAddResult] = useState<'ok' | 'error' | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [wished, setWished] = useState(false);
  const [wishBusy, setWishBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('wishlists')
      .select('id')
      .eq('card_id', id)
      .limit(1)
      .then(({ data }) => {
        if (!cancelled) setWished((data ?? []).length > 0);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);

      const { data, error: fetchError } = await supabase
        .from('cards')
        .select('id, tcgdex_id, catalog_language, name, number, rarity, image_url, category, dex_ids, sets(name, name_en)')
        .eq('id', id)
        .single();

      if (cancelled) return;
      if (fetchError || !data) {
        setError(t('card.notFound'));
        setLoading(false);
        return;
      }

      const fetched = data as unknown as CardRow;
      setCard(fetched);
      setCardLanguage(fetched.catalog_language.toUpperCase() as CardLanguage);
      loadSpeciesNames([fetched.dex_ids?.[0]]).then((names) => {
        if (!cancelled) setEnglishName(englishNameFor(fetched, names));
      });
      // Show the card right away; the variants below arrive from TCGdex afterwards,
      // so a slow or unreachable TCGdex no longer holds the whole page.
      setLoading(false);

      // Variant availability (normal/holo/reverse) isn't stored in our catalog — fetch
      // it live from TCGdex, in the same language/id as this specific printing.
      setVariantsLoading(true);
      try {
        tcgdex.setLang(fetched.catalog_language as any);
        const live = await Promise.race([
          tcgdex.card.get(fetched.tcgdex_id),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('TCGdex timeout')), VARIANTS_TIMEOUT_MS)
          ),
        ]);
        const liveFinishes = availableFinishes((live as any)?.variants ?? null);
        const cm = (live as any)?.pricing?.cardmarket;
        const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : null);
        if (!cancelled) setLivePricing((live as any)?.pricing ?? null);
        const tcgp = (live as any)?.pricing?.tcgplayer;
        if ((cm || tcgp) && !cancelled) {
          setLivePrice({
            card_id: fetched.id,
            currency: cm?.unit ?? 'EUR',
            trend: num(cm?.trend),
            avg30: num(cm?.avg30),
            low: num(cm?.low),
            trend_holo: num(cm?.['trend-holo']),
            avg30_holo: num(cm?.['avg30-holo']),
            source_updated_at: cm?.updated ?? null,
            ...tcgplayerFields(tcgp),
            fetched_at: new Date().toISOString(),
          });
        }
        if (!cancelled) {
          setFinishes(liveFinishes);
          // Keep what the user already picked if this card has it.
          setFinish((current) => (liveFinishes.includes(current) ? current : liveFinishes[0]));
        }
      } catch (err) {
        console.warn('Failed to fetch live variants:', fetched.tcgdex_id, err);
        // Not fatal — fall back to a single generic finish option.
      } finally {
        tcgdex.setLang('en');
        if (!cancelled) setVariantsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!session) {
    return <Redirect href="/login" />;
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (error || !card) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{error ?? t('card.notFound')}</Text>
      </View>
    );
  }

  const handleAdd = async () => {
    setAdding(true);
    setAddResult(null);

    const { error: insertError } = await supabase.from('collection_items').insert({
      user_id: session!.user.id,
      card_id: card.id,
      quantity,
      variant: finish,
      condition,
      language: cardLanguage,
    });

    if (insertError) {
      console.error('collection_items insert error:', insertError);
    }

    setAdding(false);
    setAddResult(insertError ? 'error' : 'ok');
  };

  const toggleWish = async () => {
    setWishBusy(true);
    const { error: wishError } = wished
      ? await supabase.from('wishlists').delete().eq('card_id', card.id)
      : await supabase.from('wishlists').insert({ user_id: session!.user.id, card_id: card.id });
    setWishBusy(false);
    if (wishError) {
      console.error('wishlists toggle error:', wishError);
      setAddResult('error');
      return;
    }
    setWished(!wished);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: 20 + insets.bottom }]}
    >
      {card.image_url && !imageFailed ? (
        <Image
          source={{ uri: cardImageUrl(card.image_url, 'high') }}
          style={styles.image}
          resizeMode="contain"
          onError={(e) => {
            console.warn('Failed to load card image:', card.image_url, e.nativeEvent.error);
            setImageFailed(true);
          }}
        />
      ) : card.image_url && imageFailed ? (
        <View style={[styles.image, styles.imageFallback]}>
          <Text style={styles.error}>{t('card.imageError')}</Text>
        </View>
      ) : null}

      <Text style={styles.name}>{englishName ?? card.name}</Text>
      {englishName && <Text style={styles.setName}>{card.name}</Text>}
      <Text style={styles.setName}>
        {card.sets?.name_en ?? card.sets?.name} · #{card.number}
      </Text>
      {card.rarity && <Text style={styles.rarity}>{card.rarity}</Text>}
      {(() => {
        const info = priceInfo(livePrice, finish, priceSource);
        const unit = info.value;
        if (unit === null && !livePricing) return null;
        return (
          <>
            <Pressable onPress={() => setShowPrices((v) => !v)} hitSlop={8}>
              <Text style={styles.price}>
                {unit === null ? t('collection.noPrice') : `${t('collection.marketValue')}: ${formatDkk(unit)}`}{' '}
                <Text style={styles.priceToggle}>{showPrices ? '▴' : '▾'}</Text>
              </Text>
              {unit !== null && (
                <Text style={styles.priceBasis}>
                  {t(
                    info.source === 'tcgplayer'
                      ? 'price.basisTcgplayer'
                      : finish === 'holo' || finish === 'reverse_holo'
                        ? 'price.basisHolo'
                        : 'price.basisNormal'
                  )}
                </Text>
              )}
              <PriceSourceLine info={info} />
              {info.disagree && info.cardmarket !== null && info.tcgplayer !== null && (
                <Text style={styles.priceWarning}>
                  ⚠ {t('price.disagree')} Cardmarket {formatDkk(info.cardmarket)} · TCGplayer {formatDkk(info.tcgplayer)}
                </Text>
              )}
            </Pressable>
            {showPrices && livePricing && (
              <PriceDetails pricing={livePricing} searchName={englishName ?? card.name} usedSource={info.source} />
            )}
          </>
        );
      })()}

      <CardPriceHistory cardId={card.id} variant={finish} />

      <View style={styles.section}>
        <View style={styles.titleRow}>
          <Text style={styles.sectionTitle}>{t('card.variantLabel')}</Text>
          {variantsLoading && <ActivityIndicator size="small" color={colors.textMuted} />}
        </View>
        <View style={styles.chipRow}>
          {finishes.map((f) => (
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

      <Pressable style={styles.addButton} onPress={handleAdd} disabled={adding}>
        {adding ? (
          <ActivityIndicator color={colors.onAccent} />
        ) : (
          <Text style={styles.addButtonText}>{t('card.addButton')}</Text>
        )}
      </Pressable>

      <Pressable style={styles.wishButton} onPress={toggleWish} disabled={wishBusy}>
        <Text style={[styles.wishButtonText, wished && styles.wishButtonTextActive]}>
          {t(wished ? 'wishlist.remove' : 'wishlist.add')}
        </Text>
      </Pressable>

      {addResult === 'ok' && <Text style={styles.success}>{t('card.addSuccess')}</Text>}
      {addResult === 'error' && <Text style={styles.error}>{t('card.addError')}</Text>}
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
    width: '80%',
    aspectRatio: 5 / 7,
  },
  imageFallback: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  name: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  setName: {
    color: colors.textMuted,
  },
  rarity: {
    color: colors.favorite,
    fontWeight: '600',
  },
  priceToggle: {
    color: colors.textMuted,
    fontSize: 14,
  },
  priceWarning: {
    color: colors.warning,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 2,
  },
  priceBasis: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
  },
  price: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: 16,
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  addButton: {
    marginTop: 20,
    width: '100%',
    backgroundColor: colors.success,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
  },
  addButtonText: {
    color: colors.onAccent,
    fontWeight: '700',
  },
  wishButton: {
    width: '100%',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  wishButtonText: {
    color: colors.text,
  },
  wishButtonTextActive: {
    color: colors.favorite,
    fontWeight: '700',
  },
  success: {
    color: colors.success,
    fontWeight: '600',
  },
  error: {
    color: colors.warning,
    textAlign: 'center',
  },
});
