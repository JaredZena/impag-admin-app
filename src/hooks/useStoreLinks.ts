import { STORE_BASE_URL, useStoreFile } from '@/hooks/useStoreFile';

export { STORE_BASE_URL };

export interface StoreLink {
  handle: string;
  title: string;
}

// Backend product id -> storefront pages (public/backend-links.json).
// null while loading.
export const useStoreLinks = (productId: string | number): StoreLink[] | null =>
  useStoreFile<StoreLink>('backend-links.json', productId);
