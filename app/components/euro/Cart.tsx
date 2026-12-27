'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ORDER_EMAIL, cartLines, maxQuantity, quantityProblem, toPrice, type Store } from '@/lib/euro/checkout';
import { onOpenCart, setQuantity, useCart } from '@/lib/euro/cart';
import { posterUrl, productPath } from '@/lib/euro/products';
import ui from './ui.module.css';
import styles from './Cart.module.css';

// Kept between pages, so the drawer does not start without prices each time
let lastStore: Store | null = null;

// The cart button in the header, and the drawer it opens
export default function Cart() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cart = useCart();
  const lines = cartLines(cart);
  const count = lines.reduce((sum, { quantity }) => sum + quantity, 0);
  const [store, setStore] = useState<Store | null>(lastStore);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/store');
      if (!response.ok) throw new Error(String(response.status));
      lastStore = await response.json();
      setStore(lastStore);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  const open = useCallback(() => {
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
    setError(null);
    load();
  }, [load]);
  const close = () => dialogRef.current?.close();

  useEffect(() => onOpenCart(open), [open]);

  // Back from Stripe with the browser's Back button: the page is as it was left
  useEffect(() => {
    const reset = () => setBusy(false);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  async function checkOut() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cart),
      });
      const result = await response.json();
      if (response.ok) {
        window.location.assign(result.url);
        return;
      }
      setError(result.error);
      load();
    } catch {
      setError('That did not work. Please check your connection and try again.');
    }
    setBusy(false);
  }

  const problems = store ? lines.map(({ product, quantity }) => quantityProblem(store.offers[product.slug], quantity)) : [];
  const blocked = problems.some(Boolean);
  const prices = lines.flatMap(({ product, quantity }) => {
    const price = store?.offers[product.slug]?.price;
    return price ? [toPrice(price.unit * quantity, price.currency)] : [];
  });
  const complete = lines.length > 0 && prices.length === lines.length;
  const subtotal = complete ? toPrice(prices.reduce((sum, { unit }) => sum + unit, 0), prices[0].currency) : null;
  const shipping = store?.shipping ?? null;
  const total = subtotal && shipping?.currency === subtotal.currency ? toPrice(subtotal.unit + shipping.unit, subtotal.currency) : null;

  return (
    <>
      <button type="button" className={styles.trigger} onClick={open} aria-haspopup="dialog" aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 8h14l-1 12H6L5 8Z" />
          <path d="M9 10V7a3 3 0 0 1 6 0v3" />
        </svg>
        {count > 0 && <span key={count} className={styles.count} aria-hidden="true">{count}</span>}
      </button>

      <dialog
        ref={dialogRef}
        className={styles.drawer}
        aria-labelledby="cart-title"
        onClick={event => { if (event.target === event.currentTarget) close(); }}
      >
        <div className={styles.sheet}>
          <div className={styles.head}>
            <h2 id="cart-title">Your cart</h2>
            <button type="button" className={styles.close} onClick={close} aria-label="Close cart">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>

          {lines.length === 0 ? (
            <div className={styles.empty}>
              <p>Nothing in here yet.</p>
              <Link href="/modules" className={ui.button} onClick={close}>See the modules</Link>
            </div>
          ) : (
            <>
              <ul className={styles.lines}>
                {lines.map(({ product, quantity }, i) => {
                  const offer = store?.offers[product.slug];
                  return (
                    <li key={product.slug}>
                      <Link href={productPath(product)} className={styles.picture} onClick={close} tabIndex={-1} aria-hidden="true">
                        <Image src={posterUrl(product)} alt="" fill sizes="84px" />
                      </Link>
                      <div className={styles.line}>
                        <div className={styles.lineHead}>
                          <Link href={productPath(product)} onClick={close}><strong>{product.name}</strong></Link>
                          <span className={styles.linePrice}>{offer ? toPrice(offer.price.unit * quantity, offer.price.currency).text : store ? '' : '…'}</span>
                        </div>
                        <span className={styles.lineMeta}>{product.hp} HP · Assembled{offer && quantity > 1 && ` · ${offer.price.text} each`}</span>
                        <div className={styles.lineActions}>
                          <div className={styles.stepper} role="group" aria-label={`Quantity of ${product.name}`}>
                            <button type="button" onClick={() => setQuantity(product.slug, quantity - 1)} disabled={quantity === 1} aria-label="One less">−</button>
                            <span aria-live="polite">{quantity}</span>
                            <button type="button" onClick={() => setQuantity(product.slug, quantity + 1)} disabled={!store || quantity >= maxQuantity(offer)} aria-label="One more">+</button>
                          </div>
                          <button type="button" className={styles.remove} onClick={() => setQuantity(product.slug, 0)} aria-label={`Remove ${product.name}`}>Remove</button>
                        </div>
                        {problems[i] && <p className={styles.problem} role="status">{problems[i]}</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className={styles.summary}>
                <dl>
                  <div><dt>Subtotal</dt><dd>{subtotal?.text ?? '–'}</dd></div>
                  <div><dt>Shipping, worldwide</dt><dd>{shipping?.text ?? '–'}</dd></div>
                  <div className={styles.total}><dt>Total</dt><dd>{total ? <>{total.text} <small>{total.currency}</small></> : '–'}</dd></div>
                </dl>
                {(error || offline) && (
                  <p className={styles.error} role="alert">{error ?? `We cannot load the prices right now. Try again soon, or write to ${ORDER_EMAIL}.`}</p>
                )}
                <button type="button" className={`${ui.button} ${styles.checkout}`} onClick={checkOut} disabled={busy || !store || blocked} aria-busy={busy}>
                  {busy ? 'Opening checkout…' : blocked ? 'Change the cart to check out' : 'Check out'}
                </button>
                <p className={styles.note}>You pay securely on Stripe.</p>
              </div>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
