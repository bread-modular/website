import { getStore } from '@/lib/euro/store';

export const dynamic = 'force-dynamic';

// Prices, stock and shipping for the cart
export async function GET() {
  const store = await getStore();
  return Response.json(store, { status: store ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
