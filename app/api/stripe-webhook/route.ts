import { revalidateTag } from 'next/cache';
import type Stripe from 'stripe';
import { STORE_TAG } from '@/lib/euro/store';
import { countDownStock, getShop } from '@/lib/euro/stripe';

// Stripe calls this when an order is paid: README.md, "Stock"
export async function POST(request: Request) {
  const shop = getShop();
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!shop || !secret) {
    console.error('Stripe webhook: STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET is missing.');
    return new Response('Not configured', { status: 503 });
  }

  let event: Stripe.Event;
  try {
    event = await shop.stripe.webhooks.constructEventAsync(await request.text(), request.headers.get('stripe-signature') ?? '', secret);
  } catch {
    return new Response('Bad signature', { status: 400 });
  }

  // The second one is for payment methods that take days to confirm
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    await countDownStock(shop, event.data.object);   // an error is a 500: Stripe tries again
    revalidateTag(STORE_TAG, { expire: 0 });
  }
  return new Response('OK');
}
