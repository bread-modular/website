'use client';

import { useEffect, useRef, useState } from 'react';
import { addToCart, openCart, useCart } from '@/lib/euro/cart';
import { LOW_STOCK, ORDER_EMAIL, maxQuantity, orderMailto, orderSubject, orderText, type Offer, type Price } from '@/lib/euro/checkout';
import type { ProductSlug } from '@/lib/euro/products';
import ui from '@/app/components/euro/ui.module.css';
import styles from './page.module.css';

function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('failed');   // no permission, or not an https page: the text can be selected
    }
    setTimeout(() => setState('idle'), 2500);
  }
  return (
    <button type="button" className={styles.copy} onClick={copy}>
      <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Select it to copy' : label}</span>
    </button>
  );
}

interface Props {
  slug: ProductSlug;
  name: string;
  offer?: Offer;            // none while Stripe is not configured: order by email
  shipping: Price | null;
}

function BuyButton({ slug, name, offer, className }: Omit<Props, 'shipping'> & { className: string }) {
  const inCart = useCart()[slug] ?? 0;
  if (!offer) return <a href={orderMailto(name)} className={className}>Buy by email</a>;
  if (offer.left === 0) return <button type="button" className={className} disabled>Sold out</button>;
  const full = inCart >= maxQuantity(offer);
  return (
    <button type="button" className={className} onClick={() => { addToCart(slug, maxQuantity(offer)); openCart(); }}>
      {full ? 'View cart' : 'Add to cart'}
    </button>
  );
}

export default function BuyBox({ slug, name, offer, shipping }: Props) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const [passed, setPassed] = useState(false);   // phones: the button has scrolled away

  useEffect(() => {
    const button = buttonRef.current;
    if (!button) return;
    const observer = new IntersectionObserver(([entry]) => setPassed(!entry.isIntersecting && entry.boundingClientRect.top < 100), {
      rootMargin: '-100px 0px 0px',
    });
    observer.observe(button);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div className={styles.buy}>
        {offer && <p className={styles.price}>{offer.price.text} <small>{offer.price.currency}</small></p>}
        <p className={styles.assembled}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <path d="m7.5 12.5 3 3 6-6.5" />
          </svg>
          <strong>Comes fully assembled</strong>
        </p>
        <div ref={buttonRef} className={styles.buyActions}>
          <BuyButton slug={slug} name={name} offer={offer} className={`${ui.button} ${styles.buyButton}`} />
          <a href="#downloads" className={`${ui.buttonGhost} ${styles.diyButton}`}>DIY IT <span aria-hidden="true">↓</span></a>
        </div>
        {offer ? (
          <p className={styles.buyNote}>
            {offer.left !== null && offer.left > 0 && offer.left <= LOW_STOCK && <strong className={styles.lowStock}>Only {offer.left} left. </strong>}
            {offer.left === 0
              ? <>Write to <a href={`mailto:${ORDER_EMAIL}`}>{ORDER_EMAIL}</a> to ask when it is back.</>
              : <>{shipping && `Ships worldwide for ${shipping.text}. `}Questions? Write to <a href={`mailto:${ORDER_EMAIL}`}>{ORDER_EMAIL}</a>.</>}
          </p>
        ) : (
          <>
            <p className={styles.buyNote}>
              This opens an order request, no payment yet. We reply with the price, shipping and availability.
            </p>
            <div className={styles.emailRow}>
              <span className={styles.emailAddress}>{ORDER_EMAIL}</span>
              <CopyButton text={ORDER_EMAIL} label="Copy address" />
            </div>
            <details className={styles.orderText}>
              <summary>No mail app? Copy the order text</summary>
              <pre>{`Subject: ${orderSubject(name)}\n\n${orderText(name)}`}</pre>
              <CopyButton text={orderText(name)} label="Copy order text" />
            </details>
          </>
        )}
      </div>

      <div className={passed ? styles.mobileBarOpen : styles.mobileBar} inert={!passed}>
        <span><strong>{name}</strong>{offer && ` · ${offer.price.text}`}</span>
        <BuyButton slug={slug} name={name} offer={offer} className={ui.button} />
      </div>
    </>
  );
}
