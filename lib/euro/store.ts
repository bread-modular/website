import { unstable_cache } from 'next/cache';
import type { Store } from './checkout';
import { fetchStore, getShop } from './stripe';

export const STORE_TAG = 'store';

const cachedStore = unstable_cache(async (mode: string) => {
  const shop = getShop();
  if (shop?.mode !== mode) throw new Error('Stripe is not configured');
  return fetchStore(shop);
}, ['store'], { revalidate: 60, tags: [STORE_TAG] });

// Prices, stock and shipping, at most a minute old. null: no payments here, or
// Stripe does not answer. Checkout itself always asks Stripe again.
export async function getStore(): Promise<Store | null> {
  const shop = getShop();
  if (!shop) return null;
  try {
    return await cachedStore(shop.mode);
  } catch (error) {
    console.error('Stripe:', error);
    return null;
  }
}
