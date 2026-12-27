import Image from 'next/image';
import Link from 'next/link';
import { PRODUCTS, posterUrl, productPath } from '@/lib/euro/products';
import { getStore } from '@/lib/euro/store';
import styles from './ProductCards.module.css';

// The Eurorack modules you can order, on the home page and on /modules
export default async function ProductCards({ preload = false }: { preload?: boolean }) {
  const store = await getStore();
  return (
    <ul className={styles.cards}>
      {PRODUCTS.map(product => {
        const offer = store?.offers[product.slug];
        const soldOut = offer?.left === 0;
        return (
          <li key={product.slug}>
            <Link href={productPath(product)} className={styles.card}>
              <span className={styles.picture}>
                <Image src={posterUrl(product)} alt="" fill sizes="(max-width: 760px) 100vw, (max-width: 960px) 50vw, 370px" preload={preload} />
              </span>
              <span className={styles.body}>
                <span className={styles.meta}>{product.hp} HP · Assembled{offer && ` · ${offer.price.text}`}{soldOut && ' · Sold out'}</span>
                <strong>{product.name}</strong>
                <span className={styles.tagline}>{product.tagline}</span>
                <span className={styles.action}>{soldOut ? 'See it' : 'See it and buy'} <span aria-hidden="true">→</span></span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
