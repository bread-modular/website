import type { Metadata } from 'next';
import Link from 'next/link';
import EuroLayout from '@/app/components/euro/EuroLayout';
import { ORDER_EMAIL } from '@/lib/euro/checkout';
import OpenCartButton from './OpenCartButton';
import ui from '@/app/components/euro/ui.module.css';
import styles from '../page.module.css';

export const metadata: Metadata = {
  title: 'Checkout canceled - Bread Modular',
  robots: { index: false },
};

export default function CanceledPage() {
  return (
    <EuroLayout>
      <div className={ui.container}>
        <div className={styles.message}>
          <p className={ui.eyebrow}>Checkout canceled</p>
          <h1>Nothing was charged.</h1>
          <p>Your cart is still here. If something was unclear, write to <a href={`mailto:${ORDER_EMAIL}`}>{ORDER_EMAIL}</a>.</p>
          <div className={styles.actions}>
            <OpenCartButton />
            <Link href="/modules" className={ui.buttonGhost}>See the modules</Link>
          </div>
        </div>
      </div>
    </EuroLayout>
  );
}
