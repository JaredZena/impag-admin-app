import { useStoreFile } from '@/hooks/useStoreFile';

/** The first linked page's description rows, one per line
 * (public/backend-descriptions.json, ~130 KB: only the product detail screen
 * asks for it). undefined while loading, '' when the page has none. */
export const useStoreDescription = (productId: string | number): string | undefined => {
  const pages = useStoreFile<{ handle: string; text: string }>('backend-descriptions.json', productId);
  return pages === null ? undefined : (pages[0]?.text ?? '');
};
