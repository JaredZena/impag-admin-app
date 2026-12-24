import { useStoreFile } from '@/hooks/useStoreFile';
import type { PriceHold, SaleStatusEntry } from '@/utils/onlineSale';

// What the store actually sells (public/sale-status.json).
// null while loading, [] when the store has no status for this product yet.
export const useSaleStatus = (productId: string | number): SaleStatusEntry[] | null =>
  useStoreFile<SaleStatusEntry>('sale-status.json', productId);

// Prices the last publish left out (public/price-holds.json).
const NONE: PriceHold[] = [];
export const usePriceHolds = (productId: string | number): PriceHold[] =>
  useStoreFile<PriceHold>('price-holds.json', productId) ?? NONE;
