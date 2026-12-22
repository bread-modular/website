import { Fragment } from 'react';
import Link from 'next/link';
import styles from './DawPatch.module.css';

// MCC into a DAW through Multi Mix, as the two firmwares send it (big-modular,
// modules/mcc/firmware and modules/multi-mix/firmware)

const STOPS = [
  { name: 'MCC', port: 'MIDI OUT', text: 'Four knobs and four CVs become MIDI CCs.', cable: 'Mono patch cable' },
  { name: 'Multi Mix', port: 'MIDI IN', text: 'Passes them on to your computer, unchanged.', cable: 'USB-C cable' },
  { name: 'Your DAW', port: 'Multi-Mix MIDI IN', text: 'Turn on this MIDI input (the name differs a little per system), then map the CCs.' },
];

const BANKS = [
  { bank: 'A', ccs: [20, 21, 22, 23] },
  { bank: 'B', ccs: [27, 28, 29, 30] },
  { bank: 'C', ccs: [85, 86, 87, 88] },
];

export default function DawPatch() {
  return (
    <div className={styles.patch}>
      <ol className={styles.stops}>
        {STOPS.map(({ name, port, text, cable }) => (
          <Fragment key={name}>
            <li className={styles.stop}>
              <h3>{name}</h3>
              <p className={styles.port}>{port}</p>
              <p>{text}</p>
            </li>
            {cable && <li className={styles.cable}><span>{cable}</span></li>}
          </Fragment>
        ))}
      </ol>

      <div className={styles.details}>
        <table className={styles.banks}>
          <caption>CC numbers, on MIDI channel 2</caption>
          <thead>
            <tr><th scope="col">Bank</th>{[1, 2, 3, 4].map(knob => <th key={knob} scope="col">Knob {knob}</th>)}</tr>
          </thead>
          <tbody>
            {BANKS.map(({ bank, ccs }) => (
              <tr key={bank}><th scope="row">{bank}</th>{ccs.map(cc => <td key={cc}>{cc}</td>)}</tr>
            ))}
          </tbody>
        </table>
        <ul className={styles.tips}>
          <li><strong>MIDI learn</strong> MCC sends all four values again every second. Keep turning the knob you want while your DAW learns, or type in its CC number.</li>
          <li><strong>What it controls</strong> Your DAW, not the mixer in Multi Mix. The Multi Mix knobs use other CCs, on a MIDI port of their own.</li>
          <li><strong>More knobs</strong> <a href="#chain">Chain up to three MCCs</a>, each on a different bank, for 12 knobs.</li>
        </ul>
      </div>
      <Link href="/modules/multi-mix" className={styles.more}>See Multi Mix <span aria-hidden="true">→</span></Link>
    </div>
  );
}
