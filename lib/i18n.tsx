import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, ReactNode } from 'react';

export type Language = 'da' | 'en';

const STORAGE_KEY = 'kardhaven-language';

const translations = {
  da: {
    login: {
      signIn: 'Log ind',
      signUp: 'Opret bruger',
      emailPlaceholder: 'Email',
      passwordPlaceholder: 'Adgangskode',
      confirmEmailNotice: 'Tjek din e-mail for at bekræfte din konto, og log derefter ind.',
      newUserPrompt: 'Ny bruger? Opret konto',
      hasAccountPrompt: 'Har du allerede en konto? Log ind',
      errorCredentials: 'Forkert email eller adgangskode.',
      errorNotConfirmed: 'Du skal først bekræfte din email. Tjek din indbakke.',
      errorExists: 'Der findes allerede en bruger med den email. Log ind i stedet.',
      errorShortPassword: 'Adgangskoden skal være mindst 6 tegn.',
      errorEmail: 'Emailen ser ikke rigtig ud.',
      errorRateLimit: 'For mange forsøg. Vent et øjeblik og prøv igen.',
      errorNetwork: 'Ingen forbindelse. Tjek dit internet og prøv igen.',
    },
    tabs: {
      collection: 'Samling',
      search: 'Søg',
      wishlist: 'Ønskeliste',
      profile: 'Profil',
    },
    collection: {
      loadError: 'Kunne ikke hente din samling.',
      empty: 'Din samling er tom. Søg efter et kort under Søg-fanen for at tilføje det.',
      unknownCard: 'Ukendt kort',
      notFound: 'Kortet blev ikke fundet i din samling.',
      conditionLabel: 'Stand',
      conditionNone: 'Ikke angivet',
      purchasePriceLabel: 'Købspris pr. stk. (kr.)',
      purchaseDateLabel: 'Købsdato',
      purchaseDatePlaceholder: 'DD-MM-ÅÅÅÅ',
      today: 'I dag',
      invalidPrice: 'Købsprisen skal være et tal, fx 49,95.',
      invalidDate: 'Købsdatoen skal skrives som DD-MM-ÅÅÅÅ, fx 14-11-2026.',
      saveButton: 'Gem',
      saveError: 'Kunne ikke gemme. Prøv igen.',
      deleteButton: 'Fjern fra samling',
      deleteConfirmTitle: 'Fjern kort',
      deleteConfirmMessage: 'Er du sikker på, at du vil fjerne dette kort fra din samling?',
      deleteConfirmCancel: 'Annuller',
      deleteConfirmConfirm: 'Fjern',
      deleteError: 'Kunne ikke fjerne kortet. Prøv igen.',
      totalValue: 'Samlet værdi',
      totalPaid: 'Købt for',
      gainLoss: 'Gevinst/tab',
      cardsCount: 'kort',
      distinctCount: 'forskellige',
      withoutPrice: 'uden pris',
      filterAll: 'Alle',
      filterDuplicates: 'Dubletter',
      sortNewest: 'Nyeste',
      sortValue: 'Værdi',
      sortName: 'Navn',
      noDuplicates: 'Du har ingen dubletter endnu.',
      youOwn: 'Du har',
      copies: 'stk.',
      filterPlaceholder: 'Find i samlingen...',
      noMatches: 'Ingen kort i samlingen passer.',
      marketValue: 'Markedsværdi',
      each: 'pr. stk.',
      noPrice: 'Ingen pris fundet endnu',
      priceNote: 'Cardmarket-pris for et ugraderet kort i god stand. Opdateres dagligt.',
      gainLossLabel: 'Gevinst/tab i alt',
      gradedLabel: 'Graderet',
      raw: 'Rå',
      graded: 'Graderet',
      gradingCompanyLabel: 'Graderingsselskab',
      gradeLabel: 'Karakter',
      gradePlaceholder: 'fx 9 eller 9.5',
      gradingMissing: 'Vælg et graderingsselskab og skriv karakteren.',
      locationLabel: 'Placering',
      locationNone: 'Ingen',
      locationNew: '+ Ny placering',
      locationNewPlaceholder: 'fx Mappe 1, side 4',
      locationAdd: 'Tilføj',
      locationError: 'Kunne ikke oprette placeringen.',
      notesLabel: 'Noter',
      notesPlaceholder: 'Personlige noter om kortet',
      takePhoto: '📷 Tag billede',
      choosePhoto: 'Vælg billede',
      photoHint: 'Tryk på et billede for at vise det. Hold fingeren på dit eget billede for at slette det.',
      photoError: 'Billedet kunne ikke gemmes. Prøv igen.',
      photoDeleteTitle: 'Slet dette billede?',
      photoDeleteConfirm: 'Slet',
      cameraDenied: 'KardHaven har ikke adgang til kameraet. Du kan give adgang i telefonens indstillinger.',
    },
    search: {
      placeholder: 'Søg efter et kort...',
      all: 'Alle',
      numberPlaceholder: 'Nr.',
      failed: 'Søgningen fejlede. Prøv igen.',
      noResults: 'Ingen kort fundet.',
      prompt: 'Søg efter et Pokémon-kort ovenfor.',
      quickAddCondition: 'Hvilken stand er kortet i?',
      quickAddSkip: 'Ved ikke – spring over',
      anySet: 'Alle sæt',
      pickSet: 'Vælg et sæt',
      close: 'Luk',
      browseSets: 'Gennemse sæt',
      showWholeSet: 'Vis hele',
      promptInSet: 'Søg efter et kort i det valgte sæt.',
    },
    price: {
      trend: 'Trend',
      avg30: 'Gns. 30 dage',
      avg7: 'Gns. 7 dage',
      avg1: 'Gns. i går',
      low: 'Laveste udbud',
      market: 'Marked',
      lowShort: 'Laveste',
      firstEdition: '1. udgave',
      firstEditionHolo: '1. udgave holo',
      unlimited: 'Unlimited',
      unlimitedHolo: 'Unlimited holo',
      basisNormal: 'Cardmarkets trendpris · tryk for alle priser',
      basisHolo: 'Cardmarkets trendpris for holo · tryk for alle priser',
      conditionNote:
        'Cardmarkets tal dækker alle stande samlet – en pris kun for Near Mint findes ikke i disse data endnu. "Laveste udbud" er det billigste kort til salg, ofte i dårlig stand.',
      openCardmarket: 'Åbn på Cardmarket',
    },
    sets: {
      title: 'Sæt',
      searchPlaceholder: 'Find et sæt (navn, serie eller kode)…',
      loadError: 'Kunne ikke hente sættene.',
      none: 'Ingen sæt fundet.',
      cards: 'kort',
      youHave: 'Du har',
      allCards: 'Alle kort',
      missing: 'Mangler',
      allOwned: 'Du har alle kort i sættet!',
      noCards: 'Ingen kort i dette sæt.',
    },
    wishlist: {
      empty: 'Din ønskeliste er tom. Åbn et kort under Søg-fanen for at sætte det på listen.',
      loadError: 'Kunne ikke hente din ønskeliste.',
      removeError: 'Kortet kunne ikke fjernes. Prøv igen.',
      add: '♡ Sæt på ønskeliste',
      remove: '♥ På ønskelisten – fjern',
      total: 'Pris for hele listen',
    },
    stats: {
      title: 'Statistik',
      open: 'Se statistik ›',
      mostValuable: 'Mest værdifulde kort',
      bySet: 'Værdi pr. sæt',
      bestBuys: 'Bedste køb',
      worstBuys: 'Dårligste køb',
      noPrices: 'Ingen priser endnu.',
      noDeals: 'Skriv købspriser på dine kort for at se dette.',
    },
    profile: {
      signOut: 'Log ud',
      language: 'Sprog',
    },
    card: {
      languageLabel: 'Kortets sprog',
      loadErrorPrefix: 'Kunne ikke hente kortet',
      notFound: 'Kortet blev ikke fundet.',
      variantLabel: 'Variant',
      quantityLabel: 'Antal',
      addButton: 'Tilføj til samling',
      addSuccess: 'Tilføjet til din samling ✅',
      addError: 'Noget gik galt. Prøv igen.',
      imageError: 'Billedet kunne ikke indlæses (netværk?)',
    },
    finish: {
      normal: 'Normal',
      holo: 'Holo',
      reverse_holo: 'Reverse holo',
      other: 'Andet',
    },
  },
  en: {
    login: {
      signIn: 'Sign in',
      signUp: 'Create account',
      emailPlaceholder: 'Email',
      passwordPlaceholder: 'Password',
      confirmEmailNotice: 'Check your email to confirm your account, then sign in.',
      newUserPrompt: 'New user? Create an account',
      hasAccountPrompt: 'Already have an account? Sign in',
      errorCredentials: 'Wrong email or password.',
      errorNotConfirmed: 'Confirm your email first. Check your inbox.',
      errorExists: 'There is already an account with that email. Sign in instead.',
      errorShortPassword: 'The password must be at least 6 characters.',
      errorEmail: "That email doesn't look right.",
      errorRateLimit: 'Too many attempts. Wait a moment and try again.',
      errorNetwork: 'No connection. Check your internet and try again.',
    },
    tabs: {
      collection: 'Collection',
      search: 'Search',
      wishlist: 'Wishlist',
      profile: 'Profile',
    },
    collection: {
      loadError: "Couldn't load your collection.",
      empty: 'Your collection is empty. Search for a card under the Search tab to add one.',
      unknownCard: 'Unknown card',
      notFound: 'This item was not found in your collection.',
      conditionLabel: 'Condition',
      conditionNone: 'Not set',
      purchasePriceLabel: 'Purchase price each (DKK)',
      purchaseDateLabel: 'Purchase date',
      purchaseDatePlaceholder: 'DD-MM-YYYY',
      today: 'Today',
      invalidPrice: 'The purchase price must be a number, e.g. 49.95.',
      invalidDate: 'Write the purchase date as DD-MM-YYYY, e.g. 14-11-2026.',
      saveButton: 'Save',
      saveError: "Couldn't save. Try again.",
      deleteButton: 'Remove from collection',
      deleteConfirmTitle: 'Remove card',
      deleteConfirmMessage: 'Are you sure you want to remove this card from your collection?',
      deleteConfirmCancel: 'Cancel',
      deleteConfirmConfirm: 'Remove',
      deleteError: "Couldn't remove the card. Try again.",
      totalValue: 'Total value',
      totalPaid: 'Paid',
      gainLoss: 'Gain/loss',
      cardsCount: 'cards',
      distinctCount: 'different',
      withoutPrice: 'without a price',
      filterAll: 'All',
      filterDuplicates: 'Duplicates',
      sortNewest: 'Newest',
      sortValue: 'Value',
      sortName: 'Name',
      noDuplicates: "You don't have any duplicates yet.",
      youOwn: 'You own',
      copies: 'copies',
      filterPlaceholder: 'Find in your collection...',
      noMatches: 'No cards in your collection match.',
      marketValue: 'Market value',
      each: 'each',
      noPrice: 'No price found yet',
      priceNote: 'Cardmarket price for an ungraded card in good condition. Updated daily.',
      gainLossLabel: 'Total gain/loss',
      gradedLabel: 'Graded',
      raw: 'Raw',
      graded: 'Graded',
      gradingCompanyLabel: 'Grading company',
      gradeLabel: 'Grade',
      gradePlaceholder: 'e.g. 9 or 9.5',
      gradingMissing: 'Pick a grading company and enter the grade.',
      locationLabel: 'Location',
      locationNone: 'None',
      locationNew: '+ New location',
      locationNewPlaceholder: 'e.g. Binder 1, page 4',
      locationAdd: 'Add',
      locationError: "Couldn't create the location.",
      notesLabel: 'Notes',
      notesPlaceholder: 'Personal notes about this card',
      takePhoto: '📷 Take photo',
      choosePhoto: 'Choose photo',
      photoHint: 'Tap a picture to show it. Press and hold your own photo to delete it.',
      photoError: "The photo couldn't be saved. Try again.",
      photoDeleteTitle: 'Delete this photo?',
      photoDeleteConfirm: 'Delete',
      cameraDenied: "KardHaven can't use the camera. You can allow it in your phone's settings.",
    },
    search: {
      placeholder: 'Search for a card...',
      all: 'All',
      numberPlaceholder: 'No.',
      failed: 'The search failed. Try again.',
      noResults: 'No cards found.',
      prompt: 'Search for a Pokémon card above.',
      quickAddCondition: 'What condition is the card in?',
      quickAddSkip: "Don't know – skip",
      anySet: 'All sets',
      pickSet: 'Pick a set',
      close: 'Close',
      browseSets: 'Browse sets',
      showWholeSet: 'Show all of',
      promptInSet: 'Search for a card in the chosen set.',
    },
    price: {
      trend: 'Trend',
      avg30: '30-day avg.',
      avg7: '7-day avg.',
      avg1: 'Yesterday avg.',
      low: 'Lowest offer',
      market: 'Market',
      lowShort: 'Lowest',
      firstEdition: '1st edition',
      firstEditionHolo: '1st edition holo',
      unlimited: 'Unlimited',
      unlimitedHolo: 'Unlimited holo',
      basisNormal: "Cardmarket's trend price · tap for all prices",
      basisHolo: "Cardmarket's holo trend price · tap for all prices",
      conditionNote:
        "Cardmarket's numbers cover all conditions together – a Near Mint-only price isn't in this data yet. \"Lowest offer\" is the cheapest copy for sale, often in poor condition.",
      openCardmarket: 'Open on Cardmarket',
    },
    sets: {
      title: 'Sets',
      searchPlaceholder: 'Find a set (name, series or code)…',
      loadError: "Couldn't load the sets.",
      none: 'No sets found.',
      cards: 'cards',
      youHave: 'You have',
      allCards: 'All cards',
      missing: 'Missing',
      allOwned: 'You have every card in this set!',
      noCards: 'No cards in this set.',
    },
    wishlist: {
      empty: 'Your wishlist is empty. Open a card under the Search tab to add it.',
      loadError: "Couldn't load your wishlist.",
      removeError: "Couldn't remove the card. Try again.",
      add: '♡ Add to wishlist',
      remove: '♥ On your wishlist – remove',
      total: 'Price for the whole list',
    },
    stats: {
      title: 'Statistics',
      open: 'See statistics ›',
      mostValuable: 'Most valuable cards',
      bySet: 'Value by set',
      bestBuys: 'Best buys',
      worstBuys: 'Worst buys',
      noPrices: 'No prices yet.',
      noDeals: 'Add purchase prices to your cards to see this.',
    },
    profile: {
      signOut: 'Sign out',
      language: 'Language',
    },
    card: {
      languageLabel: "Card's language",
      loadErrorPrefix: "Couldn't load the card",
      notFound: 'Card not found.',
      variantLabel: 'Variant',
      quantityLabel: 'Quantity',
      addButton: 'Add to collection',
      addSuccess: 'Added to your collection ✅',
      addError: 'Something went wrong. Try again.',
      imageError: "The image couldn't load (network?)",
    },
    finish: {
      normal: 'Normal',
      holo: 'Holo',
      reverse_holo: 'Reverse holo',
      other: 'Other',
    },
  },
} as const;

type Translations = typeof translations.da;

function get(obj: any, path: string): string {
  return path.split('.').reduce((acc, part) => (acc ? acc[part] : undefined), obj) ?? path;
}

type LanguageContextValue = {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
};

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>('da');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (stored === 'da' || stored === 'en') {
        setLanguageState(stored);
      }
    });
  }, []);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => {});
  };

  const t = (key: string) => get(translations[language], key);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}

export type { Translations };
