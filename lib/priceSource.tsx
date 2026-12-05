import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { DEFAULT_PRICE_SOURCE, isPriceSource, PriceSource } from './prices';

// Which source the collection value uses, saved on the phone like the app language.

const STORAGE_KEY = 'priceSource';

type PriceSourceContextValue = {
  source: PriceSource;
  setSource: (source: PriceSource) => void;
};

const PriceSourceContext = createContext<PriceSourceContextValue | undefined>(undefined);

export function PriceSourceProvider({ children }: { children: ReactNode }) {
  const [source, setSourceState] = useState<PriceSource>(DEFAULT_PRICE_SOURCE);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (isPriceSource(stored)) setSourceState(stored);
      })
      .catch(() => {});
  }, []);

  const setSource = (next: PriceSource) => {
    setSourceState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  };

  return <PriceSourceContext.Provider value={{ source, setSource }}>{children}</PriceSourceContext.Provider>;
}

export function usePriceSource() {
  const context = useContext(PriceSourceContext);
  if (!context) throw new Error('usePriceSource must be used within a PriceSourceProvider');
  return context;
}
