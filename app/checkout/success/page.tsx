import type { Metadata } from 'next';
import Link from 'next/link';
import EuroLayout from '@/app/components/euro/EuroLayout';
import { ORDER_EMAIL, toPrice } from '@/lib/euro/checkout';
import { getShop } from '@/lib/euro/stripe';
import EmptyCart from './EmptyCart';
import ui from '@/app/components/euro/ui.module.css';
import styles from '../page.module.css';

export const metadata: Metadata = {
  title: 'Your order - Bread Modular',
  robots: { index: false },
};

async function getOrder(id: unknown) {
  const shop = getShop();
  if (!shop || typeof id !== 'string' || !id.startsWith('cs_')) return null;
  try {
    const session = await shop.stripe.checkout.sessions.retrieve(id, { expand: ['line_items'] });
    return session.status === 'complete' ? session : null;
  } catch (error) {
    console.error('Stripe order:', error);
    return null;
  }
}

export default async function SuccessPage({ searchParams }: { searchParams: Promise<{ session_id?: string | string[] }> }) {
  const order = await getOrder((await searchParams).session_id);
  const contact = <a href={`mailto:${ORDER_EMAIL}`}>{ORDER_EMAIL}</a>;

  if (!order) {
    return (
      <EuroLayout>
        <div className={ui.container}>
          <div className={styles.message}>
            <p className={ui.eyebrow}>Order</p>
            <h1>We can’t show this order.</h1>
            <p>If you just paid, please don’t pay again. Write to {contact} and we will check it.</p>
          </div>
        </div>
      </EuroLayout>
    );
  }

  const text = (unit: number | null | undefined) => toPrice(unit ?? 0, order.currency ?? 'usd').text;
  const pending = order.payment_status === 'unpaid';
  return (
    <EuroLayout>
      <EmptyCart order={order.id} />
      <div className={ui.container}>
        <div className={styles.message}>
          <p className={ui.eyebrow}>{pending ? 'Payment pending' : 'Order received'}</p>
          <h1>Thank you!</h1>
          <p>
            {pending
              ? 'Your bank is still confirming the payment. We start on your order as soon as it arrives.'
              : 'Your payment went through and we are on it.'}
            {' '}Questions? Write to {contact}.
          </p>
          <dl className={styles.order}>
            {order.line_items?.data.map(item => (
              <div key={item.id}><dt>{item.quantity} × {item.description}</dt><dd>{text(item.amount_total)}</dd></div>
            ))}
            <div><dt>Shipping</dt><dd>{text(order.shipping_cost?.amount_total)}</dd></div>
            <div className={styles.total}><dt>Total</dt><dd>{text(order.amount_total)}</dd></div>
          </dl>
          <div className={styles.actions}>
            <Link href="/docs" className={ui.button}>Read the docs</Link>
            <Link href="/eurorack-case" className={ui.buttonGhost}>Make a 3D printed case</Link>
          </div>
        </div>
      </div>
    </EuroLayout>
  );
}
