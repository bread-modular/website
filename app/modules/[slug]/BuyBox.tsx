'use client';

import { useEffect, useRef, useState } from 'react';
import { ORDER_EMAIL, orderMailto, orderSubject, orderText, type Buying } from '@/lib/euro/checkout';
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

function BuyLink({ name, buying, className }: { name: string; buying: Buying; className: string }) {
  return buying.checkout
    ? <a href={buying.checkout.url} className={className}>Buy now</a>
    : <a href={orderMailto(name, buying.price)} className={className}>Buy by email</a>;
}

export default function BuyBox({ name, buying }: { name: string; buying: Buying }) {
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
        {buying.price && <p className={styles.price}>{buying.price.text} <small>{buying.price.currency}</small></p>}
        <div ref={buttonRef} className={styles.buyActions}>
          <BuyLink name={name} buying={buying} className={`${ui.button} ${styles.buyButton}`} />
          <a href="#downloads" className={`${ui.buttonGhost} ${styles.filesButton}`}>Files <span aria-hidden="true">↓</span></a>
        </div>
        {buying.checkout ? (
          <p className={styles.buyNote}>You pay on {buying.checkout.host}. Questions? Write to <a href={`mailto:${ORDER_EMAIL}`}>{ORDER_EMAIL}</a>.</p>
        ) : (
          <>
            <p className={styles.buyNote}>
              This opens an order request, no payment yet. We reply with {buying.price ? 'the total with shipping' : 'the price, shipping'} and availability.
            </p>
            <div className={styles.emailRow}>
              <span className={styles.emailAddress}>{ORDER_EMAIL}</span>
              <CopyButton text={ORDER_EMAIL} label="Copy address" />
            </div>
            <details className={styles.orderText}>
              <summary>No mail app? Copy the order text</summary>
              <pre>{`Subject: ${orderSubject(name)}\n\n${orderText(name, buying.price)}`}</pre>
              <CopyButton text={orderText(name, buying.price)} label="Copy order text" />
            </details>
          </>
        )}
      </div>

      <div className={passed ? styles.mobileBarOpen : styles.mobileBar} inert={!passed}>
        <span><strong>{name}</strong>{buying.price && ` · ${buying.price.text}`}</span>
        <BuyLink name={name} buying={buying} className={ui.button} />
      </div>
    </>
  );
}
