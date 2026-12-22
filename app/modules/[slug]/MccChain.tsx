import Image from 'next/image';
import { VIEWER_MODULES } from '@/app/modules/viewer/modules';
import { CHAIN } from './MccChainGeometry';
import styles from './MccChain.module.css';

// Three MCCs in a row, each on its own bank, and the last one into Multi Mix. The
// pictures and the places in them come from MccChainRender.mjs.

const BANKS = VIEWER_MODULES.mcc.banks!;

const ALT = 'Three MCCs with plain black panels, patched with mono cables: MIDI OUT of the first into MIDI IN of the second, MIDI OUT of the second into MIDI IN of the third, and MIDI OUT of the third into MIDI IN of Multi Mix. The first is on bank A, the second on bank B and the third on bank C.';

// Millimetres on the MCC panel: MIDI IN and MIDI OUT are the two jacks at the top
const JACKS = [{ name: 'IN', x: 8 }, { name: 'OUT', x: 22.5 }];

function Drawing({ view }: { view: keyof typeof CHAIN }) {
  const { width, height, bleed, picture, mcc, mix, arrows } = CHAIN[view];
  const across = (mm: number) => `${(mm / width) * 100}%`;
  const down = (mm: number) => `${(mm / height) * 100}%`;
  return (
    <div className={`${styles.drawing} ${styles[view]}`} style={{ aspectRatio: `${width} / ${height}` }}>
      <Image
        src={`/images/mcc-chain/${view}.webp`}
        alt={ALT}
        width={picture[0]}
        height={picture[1]}
        unoptimized
        style={{ left: across(-bleed), top: down(-bleed), width: across(width + 2 * bleed) }}
      />
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {arrows.flat().map(([x, y, angle]) => <path key={`${x} ${y}`} d="M-.7 -1L.6 0L-.7 1" transform={`translate(${x} ${y}) rotate(${angle})`} />)}
      </svg>
      {mcc.map(([left, top, right, bottom], i) => (
        <div key={left}>
          {JACKS.map(({ name, x }) => <span key={name} aria-hidden="true" className={styles.jack} style={{ left: across(left + x), top: down(top) }}>{name}</span>)}
          <p className={styles.caption} style={{ left: across((left + right) / 2), top: down(bottom) }}>
            <strong>Bank {BANKS[i].name}</strong> <span>CC {BANKS[i].first}–{BANKS[i].first + 3}</span>
          </p>
        </div>
      ))}
      <p className={styles.caption} style={{ left: across((mix[0] + mix[2]) / 2), top: down(Math.min(mix[3], height + bleed)) }}>
        <strong>Multi Mix</strong> <span>MIDI IN</span>
      </p>
    </div>
  );
}

export default function MccChain() {
  return (
    <>
      <p className={styles.intro}>Give each MCC its own bank for 12 controls you can map independently, four on each.</p>
      <div className={styles.chain}>
        <div className={styles.stage}>
          <Drawing view="wide" />
          <Drawing view="tall" />
        </div>
        <ul className={styles.notes}>
          <li><strong>OUT to the next IN</strong> The last OUT goes to MIDI IN on Multi Mix. Use mono 3.5 mm patch cables.</li>
          <li><strong>One bank each</strong> Press the button until a different LED is on: A, B or C. MCC remembers it.</li>
          <li><strong>One cable at the end</strong> Each MCC adds its CCs to what comes in. All of them are on MIDI channel 2.</li>
        </ul>
      </div>
    </>
  );
}
