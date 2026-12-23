// What the shop shows and sends, shared by the pages, the cart and the server.
// Prices and stock live in Stripe: lib/euro/stripe.ts. While Stripe is not
// configured, a module page offers an order by email.

import { PRODUCTS, type ProductSlug } from './products.ts';

export const ORDER_EMAIL = 'hello@breadmodular.com';

// Most units of one module in an order
export const MAX_QUANTITY = 10;

// "Only 3 left" from here down
export const LOW_STOCK = 5;

export interface Price {
  unit: number;       // in the smallest unit, as Stripe counts: 12900
  amount: string;     // "129.00"
  currency: string;   // ISO 4217: "USD"
  text: string;       // "$129.00"
}

export interface Offer {
  price: Price;
  // Units left, at most MAX_QUANTITY. null: the stock is not limited.
  left: number | null;
}

export interface Store {
  offers: Partial<Record<ProductSlug, Offer>>;
  shipping: Price | null;
}

export type Cart = Partial<Record<ProductSlug, number>>;

export function toPrice(unit: number, currencyCode: string): Price {
  const currency = currencyCode.toUpperCase();
  const format = new Intl.NumberFormat('en-US', { style: 'currency', currency });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  const value = unit / 10 ** digits;
  return { unit, amount: value.toFixed(digits), currency, text: format.format(value) };
}

export const maxQuantity = (offer: Offer | undefined) => offer ? offer.left ?? MAX_QUANTITY : 0;

// Why this many cannot be ordered, or null
export function quantityProblem(offer: Offer | undefined, quantity: number): string | null {
  if (!offer) return 'Not available right now';
  const max = maxQuantity(offer);
  if (max === 0) return 'Sold out';
  if (quantity <= max) return null;
  return offer.left !== null && offer.left < MAX_QUANTITY ? `Only ${max} left` : `${MAX_QUANTITY} at most in one order`;
}

// A cart from the browser: only modules we sell, in whole numbers. null: not a cart.
export function parseCart(value: unknown): Cart | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const cart: Cart = {};
  for (const [slug, quantity] of Object.entries(value)) {
    const product = PRODUCTS.find(p => p.slug === slug);
    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return null;
    cart[product.slug] = quantity;
  }
  return cart;
}

export const cartLines = (cart: Cart) => PRODUCTS.flatMap(product => {
  const quantity = cart[product.slug];
  return quantity ? [{ product, quantity }] : [];
});

export function orderSubject(name: string): string {
  return `Order request: ${name}`;
}

export function orderText(name: string): string {
  return [
    'Hello Bread Modular,',
    '',
    `I would like to order: ${name}`,
    'Quantity: 1',
    '',
    'My name:',
    'Ship to (city, postal code, country):',
    'Questions:',
    '',
    'Please send me the total with shipping, the availability and how to pay.',
  ].join('\n');
}

export function orderMailto(name: string): string {
  const body = orderText(name).replace(/\n/g, '\r\n');
  return `mailto:${ORDER_EMAIL}?subject=${encodeURIComponent(orderSubject(name))}&body=${encodeURIComponent(body)}`;
}
