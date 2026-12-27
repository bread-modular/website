import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import EuroLayout from '@/app/components/euro/EuroLayout';
import ModuleViewer from '@/app/modules/viewer/ModuleViewer';
import { formatBytes } from '@/lib/euro/case';
import type { Offer } from '@/lib/euro/checkout';
import { PRODUCTS, downloadUrl, getProduct, productPath, socialImage, type Product } from '@/lib/euro/products';
import { SOCIAL_SITE } from '@/lib/euro/social';
import { getStore } from '@/lib/euro/store';
import BuyBox from './BuyBox';
import DawPatch from './DawPatch';
import MccChain from './MccChain';
import SignalFlow from './SignalFlow';
import ui from '@/app/components/euro/ui.module.css';
import styles from './page.module.css';

const SITE = 'https://breadmodular.com';

interface Props {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;
export const revalidate = 60;   // price, stock and shipping

export function generateStaticParams() {
  return PRODUCTS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = getProduct((await params).slug);
  if (!product) return {};
  const title = `${product.name}: ${product.hp} HP Eurorack Module - Bread Modular`;
  const image = socialImage(product);
  return {
    title,
    description: product.description,
    alternates: { canonical: productPath(product) },
    openGraph: { ...SOCIAL_SITE, title, description: product.description, images: [image], type: 'website', url: productPath(product) },
    twitter: { card: 'summary_large_image', title, description: product.description, images: [image] },
  };
}

function fileType(file: string): string {
  const type = file.split('.').pop()!;
  return type === 'FCStd' ? 'FreeCAD' : type.toUpperCase();
}

function jsonLd(product: Product, offer?: Offer) {
  const url = `${SITE}${productPath(product)}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Product',
        name: `Bread Modular ${product.name}`,
        description: product.description,
        url,
        image: `${SITE}${socialImage(product).url}`,
        category: 'Eurorack module',
        brand: { '@type': 'Brand', name: 'Bread Modular' },
        additionalProperty: product.specs.map(({ label, value }) => ({ '@type': 'PropertyValue', name: label, value })),
        // Without a price from Stripe there is no offer
        ...(offer && {
          offers: {
            '@type': 'Offer',
            price: offer.price.amount,
            priceCurrency: offer.price.currency,
            availability: `https://schema.org/${offer.left === 0 ? 'OutOfStock' : 'InStock'}`,
            url,
          },
        }),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Modules', item: `${SITE}/modules` },
          { '@type': 'ListItem', position: 2, name: product.name, item: url },
        ],
      },
    ],
  };
}

// Comes with MCC. The picture is a render of the STL it links to.
function BlankPanel({ product }: { product: Product }) {
  const files = product.parts.find(part => part.name === 'Blank front panel')!.files;
  return (
    <section className={styles.blankPanel} aria-labelledby="blank-panel">
      <Image
        src="/module-viewer/posters/mcc-blank-panel-v2.webp"
        alt="Render of the MCC front panel: a plain black plate with all the holes and nothing printed on it"
        width={154}
        height={720}
        sizes="60px"
      />
      <div>
        <h2 id="blank-panel">Blank panel included</h2>
        <p>MCC ships with a black, unlabelled 3D-printed panel so you can write what each knob controls.</p>
        <p className={styles.blankFiles}>
          <span>Print another:</span>
          {files.map(({ file, bytes }) => (
            <a key={file} href={downloadUrl(product, file)} download aria-label={`Blank front panel, ${fileType(file)}, ${formatBytes(bytes)}`}>
              {fileType(file)}
            </a>
          ))}
        </p>
      </div>
    </section>
  );
}

