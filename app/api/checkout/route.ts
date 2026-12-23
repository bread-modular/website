import { revalidateTag } from 'next/cache';
import { ORDER_EMAIL, parseCart } from '@/lib/euro/checkout';
import { STORE_TAG } from '@/lib/euro/store';
import { createCheckout, getShop } from '@/lib/euro/stripe';

const fail = (error: string, status: number) => Response.json({ error }, { status });
const CLOSED = `Checkout is not available right now. Please write to ${ORDER_EMAIL}.`;

// Turns the cart into a Stripe Checkout page. The browser sends modules and
// quantities only: prices and stock are looked up here.
export async function POST(request: Request) {
  // Stripe sends the buyer back to the site they came from, and only our own pages may ask
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return fail('Please check out on our website.', 403);

  const cart = parseCart(await request.json().catch(() => null));
  if (!cart) return fail('This cart is not valid. Please add the modules again.', 400);

  const shop = getShop();
  if (!shop) return fail(CLOSED, 503);
  try {
    const result = await createCheckout(shop, cart, origin);
    if ('url' in result) return Response.json(result);
    revalidateTag(STORE_TAG, { expire: 0 });   // the pages showed an old stock
    return fail(result.problem, 409);
  } catch (error) {
    console.error('Stripe checkout:', error);
    return fail(CLOSED, 502);
  }
}
