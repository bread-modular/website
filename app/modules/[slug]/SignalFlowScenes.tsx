import { useId, type ReactNode } from 'react';
import { MIX, type Loop } from './SignalFlowAudio';
import styles from './SignalFlow.module.css';

// The four drawings. One picture of the Multi Mix for all of them, with its
// channels as columns: IN at the bottom, then VOL, SEND B, SEND A, and the mix on top.
// Facts from the firmware (big-modular, modules/multi-mix/firmware/README.md):
// the computer gets IN 1-4 before every knob; the sends are after VOL; USB outputs
// 1/2 go straight to the USB jacks, 3/4 into RETURN A/B when their source is USB.

export type SceneId = 'local' | 'record' | 'sends' | 'daw';
type Kind = 'audio' | 'midi';

export interface Scene {
  id: SceneId;
  name: string;
  lead: string;
  alt: string;
  steps: { kind: Kind; text: string; link?: { href: string; label: string } }[];
}

export const SCENES: Scene[] = [
  {
    id: 'local',
    name: 'Local Mix',
    lead: 'Two effects, one mix, no computer.',
    alt: 'Four modules go into IN 1 to 4. SEND A feeds a delay and SEND B a reverb, which come back on RETURN A and RETURN B. The mix leaves at MAIN for the speakers.',
    steps: [
      { kind: 'audio', text: 'Four modules mix to MAIN.' },
      { kind: 'audio', text: 'SEND A feeds a delay, SEND B a reverb.' },
      { kind: 'audio', text: 'Both come back on RETURN A and B.' },
    ],
  },
  {
    id: 'record',
    name: 'Multitrack Record',
    lead: 'Mix live. Change it later.',
    alt: 'IN 1 to 4 go over USB to four separate tracks on the computer, taken before the knobs. The positions of the knobs go along as MIDI.',
    steps: [
      { kind: 'audio', text: 'Each input is its own track, at full level, before VOL.' },
      { kind: 'midi', text: 'The knob positions record as CCs.' },
    ],
  },
  {
    id: 'sends',
    name: 'USB Sends',
    lead: 'Plug-ins instead of effect modules.',
    alt: 'IN 1 to 4 go over USB to effects in the DAW. The knobs and an MCC module, through the MIDI IN jack, control them with MIDI. DAW outputs 3 and 4 come back as RETURN A and B, and MAIN plays them with the dry channels.',
    steps: [
      { kind: 'audio', text: 'All four inputs reach the DAW.' },
      { kind: 'midi', text: 'SEND knobs set the plug-in sends.' },
      { kind: 'midi', text: 'adds more knobs through MIDI IN.', link: { href: '/modules/mcc', label: 'MCC' } },
      { kind: 'audio', text: 'DAW outputs 3/4 return to the mix.' },
    ],
  },
  {
    id: 'daw',
    name: 'Full DAW Mix',
    lead: 'The DAW does all the mixing.',
    alt: 'IN 1 to 4 go over USB to the DAW, and the knobs move its faders with MIDI. DAW outputs 1 and 2 come back over USB to the USB 1 and USB 2 jacks, and on to the PA.',
    steps: [
      { kind: 'audio', text: 'All four inputs reach the DAW.' },
      { kind: 'midi', text: 'The knobs move its faders.' },
      { kind: 'audio', text: 'DAW outputs 1/2 leave at the USB 1 and USB 2 jacks, for the PA.' },
    ],
  },
];

const WIDTH = 480;
const HEIGHT = 446;

const CHANNELS = [100, 168, 236, 304];
const SOURCES = ['Drums', 'Bass', 'Chords', 'Lead'];
const Y = { main: 198, a: 244, b: 270, vol: 306, in: 346 };
const SIDE = 368;                        // the jacks on the right
const JACKS = { main: 198, midi: 250, usb1: 292, usb2: 334 };
const LAPTOP = 104;                      // its lower edge
const PLATE = { x: 20, y: 132, width: 372, height: 234 };
const JACK = 11;                         // jack radius

const LOOPS: Record<Loop, { send: number; back: number; name: string }> = {
  a: { send: 40, back: 118, name: 'Delay' },
  b: { send: 212, back: 290, name: 'Reverb' },
};

