import type { Metadata } from 'next';
import Link from 'next/link';
import EuroLayout from '@/app/components/euro/EuroLayout';
import ProductCards from '@/app/components/euro/ProductCards';
import { PRODUCTS, productPath } from '@/lib/euro/products';
import { SOCIAL_IMAGE, SOCIAL_SITE } from '@/lib/euro/social';
import ui from '@/app/components/euro/ui.module.css';
import styles from './page.module.css';

const title = 'Eurorack Modules: USB-C Power, USB Mixer, MIDI Controller - Bread Modular';
const description = 'Open source Eurorack modules by Bread Modular: USB Power 15W, a USB-C power supply in 2 HP, Multi Mix, a mixer with USB audio and MIDI, and MCC, a MIDI controller with CV. See them in 3D, buy them or download the files.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/modules' },
  openGraph: { ...SOCIAL_SITE, title, description, images: [SOCIAL_IMAGE], type: 'website', url: '/modules' },
  twitter: { card: 'summary_large_image', title, description, images: [SOCIAL_IMAGE] },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Bread Modular Eurorack modules',
  itemListElement: PRODUCTS.map((product, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: product.name,
    url: `https://breadmodular.com${productPath(product)}`,
  })),
};

export const revalidate = 60;   // prices and stock

export default function Modules() {
  return (
    <EuroLayout>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <div className={ui.container}>
        <header className={`${ui.pageHead} ${styles.head}`}>
          <h1>Modules.</h1>
          <p>Turn them around in 3D, buy one fully assembled, or download the files and <Link href="/blog/diy-assembly-guide" className={ui.textLink}>build it yourself</Link>.</p>
        </header>

        <ProductCards preload />

        <section className={styles.original} aria-labelledby="original-modules">
          <div>
            <h2 id="original-modules">Looking for the Original modules?</h2>
            <p>The Bread Modular Original modules have their own pages.</p>
          </div>
          <Link href="/original/modules" className={ui.buttonGhost}>Original modules <span aria-hidden="true">→</span></Link>
        </section>
      </div>
    </EuroLayout>
  );
}
