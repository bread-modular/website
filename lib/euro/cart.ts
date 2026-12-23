'use client';

import { useSyncExternalStore } from 'react';
import { MAX_QUANTITY, parseCart, type Cart } from './checkout';
import type { ProductSlug } from './products';

// The cart, in this browser only: { "mcc": 2 }. No prices: those come from the server.
const KEY = 'eurorack-cart';
const PAID_KEY = 'eurorack-cart-paid';
const EMPTY: Cart = {};

const listeners = new Set<() => void>();
let saved: string | null = null;
let cart: Cart = EMPTY;

function read(): Cart {
  let value: string | null = null;
  try {
    value = localStorage.getItem(KEY);
  } catch {
    return cart;   // storage is blocked: the cart lives as long as the page
  }
  if (value !== saved) {
    saved = value;
    try {
      cart = parseCart(JSON.parse(value ?? '{}')) ?? EMPTY;
    } catch {
      cart = EMPTY;
    }
  }
  return cart;
}

function write(next: Cart) {
  cart = next;
  try {
    saved = JSON.stringify(next);
    localStorage.setItem(KEY, saved);
  } catch {}
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);   // another tab
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export const useCart = () => useSyncExternalStore(subscribe, read, () => EMPTY);

export function setQuantity(slug: ProductSlug, quantity: number) {
  const next = { ...read() };
  if (quantity > 0) next[slug] = Math.min(quantity, MAX_QUANTITY);
  else delete next[slug];
  write(next);
}

export function addToCart(slug: ProductSlug, max: number) {
  const quantity = read()[slug] ?? 0;
  if (quantity < max) setQuantity(slug, quantity + 1);
}

// After a payment, once: opening the same confirmation later keeps the new cart
export function emptyCartAfter(order: string) {
  try {
    if (localStorage.getItem(PAID_KEY) === order) return;
    localStorage.setItem(PAID_KEY, order);
  } catch {}
  write(EMPTY);
}

const OPEN = 'eurorack-cart-open';
export const openCart = () => window.dispatchEvent(new Event(OPEN));
export function onOpenCart(listener: () => void) {
  window.addEventListener(OPEN, listener);
  return () => window.removeEventListener(OPEN, listener);
}