interface Props {
  scene: Scene;
  playing: boolean;
  step: number;
  loops: Record<Loop, boolean>;
}

function Jack({ x, y, lit }: { x: number; y: number; lit?: boolean }) {
  return (
    <g className={lit ? styles.jackLit : styles.jack}>
      <circle cx={x} cy={y} r={JACK} />
      <circle cx={x} cy={y} r={4.5} />
    </g>
  );
}

function Knob({ x, y, r, at, white, turn }: { x: number; y: number; r: number; at: number; white?: boolean; turn?: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className={white ? styles.knobWhite : styles.knob}>
      <circle r={r} />
      <g className={turn === undefined ? undefined : styles.turning} style={turn === undefined ? undefined : { animationDelay: `${turn * -0.7}s` }}>
        <path d={`M0 ${-r * 0.3}V${-r * 0.78}`} transform={`rotate(${-135 + 270 * at})`} />
      </g>
    </g>
  );
}

function Speaker({ x, y, h, on }: { x: number; y: number; h: number; on: boolean }) {
  return (
    <g className={on ? styles.speakerOn : styles.speaker}>
      <rect x={x} y={y} width={46} height={h} rx={7} />
      <circle cx={x + 23} cy={y + h * 0.24} r={h * 0.1} />
      <circle cx={x + 23} cy={y + h * 0.65} r={Math.min(16, h * 0.25)} className={styles.cone} />
    </g>
  );
}

function Laptop({ children }: { children: ReactNode }) {
  return (
    <g>
      <rect x={62} y={4} width={316} height={92} rx={9} className={styles.screen} />
      <path d={`M44 96H396L388 ${LAPTOP - 1}Q387 ${LAPTOP} 384 ${LAPTOP}H56Q53 ${LAPTOP} 52 ${LAPTOP - 1}Z`} className={styles.base} />
      {children}
    </g>
  );
}

// A made-up waveform: bursts that fade, different on every track
function waveform(track: number, x: number, y: number, width: number): string {
  let d = '';
  for (let i = 0; i * 4 < width; i++) {
    const beat = (i + track * 3) % [8, 6, 13, 10][track];
    const size = 1 + 6 * Math.exp(-beat / [2.2, 3, 6, 3.5][track]) * (0.7 + 0.3 * Math.sin(i * 2.7 + track));
    d += `M${x + i * 4} ${(y - size).toFixed(1)}v${(size * 2).toFixed(1)}`;
  }
  return d;
}

