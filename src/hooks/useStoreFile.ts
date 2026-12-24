import { useEffect, useState } from 'react';

export const STORE_BASE_URL = 'https://www.todoparaelcampo.com.mx';

// The JSON files each publish writes on the store (public/*.json), keyed by
// backend product id. Fetched once, shared by every row, and fetched again
// when a publish reaches the store, so the screen doesn't need a reload.
export type StoreFile =
  | 'backend-links.json'
  | 'backend-descriptions.json'
  | 'sale-status.json'
  | 'price-holds.json';

type ById<T> = Record<string, T[]>;

const cache = new Map<StoreFile, Promise<ById<unknown>>>();
const listeners = new Set<() => void>();

// A missing file, a 404 or the store's HTML page all read as "nothing".
export const loadStoreFile = <T,>(file: StoreFile): Promise<ById<T>> => {
  let data = cache.get(file);
  if (!data) {
    data = fetch(`${STORE_BASE_URL}/${file}`)
      .then((res): Promise<unknown> | null => (res.ok ? res.json() : null))
      .then((all) => (all && typeof all === 'object' && !Array.isArray(all) ? (all as ById<unknown>) : {}))
      .catch(() => ({}));
    cache.set(file, data);
  }
  return data as Promise<ById<T>>;
};

export const refreshStoreFiles = () => {
  cache.clear();
  listeners.forEach((notify) => notify());
};

/** This product's entries; null while loading. A refresh keeps the old ones until the new ones arrive. */
export const useStoreFile = <T,>(file: StoreFile, productId: string | number): T[] | null => {
  const [entries, setEntries] = useState<T[] | null>(null);

  useEffect(() => {
    let active = true;
    const read = () => {
      const request = loadStoreFile<T>(file);
      request.then((all) => {
        // A slow answer from before a refresh must not win over the new one.
        if (!active || cache.get(file) !== request) return;
        const own = all[String(productId)];
        setEntries(Array.isArray(own) ? own : []);
      });
    };
    read();
    listeners.add(read);
    return () => {
      active = false;
      listeners.delete(read);
    };
  }, [file, productId]);

  return entries;
};
