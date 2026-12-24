// What a publish left out: products the team wants to sell online that the
// store still can't sell, and prices it held back.

import { loadStoreFile } from '@/hooks/useStoreFile';
import type { StoreLink } from '@/hooks/useStoreLinks';
import { holdLabel, saleReasonLabel, type PriceHold, type SaleStatusEntry } from './onlineSale';

export interface LeftOut {
  productId: string;
  title: string;
  why: string;
  key: string; // changes when the reason or the price does
}

export const listLeftOut = (
  statuses: Record<string, SaleStatusEntry[]>,
  holds: Record<string, PriceHold[]>,
  links: Record<string, StoreLink[]>,
): LeftOut[] => {
  const out: LeftOut[] = [];
  for (const productId of new Set([...Object.keys(holds), ...Object.keys(statuses)])) {
    const hold = holds[productId]?.[0];
    // 'disabled' = the switch is off, so nobody is waiting for it.
    const blocked = statuses[productId]?.find((s) => !s.buyable && !s.reasons.includes('disabled'));
    if (!hold && !blocked) continue;
    const handle = hold?.handle ?? blocked!.handle;
    const pages = links[productId] ?? [];
    out.push({
      productId,
      title: (pages.find((p) => p.handle === handle) ?? pages[0])?.title || handle,
      why: hold ? holdLabel(hold) : blocked!.reasons.map(saleReasonLabel).join('; '),
      key: hold ? `${productId}:${hold.kind}:${hold.price}` : `${productId}:${blocked!.reasons.join()}`,
    });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title, 'es'));
};

export const loadLeftOut = async (): Promise<LeftOut[]> => {
  const [statuses, holds, links] = await Promise.all([
    loadStoreFile<SaleStatusEntry>('sale-status.json'),
    loadStoreFile<PriceHold>('price-holds.json'),
    loadStoreFile<StoreLink>('backend-links.json'),
  ]);
  return listLeftOut(statuses, holds, links);
};
