import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import EuroLayout from '@/app/components/euro/EuroLayout';
import ui from '@/app/components/euro/ui.module.css';
import { FIRMWARES, firmwareTitle, getFirmware } from '@/lib/euro/firmwares';
import FirmwarePicker from '../FirmwarePicker';
import FirmwareApp from '../FirmwareApp';
import styles from '../page.module.css';

export const dynamicParams = false;

export function generateStaticParams() {
  return FIRMWARES.map(firmware => ({ id: firmware.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const firmware = getFirmware(id);
  if (!firmware) return {};
  const title = firmware.link === 'audio'
    ? `${firmwareTitle(firmware)} for the ${firmware.module} module - Bread Modular`
    : `${firmwareTitle(firmware)} firmware - Bread Modular`;
  return {
    title,
    description: firmware.description,
    alternates: { canonical: `/firmwares/${firmware.id}` },
    openGraph: { title, description: firmware.description, type: 'website', url: `/firmwares/${firmware.id}` },
  };
}

export default async function FirmwarePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const firmware = getFirmware(id);
  if (!firmware) notFound();

  return (
    <EuroLayout>
      <div className={ui.container}>
        <header className={`${ui.pageHead} ${styles.head}`}>
          <p className={ui.eyebrow}><Link href="/firmwares">Firmwares</Link> / {firmware.module}</p>
          <h1>{firmwareTitle(firmware)}.</h1>
          <p>{firmware.description}</p>
        </header>

        <FirmwarePicker activeId={firmware.id} />
      </div>

      <div className={styles.wide}>
        <FirmwareApp firmware={firmware}>
          {firmware.link === 'audio' ? (
            <>
              Plug the module&apos;s USB-C port into your computer, press <strong>Connect</strong> and allow the audio
              input. Best in Chrome or Edge, which can pick the output too. No module? Press <strong>Demo</strong>.
            </>
          ) : (
            <>
              Plug the module&apos;s USB-C port into your computer and press <strong>Connect</strong>. It needs a browser
              with Web Serial, such as Chrome, Edge or Firefox. No module? Press <strong>Demo</strong>.
            </>
          )}
        </FirmwareApp>
      </div>

      <div className={ui.container}>
        <section className={styles.features} aria-labelledby="features">
          <h2 id="features">What it does</h2>
          <ul>
            {firmware.features.map(feature => <li key={feature}>{feature}</li>)}
          </ul>
        </section>

        {firmware.downloads && firmware.downloads.length > 0 && (
          <section className={styles.downloads} aria-labelledby="firmware-downloads">
            <h2 id="firmware-downloads">Firmware builds</h2>
            <p className={styles.downloadsHint}>
              Hold <strong>BOOTSEL</strong> while connecting USB-C to mount the RP2350 drive, then copy the matching UF2 file onto it.
            </p>
            <div className={styles.downloadList}>
              {firmware.downloads.map(item => (
                <div key={item.file} className={styles.downloadCard}>
                  <div className={styles.downloadMeta}>
                    <strong>{item.label}</strong>
                    <p>{item.note}</p>
                    <small>{(item.bytes / 1024).toFixed(1)} KB · SHA256 {item.sha256.slice(0, 16)}…</small>
                  </div>
                  <a href={item.file} download className={ui.buttonGhost}>
                    Download UF2
                  </a>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </EuroLayout>
  );
}
