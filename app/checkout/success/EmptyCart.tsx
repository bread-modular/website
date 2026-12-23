'use client';

import { useEffect } from 'react';
import { emptyCartAfter } from '@/lib/euro/cart';

export default function EmptyCart({ order }: { order: string }) {
  useEffect(() => emptyCartAfter(order), [order]);
  return null;
}