export default async function ModulePage({ params }: Props) {
  const product = getProduct((await params).slug);
  if (!product) notFound();
  const store = await getStore();
  const offer = store?.offers[product.slug];
  const next = PRODUCTS[(PRODUCTS.indexOf(product) + 1) % PRODUCTS.length];

  return (
    <EuroLayout>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(product, offer)).replace(/</g, '\\u003c') }} />
      <div className={ui.container}>
        <div className={styles.product}>
          <header className={styles.head}>
            <p className={ui.eyebrow}><Link href="/modules">Modules</Link> / {product.hp} HP</p>
            <h1>{product.name}</h1>
            <p className={styles.tagline}>{product.tagline}</p>
          </header>

          <div className={styles.stage}>
            <div className={styles.stageInner}><ModuleViewer slug={product.slug} /></div>
          </div>

          <div className={styles.panel}>
            <BuyBox slug={product.slug} name={product.name} offer={offer} shipping={store?.shipping ?? null} />

            {product.slug === 'mcc' && <BlankPanel product={product} />}

            <ul className={styles.highlights}>
              {product.highlights.map(({ title, text }) => <li key={title}><strong>{title}</strong> <span>{text}</span></li>)}
            </ul>

            <section aria-labelledby="specs">
              <h2 id="specs" className={styles.panelTitle}>Specs</h2>
              <dl className={styles.specs}>
                {product.specs.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
              {product.status && <p className={styles.status}><strong>Before you order</strong> {product.status}</p>}
            </section>
          </div>
        </div>

        {product.slug === 'multi-mix' && (
          <section className={styles.section} aria-labelledby="signal-flow">
            <p className={ui.eyebrow}>Signal flow</p>
            <h2 id="signal-flow">Four ways to use Multi Mix.</h2>
            <SignalFlow />
            <Link href="/modules/mcc#daw" className={styles.addOn}>
              <span><strong>Add MCC</strong> Four more knobs and four CVs for your DAW, through the MIDI IN jack.</span>
              <span aria-hidden="true">→</span>
            </Link>
          </section>
        )}

        {product.slug === 'mcc' && (
          <section id="chain" className={styles.section} aria-labelledby="chain-title">
            <p className={ui.eyebrow}>More knobs</p>
            <h2 id="chain-title">Chain up to three together.</h2>
            <MccChain />
          </section>
        )}

        {product.slug === 'mcc' && (
          <section id="daw" className={styles.section} aria-labelledby="daw-title">
            <p className={ui.eyebrow}>With Multi Mix</p>
            <h2 id="daw-title">Play your DAW from the rack.</h2>
            <DawPatch />
          </section>
        )}

        <section id="downloads" className={styles.section} aria-labelledby="downloads-title">
          <p className={ui.eyebrow}>Free design files</p>
          <h2 id="downloads-title">Download the files.</h2>
          <Link href="/blog/diy-assembly-guide" className={styles.diyBanner}>
            <span><strong>Step-by-step DIY assembly guide</strong> How to order assembled PCBs from JLCPCB, solder the through-hole parts, flash firmware and power up.</span>
            <span aria-hidden="true">→</span>
          </Link>
          <ul className={styles.downloads}>
            {product.firmware && (
              <li>
                <a href={product.firmware}>
                  <span className={styles.downloadText}>
                    <strong>Firmware</strong>
                    <span>Source code and how to flash it.</span>
                  </span>
                  <span className={styles.downloadSize}>GitHub <span aria-hidden="true">↗</span></span>
                </a>
              </li>
            )}
            {product.downloads.map(download => (
              <li key={download.file}>
                <a href={downloadUrl(product, download.file)} download>
                  <span className={styles.downloadText}>
                    <strong>{download.name}</strong>
                    <span>{download.description}</span>
                  </span>
                  <span className={styles.downloadSize}>
                    {fileType(download.file)} · {formatBytes(download.bytes)} <span aria-hidden="true">↓</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <ul className={styles.parts}>
            {product.parts.map(part => (
              <li key={part.name}>
                <strong>{part.name}</strong>
                {part.files.map(({ file, bytes }) => (
                  <a key={file} href={downloadUrl(product, file)} download aria-label={`${part.name}, ${fileType(file)}, ${formatBytes(bytes)}`}>
                    {fileType(file)}
                  </a>
                ))}
              </li>
            ))}
          </ul>
          <p className={styles.downloadNote}>{product.downloadNote}</p>
          <div className={styles.links}>
            <Link href="/blog/diy-assembly-guide" className={ui.buttonGhost}>DIY assembly guide <span aria-hidden="true">→</span></Link>
            <a href={product.source} className={ui.buttonGhost}>Source on GitHub <span aria-hidden="true">↗</span></a>
            {product.slug === 'multi-mix' && <Link href="/firmwares/multi-mix" className={ui.buttonGhost}>Open the settings page <span aria-hidden="true">→</span></Link>}
            {product.slug === 'mcc' && <Link href="/original/modules/mcc" className={ui.buttonGhost}>MCC for Bread Modular Original <span aria-hidden="true">→</span></Link>}
          </div>
        </section>

        <section id="diy-parts" className={styles.section} aria-labelledby="diy-parts-title">
          <p className={ui.eyebrow}>DIY parts list</p>
          <h2 id="diy-parts-title">Parts to source yourself.</h2>
          <p className={styles.diyIntro}>
            <strong>Only if you build your own.</strong> The {product.name} we sell comes fully assembled, so you do not need any of these parts.
          </p>
          <p className={styles.diyIntro}>
            Surface-mount parts are assembled by JLCPCB from the fab zip above. Source and hand-solder these through-hole and mechanical parts yourself — see the{' '}
            <Link href="/blog/diy-assembly-guide" className={ui.textLink}>DIY assembly guide</Link> for the full walkthrough.
          </p>
          <ul className={styles.diyList}>
            {product.diyParts.map(part => (
              <li key={part.name}>
                <span className={styles.diyQty}>{part.qty}</span>
                <div className={styles.diyDetail}>
                  <strong>{part.name}</strong>
                  {part.note && <span>{part.note}</span>}
                </div>
                {part.links && part.links.length > 0 && (
                  <div className={styles.diySuppliers}>
                    {part.links.map(link => (
                      <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">
                        {link.label} <span aria-hidden="true">↗</span>
                      </a>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {product.diyNote && <p className={styles.downloadNote}>{product.diyNote}</p>}
        </section>

        <nav className={styles.next} aria-label="More from Bread Modular">
          <Link href={productPath(next)}><small>Next module</small><strong>{next.name} <span aria-hidden="true">→</span></strong></Link>
          <Link href="/eurorack-case"><small>Give it a home</small><strong>3D printed case <span aria-hidden="true">→</span></strong></Link>
        </nav>
      </div>
    </EuroLayout>
  );
}