export function SceneDrawing({ scene, playing, step, loops }: Props) {
  const id = useId();
  const reached = (at: number) => !playing || at <= step;
  const { id: view } = scene;

  function wire(d: string, at: number, { kind = 'audio', arrow = false, halo = false, on = true }: { kind?: Kind; arrow?: boolean; halo?: boolean; on?: boolean } = {}) {
    const lit = on && reached(at);
    return (
      <g key={d} className={`${styles.wire} ${styles[kind]}`} data-lit={lit}>
        {halo && <path d={d} className={styles.halo} clipPath={`url(#${id}plate)`} />}
        <path d={d} className={kind === 'midi' && playing && lit ? styles.dots : styles.line} markerEnd={arrow ? `url(#${id}${lit ? kind : 'off'})` : undefined} />
        {kind === 'audio' && playing && lit && <path d={d} className={styles.pulse} />}
      </g>
    );
  }

  const badge = (at: number, x: number, y: number) => (
    <g key={`badge${at}`} className={`${styles.badge} ${styles[scene.steps[at].kind]}`} data-lit={reached(at)}>
      <circle cx={x} cy={y} r={11} />
      <text x={x} y={y + 5} textAnchor="middle">{at + 1}</text>
    </g>
  );

  const computer = view !== 'local';
  // The step that sends the knobs as CCs
  const knobsAt = computer ? 1 : -1;
  const turning = computer && playing && reached(knobsAt);
  const dryAt = view === 'local' ? 0 : view === 'sends' ? 3 : -1;
  const patched = CHANNELS.map(x => wire(`M${x} 390V${Y.in + JACK + 2}`, 0, { arrow: true }));

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={styles.drawing} role="img" aria-label={scene.alt}>
      <defs>
        {(['audio', 'midi', 'off'] as const).map(kind => (
          <marker key={kind} id={id + kind} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto">
            <path d="M0 0L10 5L0 10z" className={styles[`${kind}Arrow`]} />
          </marker>
        ))}
        <clipPath id={`${id}plate`}><rect {...PLATE} /></clipPath>
      </defs>

      {/* The Multi Mix */}
      <rect {...PLATE} rx={8} className={styles.plate} />
      <text transform="translate(35 306) rotate(-90)" textAnchor="middle" className={styles.brand}>MULTI MIX</text>

      {/* What is patched into it */}
      {CHANNELS.map((x, i) => (
        <g key={x} className={styles.source}>
          <rect x={x - 30} y={390} width={60} height={50} rx={7} />
          <path d={['M-14 6V-6M-7 6V0M0 6V-6M7 6V0M14 6V-3', 'M-15 5V-5H-5V5H5V-5H15V5', 'M-15 5H15M-15 0H15M-15 -5H15', 'M-15 5L-5 -5V5L5 -5V5L15 -5V5'][i]} transform={`translate(${x} 405)`} />
          <text x={x} y={432} textAnchor="middle">{SOURCES[i]}</text>
        </g>
      ))}
      {patched}

      {dryAt >= 0 && (
        <>
          {CHANNELS.map(x => wire(`M${x} ${Y.in - JACK}V${Y.main}`, dryAt))}
          {wire(`M${CHANNELS[0]} ${Y.main}H${SIDE - JACK - 2}`, dryAt, { arrow: true })}
          <Speaker x={422} y={160} h={76} on={playing && reached(dryAt)} />
          {wire(`M${SIDE + JACK} ${Y.main}H420`, dryAt, { arrow: true })}
          <text x={445} y={254} textAnchor="middle" className={styles.caption}>Speakers</text>
        </>
      )}

      {view === 'local' && (
        <>
          {wire(`M${CHANNELS[3]} ${Y.a}H${LOOPS.a.send}V${156 + JACK + 2}`, 1, { arrow: true, halo: true, on: loops.a })}
          {wire(`M${CHANNELS[0]} ${Y.b}H${LOOPS.b.send}V${156 + JACK + 2}`, 1, { arrow: true, halo: true, on: loops.b })}
          {wire(`M${CHANNELS[3]} ${Y.b}H${LOOPS.b.send}`, 1, { on: loops.b })}
          {(Object.keys(LOOPS) as Loop[]).map(key => {
            const { send, back, name } = LOOPS[key];
            const on = loops[key];
            const middle = (send + back) / 2;
            return (
              <g key={key}>
                <g className={styles.effect} data-lit={on}>
                  <rect x={send - 20} y={6} width={back - send + 40} height={84} rx={8} />
                  <text x={middle} y={26} textAnchor="middle">{name}</text>
                  <path d={key === 'a' ? 'M-24 8V-8M-12 6V-6M0 4.5V-4.5M12 3V-3M24 1.5V-1.5' : 'M-6 8A9 9 0 0 1 6 8M-13 3A18 18 0 0 1 13 3M-20 -2A28 28 0 0 1 20 -2'} transform={`translate(${middle} 46)`} />
                </g>
                <Jack x={send} y={72} lit={on && reached(1)} />
                <Jack x={back} y={72} lit={on && reached(2)} />
                {wire(`M${send} ${156 - JACK}V${72 + JACK + 2}`, 1, { arrow: true, on })}
                {wire(`M${back} ${72 + JACK}V${156 - JACK - 2}`, 2, { arrow: true, on })}
                {wire(`M${back} ${156 + JACK}V${Y.main - 2}`, 2, { arrow: true, on })}
                <Jack x={send} y={156} lit={on && reached(1)} />
                <Jack x={back} y={156} lit={on && reached(2)} />
                <text x={send + 14} y={161} className={styles.jackLabel}>SEND {key.toUpperCase()}</text>
                <text x={back + 14} y={161} className={styles.jackLabel}>RETURN {key.toUpperCase()}</text>
              </g>
            );
          })}
        </>
      )}

      {/* The computer, and the one cable to it */}
      {computer && (
        <Laptop>
          {view === 'record' && CHANNELS.map((_, i) => (
            <g key={i} className={styles.track}>
              <rect x={72} y={11 + i * 20.5} width={236} height={17} rx={3} />
              <circle cx={82} cy={19.5 + i * 20.5} r={3.5} className={playing ? styles.recording : undefined} />
              <path d={waveform(i, 94, 19.5 + i * 20.5, 210)} className={playing ? styles.drawn : undefined} />
            </g>
          ))}
          {view !== 'record' && CHANNELS.map((_, i) => (
            <path key={i} d={waveform(i, 74, 20 + i * 20, 84)} className={styles.waves} />
          ))}
          {view === 'sends' && (Object.keys(LOOPS) as Loop[]).map((key, i) => (
            <g key={key} className={styles.plugin}>
              <rect x={172 + i * 82} y={12} width={76} height={76} rx={6} />
              <text x={210 + i * 82} y={31} textAnchor="middle">{LOOPS[key].name}</text>
              <path d={i === 0 ? 'M-24 8V-8M-12 6V-6M0 4.5V-4.5M12 3V-3M24 1.5V-1.5' : 'M-6 8A9 9 0 0 1 6 8M-13 3A18 18 0 0 1 13 3M-20 -2A28 28 0 0 1 20 -2'} transform={`translate(${210 + i * 82} 49)`} />
              <text x={210 + i * 82} y={80} textAnchor="middle" className={styles.output}>OUT {3 + i}</text>
            </g>
          ))}
          {view === 'daw' && (
            <g className={styles.plugin}>
              <rect x={254} y={12} width={76} height={76} rx={6} />
              <text x={292} y={31} textAnchor="middle">Mix</text>
              <path d="M-20 8V-4M-12 8V-8M-4 8V0M4 8V-6M12 8V-9M20 8V-2" transform="translate(292 49)" />
              <text x={292} y={80} textAnchor="middle" className={styles.output}>OUT 1/2</text>
            </g>
          )}
          {/* The faders the knobs move */}
          {CHANNELS.map((_, i) => {
            const x = view === 'daw' ? 176 + i * 20 : view === 'record' ? 322 + i * 14 : 344 + i * 16;
            if (view === 'sends' && i > 1) return null;
            return (
              <g key={i} className={styles.fader} data-lit={reached(1)}>
                <path d={`M${x} 16V84`} />
                <g className={turning ? styles.sliding : undefined} style={turning ? { animationDelay: `${i * -0.7}s` } : undefined}>
                  <rect x={x - 5} y={42 + ((i * 13) % 19)} width={10} height={8} rx={2} />
                </g>
              </g>
            );
          })}
        </Laptop>
      )}

      {view === 'record' && CHANNELS.map((x, i) => {
        const strand = [178, 190, 206, 218][i];
        const level = i === 0 || i === 3 ? 188 : 200;
        return wire(`M${x + JACK} ${Y.in}H${x + 22}V${level}H${strand}V${LAPTOP + 2}`, 0, { arrow: true });
      })}
      {(view === 'sends' || view === 'daw') && (
        <>
          {CHANNELS.map(x => wire(`M${x} ${Y.in - JACK}V328`, 0))}
          {wire(`M${CHANNELS[3]} 328H43V188H116V${LAPTOP + 2}`, 0, { arrow: true, halo: true })}
        </>
      )}
      {computer && (
        <rect x={81} y={226} width={253} height={99} rx={12} className={styles.knobs} data-lit={reached(1)} />
      )}
      {view === 'record' && wire(`M334 276H343V${LAPTOP + 2}`, 1, { kind: 'midi', arrow: true })}
      {view === 'sends' && (
        <>
          {wire(`M334 276H343V${LAPTOP + 2}`, 1, { kind: 'midi', arrow: true, halo: true })}
          {wire(`M420 ${JACKS.midi + 40}H400V${JACKS.midi}H${SIDE + JACK + 2}`, 2, { kind: 'midi', arrow: true })}
          {wire(`M${SIDE - JACK} ${JACKS.midi}H345`, 2, { kind: 'midi' })}
          {wire(`M210 ${LAPTOP}V${Y.main - 2}`, 3, { arrow: true })}
          {wire(`M292 ${LAPTOP}V${Y.main - 2}`, 3, { arrow: true })}
          <Knob x={210} y={172} r={10} at={0.7} />
          <Knob x={292} y={172} r={10} at={0.7} />
          <text x={251} y={166} textAnchor="middle" className={styles.label}>RETURN</text>
          <text x={251} y={182} textAnchor="middle" className={styles.label}>A &amp; B</text>
          <g className={styles.mcc}>
            <rect x={418} y={266} width={54} height={100} rx={6} />
            {[0, 1, 2, 3].map(i => <Knob key={i} x={435 + (i % 2) * 20} y={318 + Math.floor(i / 2) * 22} r={7.5} at={0.3 + i * 0.15} turn={playing && reached(2) ? i : undefined} />)}
            <text x={445} y={296} textAnchor="middle">MCC</text>
          </g>
        </>
      )}
      {view === 'daw' && (
        <>
          {wire(`M206 226V${LAPTOP + 2}`, 1, { kind: 'midi', arrow: true })}
          {wire(`M304 ${LAPTOP}V174H352V${JACKS.usb1}H${SIDE - JACK - 1}`, 2)}
          {wire(`M280 ${LAPTOP}V186H344V${JACKS.usb2}H${SIDE - JACK - 1}`, 2)}
          <Speaker x={422} y={246} h={62} on={playing && reached(2)} />
          <Speaker x={422} y={316} h={62} on={playing && reached(2)} />
          {wire(`M${SIDE + JACK} ${JACKS.usb1}H420`, 2, { arrow: true })}
          {wire(`M${SIDE + JACK} ${JACKS.usb2}H420`, 2, { arrow: true })}
          <text x={445} y={396} textAnchor="middle" className={styles.caption}>PA</text>
        </>
      )}
      {computer && (
        <g className={styles.usb}>
          <rect x={98} y={117} width={270} height={18} rx={5} />
          <text x={233} y={131} textAnchor="middle">One USB-C cable</text>
        </g>
      )}

      {/* The channels */}
      {CHANNELS.map((x, i) => (
        <g key={x}>
          <Knob x={x} y={Y.a} r={10} at={MIX.a[i]} turn={turning ? i + 1.5 : undefined} />
          <Knob x={x} y={Y.b} r={10} at={MIX.b[i]} turn={turning ? i + 3 : undefined} />
          <Knob x={x} y={Y.vol} r={15} at={MIX.vol[i]} white turn={turning ? i : undefined} />
          <Jack x={x} y={Y.in} lit />
        </g>
      ))}
      <g className={styles.rows}>
        <text x={76} y={Y.a + 5} textAnchor="end">A</text>
        <text x={76} y={Y.b + 5} textAnchor="end">B</text>
        <text x={78} y={Y.vol + 5} textAnchor="end">VOL</text>
        <text x={76} y={Y.in + 5} textAnchor="end">IN</text>
      </g>

      <Jack x={SIDE} y={JACKS.main} lit={dryAt >= 0 && reached(dryAt)} />
      <Jack x={SIDE} y={JACKS.midi} lit={view === 'sends' && reached(2)} />
      <Jack x={SIDE} y={JACKS.usb1} lit={view === 'daw' && reached(2)} />
      <Jack x={SIDE} y={JACKS.usb2} lit={view === 'daw' && reached(2)} />
      {dryAt >= 0 && <text x={390} y={181} textAnchor="end" className={styles.label}>MAIN</text>}
      {view === 'sends' && <text x={SIDE + 2} y={233} textAnchor="middle" className={styles.label}>MIDI</text>}
      {view === 'daw' && (
        <g className={styles.label} textAnchor="middle">
          <text x={SIDE + 2} y={275}>USB</text>
          <text x={SIDE} y={317}>1</text>
          <text x={SIDE} y={359}>2</text>
        </g>
      )}

      {view === 'local' && [badge(0, 334, Y.main), badge(1, 40, 214), badge(2, 118, 116), badge(2, 290, 116)].map((b, i) => <g key={i}>{b}</g>)}
      {view === 'record' && [badge(0, 122, 214), badge(1, 343, 214)]}
      {view === 'sends' && [badge(0, 43, 214), badge(1, 343, 158), badge(2, 400, 270), badge(3, 210, 146)]}
      {view === 'daw' && [badge(0, 43, 214), badge(1, 206, 180), badge(2, 400, JACKS.usb1)]}
    </svg>
  );
}
