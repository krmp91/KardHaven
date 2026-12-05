import TCGdex from '@tcgdex/sdk';

// React Native defines a global `window` for library compatibility, which makes
// TCGdex's SDK think it's running in a browser and try to use real localStorage/
// sessionStorage for its request cache — neither exists in RN, so it throws.
// A tiny in-memory Storage shim is enough; it's only used as a cache.
class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  get length() {
    return this.store.size;
  }
  clear() {
    this.store.clear();
  }
  getItem(key: string) {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  key(index: number) {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
  setItem(key: string, value: string) {
    this.store.set(key, value);
  }
}

const globalAny = globalThis as any;
if (typeof globalAny.localStorage === 'undefined') {
  globalAny.localStorage = new MemoryStorage();
}
if (typeof globalAny.sessionStorage === 'undefined') {
  globalAny.sessionStorage = new MemoryStorage();
}

export const tcgdex = new TCGdex('en');

export function cardImageUrl(
  image: string | null | undefined,
  quality: 'low' | 'high' = 'high',
  extension: 'webp' | 'png' = 'webp'
) {
  if (!image) return undefined;
  // Cards TCGdex has no image for get one from pokemontcg.io or TCGplayer instead (see
  // scripts/match-images.mjs). Those are stored as complete URLs to the small image.
  // pokemontcg.io now also hands out Scrydex links, which end in /small or /large.
  if (/^https:\/\/images\.scrydex\.com\/.*\/(small|large)$/.test(image)) {
    return image.replace(/\/(small|large)$/, quality === 'low' ? '/small' : '/large');
  }
  if (/\.(png|jpg)$/.test(image)) {
    if (quality === 'low') return image;
    return image.replace(/_200w\.jpg$/, '_in_1000x1000.jpg').replace(/\.png$/, '_hires.png');
  }
  return `${image}/${quality}.${extension}`;
}
