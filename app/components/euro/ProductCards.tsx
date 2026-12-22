import Image from 'next/image';
import Link from 'next/link';
import { getBuying } from '@/lib/euro/checkout';
import { PRODUCTS, posterUrl, productPath } from '@/lib/euro/products';
import styles from './ProductCards.module.css';

// The Eurorack modules you can order, on the home page and on /modules
export default function ProductCards({ preload = false }: { preload?: boolean }) {
  return (
    <ul className={styles.cards}>
      {PRODUCTS.map(product => {
        const { price } = getBuying(product.slug);
        return (
          <li key={product.slug}>
            <Link href={productPath(product)} className={styles.card}>
              <span className={styles.picture}>
                <Image src={posterUrl(product)} alt="" fill sizes="(max-width: 760px) 100vw, (max-width: 960px) 50vw, 370px" preload={preload} />
              </span>
              <span className={styles.body}>
                <span className={styles.meta}>{product.hp} HP{price && ` · ${price.text}`}</span>
                <strong>{product.name}</strong>
                <span className={styles.tagline}>{product.tagline}</span>
                <span className={styles.action}>See it and buy <span aria-hidden="true">→</span></span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
