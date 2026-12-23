'use client';

import { openCart } from '@/lib/euro/cart';
import ui from '@/app/components/euro/ui.module.css';

export default function OpenCartButton() {
  return <button type="button" className={ui.button} onClick={openCart}>Back to your cart</button>;
}
