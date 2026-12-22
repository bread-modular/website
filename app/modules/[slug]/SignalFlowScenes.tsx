import Image from 'next/image';
import { useId, type ReactNode } from 'react';
import { MIX as LEVELS, type Loop } from './SignalFlowAudio';
import { MIX, SIZE, VIEWS } from './SignalFlowGeometry';
import { SCENES, type Kind, type Scene } from './scenes';
import styles from './SignalFlow.module.css';

// The four drawings: a picture of each setup (SignalFlowRender.mjs makes them, and
// SignalFlowGeometry.ts with it), and over it the signals, the knob pointers, the
// screens and the words. Units are millimetres. What each one shows is in scenes.ts.

const PICTURES = '/images/multi-mix-flow';
const { width: W, height: H, bleed: B } = SIZE;
const PICTURE = { x: -B, y: -B, width: W + 2 * B, height: H + 2 * B };

const SOURCES = ['Drums', 'Bass', 'Chords', 'Lead'];
const CHANNELS = [0, 1, 2, 3] as const;
const LOOPS: Record<Loop, string> = { a: 'Delay', b: 'Reverb' };
const TAGS = { x: 116.5, bottom: 63, pitch: 11.5 };

// What goes through the one USB lead, and which step tells about it
interface Stream { step: number; name: string; back?: boolean }
const USB: Partial<Record<Scene['id'], Stream[]>> = {
  record: [{ step: 0, name: 'IN 1–4' }, { step: 1, name: 'Knob CCs' }],
  sends: [{ step: 0, name: 'IN 1–4' }, { step: 1, name: 'SEND CCs' }, { step: 2, name: 'MCC CCs' }, { step: 3, name: 'OUT 3/4', back: true }],
  daw: [{ step: 0, name: 'IN 1–4' }, { step: 1, name: 'VOL CCs' }, { step: 2, name: 'OUT 1/2', back: true }],
};

interface Props {
  scene: Scene;
  playing: boolean;
  step: number;
  loops: Record<Loop, boolean>;
}

type Spot = readonly number[];

// The mark on a knob. The knob itself is in the picture.
function Pointer({ at: [x, y, r], value, turn }: { at: Spot; value: number; turn?: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className={r === 8 ? styles.pointerDark : styles.pointer}>
      <g className={turn === undefined ? undefined : styles.turning} style={turn === undefined ? undefined : { animationDelay: `${turn * -0.7}s` }}>
        <path d={`M0 ${-r * 0.36}V${-r * 0.74}`} transform={`rotate(${-135 + 270 * value})`} />
      </g>
    </g>
  );
}

// A made-up waveform: bursts that fade, different on every track
function waveform(track: number, x: number, y: number, width: number, height: number): string {
  let d = '';
  for (let i = 0; i * 0.8 < width; i++) {
    const beat = (i + track * 3) % [8, 6, 13, 10][track];
    const size = 0.12 + 0.88 * Math.exp(-beat / [2.2, 3, 6, 3.5][track]) * (0.7 + 0.3 * Math.sin(i * 2.7 + track));
    d += `M${(x + i * 0.8).toFixed(1)} ${(y - (size * height) / 2).toFixed(2)}v${(size * height).toFixed(2)}`;
  }
  return d;
}

const ECHOES = 'M0 3.6V-3.6M4.5 2.7V-2.7M9 1.9V-1.9M13.5 1.2V-1.2M18 .6V-.6';
const ROOM = 'M0 3.6C.6 -6 2 -3.6 4 -1.2S10 2.4 18 3.2M0 3.6H18';

// ---- The DAW, on a screen of 98.8 x 59.7 ----

const MOVES = ['M0 1.6C8 1.6 9-1.2 18-1.2S30 .8 38 .8 52-1.4 73-1', 'M0-.6C10-.6 14 1.4 24 1.4S40-1.5 50-1.5 62 .4 73 .4', 'M0 1.2H16C22 1.2 22-1.2 28-1.2H48C54-1.2 56 1 73 1', 'M0-1.2C14-1.2 20 .9 32 .9S46-.6 54-.6 66 1.5 73 1.5'];

function Transport({ playing, recording }: { playing: boolean; recording?: boolean }) {
  return (
    <g>
      <rect width={98.8} height={7} className={styles.bar} />
      <circle cx={4} cy={3.5} r={1} className={styles.dim} />
      <path d="M8.6 2.4L10.9 3.5L8.6 4.6Z" className={playing ? styles.go : styles.dim} />
      <circle cx={15} cy={3.5} r={1.2} className={recording ? `${styles.rec} ${playing ? styles.recording : ''}` : styles.dim} />
      <path d="M44 3.5H54M58 3.5H62M88 3.5H95" className={styles.stub} />
    </g>
  );
}

function RecordScreen({ playing, lit }: { playing: boolean; lit: boolean }) {
  return (
    <>
      <Transport playing={playing} recording />
      {CHANNELS.map(i => (
        <g key={i} transform={`translate(0 ${8 + i * 12.9})`}>
          <rect width={21} height={12.1} className={styles.head} />
          <rect width={0.9} height={12.1} className={styles.go} />
          <text x={3} y={5.2} className={styles.fine}>{SOURCES[i]}</text>
          <circle cx={18.4} cy={4.1} r={1.1} className={styles.rec} />
          <path d="M3 9.4H11" className={styles.automated} data-lit={lit} />
          <rect x={21.8} width={77} height={12.1} className={styles.lane} />
          <rect x={22.4} y={0.5} width={74.6} height={6.7} rx={0.6} className={styles.clip} />
          <path d={waveform(i, 23.4, 3.85, 73, 5.6)} className={styles.wave} />
          <path d={MOVES[i]} transform="translate(23.2 9.7)" className={styles.curve} data-lit={lit} />
        </g>
      ))}
      <g className={playing ? styles.tape : styles.hiddenTape}>
        <rect x={21.8} y={8} width={77} height={52} className={styles.lane} />
        <path d="M21.8 7V60" className={styles.playhead} />
      </g>
    </>
  );
}

function SendsScreen({ playing, reached, turning }: { playing: boolean; reached: (at: number) => boolean; turning: boolean }) {
  return (
    <>
      <Transport playing={playing} />
      {CHANNELS.map(i => (
        <g key={i} transform={`translate(0 ${8 + i * 12.9})`}>
          <rect width={41} height={12.1} className={styles.head} />
          <rect width={0.9} height={12.1} className={styles.go} />
          <rect x={2.6} y={1.6} width={20} height={8.9} rx={0.6} className={styles.clip} />
          <path d={waveform(i, 3.6, 6, 18.4, 7)} className={styles.wave} data-lit={reached(0)} />
          {([LEVELS.a, LEVELS.b] as const).map((level, n) => (
            <g key={n} transform={`translate(${28 + n * 8} 6)`} className={styles.dial} data-lit={reached(1)}>
              <circle r={2.8} />
              <g className={turning ? styles.turning : undefined} style={turning ? { animationDelay: `${(i + 1.5 + n * 1.5) * -0.7}s` } : undefined}>
                <path d="M0 -.8V-2.6" transform={`rotate(${-135 + 270 * level[i]})`} />
              </g>
            </g>
          ))}
        </g>
      ))}
      {(['a', 'b'] as Loop[]).map((key, n) => (
        <g key={key} transform={`translate(${43.4 + n * 27.6} 9)`}>
          <rect width={26} height={49} rx={1.4} className={styles.plugin} />
          <text x={13} y={7.2} textAnchor="middle" className={styles.title}>{LOOPS[key]}</text>
          <rect x={2} y={10.5} width={22} height={13.5} rx={0.8} className={styles.display} />
          <path d={key === 'a' ? ECHOES : ROOM} transform="translate(4 17.3)" className={styles.graph} data-lit={reached(1)} />
          {[0, 1].map(k => (
            <g key={k} transform={`translate(${7.6 + k * 10.8} 31)`} className={styles.dial} data-lit={reached(2)}>
              <circle r={3.4} />
              <g className={playing && reached(2) ? styles.turning : undefined} style={playing && reached(2) ? { animationDelay: `${(n * 2 + k) * -0.7}s` } : undefined}>
                <path d="M0 -1V-3.2" transform={`rotate(${-60 + n * 50 + k * 80})`} />
              </g>
            </g>
          ))}
          <text x={13} y={44.6} textAnchor="middle" className={styles.output} data-lit={reached(3)}>OUT {3 + n}</text>
        </g>
      ))}
    </>
  );
}

function MixScreen({ playing, reached, turning }: { playing: boolean; reached: (at: number) => boolean; turning: boolean }) {
  return (
    <>
      <Transport playing={playing} />
      {CHANNELS.map(i => (
        <g key={i} transform={`translate(${1 + i * 17.6} 8.4)`}>
          <rect width={16.8} height={50.2} rx={1} className={styles.head} />
          <rect x={1.6} y={1.6} width={13.6} height={8} rx={0.6} className={styles.clip} />
          <path d={waveform(i, 2.4, 5.6, 12.6, 6)} className={styles.wave} data-lit={reached(0)} />
          <Fader x={5.6} at={LEVELS.vol[i]} lit={reached(1)} slide={turning ? i : undefined} />
          <Meter x={12} at={LEVELS.vol[i]} on={reached(0)} beat={playing ? i : undefined} />
          <text x={8.4} y={48} textAnchor="middle" className={styles.fine}>{SOURCES[i]}</text>
        </g>
      ))}
      <g transform="translate(72.2 8.4)">
        <rect width={25.6} height={50.2} rx={1} className={styles.plugin} />
        <text x={12.8} y={7} textAnchor="middle" className={styles.title}>Mix</text>
        <Fader x={7.4} at={0.72} lit={false} />
        <Meter x={14.6} at={0.8} on={reached(2)} beat={playing ? 1 : undefined} />
        <Meter x={18.4} at={0.74} on={reached(2)} beat={playing ? 2 : undefined} />
        <text x={12.8} y={47.4} textAnchor="middle" className={styles.output} data-lit={reached(2)}>OUT 1/2</text>
      </g>
    </>
  );
}

function Fader({ x, at, lit, slide }: { x: number; at: number; lit: boolean; slide?: number }) {
  return (
    <g className={styles.fader} data-lit={lit}>
      <path d={`M${x} 13V41`} />
      <g className={slide === undefined ? undefined : styles.sliding} style={slide === undefined ? undefined : { animationDelay: `${slide * -0.7}s` }}>
        <rect x={x - 2.6} y={38 - at * 24} width={5.2} height={3} rx={0.6} />
      </g>
    </g>
  );
}

function Meter({ x, at, on, beat }: { x: number; at: number; on: boolean; beat?: number }) {
  return (
    <g className={styles.meter} data-lit={on}>
      <rect x={x} y={13} width={2.2} height={28} rx={0.4} />
      <rect x={x} y={41 - at * 24} width={2.2} height={at * 24} rx={0.4} className={on && beat !== undefined ? styles.beating : undefined} style={beat === undefined ? undefined : { animationDelay: `${beat * -0.23}s` }} />
    </g>
  );
}

// ---- One setup ----

export function SceneDrawing({ scene, playing, step, loops }: Props) {
  const id = useId();
  const { id: view } = scene;
  const reached = (at: number) => !playing || at <= step;
  const streams = USB[view] ?? [];
  // The knobs send CCs from their step on
  const turning = streams.length > 0 && playing && reached(1);
  const mapped = { local: '', record: 'a b vol return', sends: 'a b', daw: 'vol' }[view].split(' ');

  // The signal in a lead
  const signal = (d: string, at: number, { kind = 'audio', on = true, cut }: { kind?: Kind; on?: boolean; cut?: string } = {}) =>
    playing && on && reached(at) && <path key={d} d={d} className={kind === 'midi' ? styles.pulseMidi : styles.pulse} mask={cut && `url(#${id}${cut})`} />;

  // The printed lines of the panel it follows from there, while the step is told
  const lines = (name: string, at: number, on = true) =>
    <image key={name} href={`${PICTURES}/${view}-${name}.webp`} {...PICTURE} className={styles.lines} data-lit={playing && on && at === step} />;

  const badge = (at: number, x: number, y: number) => (
    <g key={`${at} ${x}`} className={`${styles.badge} ${styles[scene.steps[at].kind]}`} data-lit={reached(at)}>
      <circle cx={x} cy={y} r={3.4} />
      <text x={x} y={y} dy=".35em" textAnchor="middle">{at + 1}</text>
    </g>
  );

  const speaker = ([x, y, r]: Spot, at: number) => (
    <circle key={y} cx={x} cy={y} r={r} className={styles.cone} data-on={playing && reached(at)} />
  );

  const hide = (...boxes: Spot[]) => (
    <mask id={`${id}behind`} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
      <rect width={W} height={H} fill="#fff" />
      {boxes.map(([left, top, right, bottom]) => <rect key={top} x={left} y={top} width={right - left} height={bottom - top} fill="#000" />)}
    </mask>
  );

  const screen = (content: ReactNode) => {
    const [left, top, right, bottom] = VIEWS.record.laptop.screen;
    return (
      <g transform={`translate(${left} ${top})`} clipPath={`url(#${id}screen)`} className={styles.screen}>
        <clipPath id={`${id}screen`}><rect width={right - left} height={bottom - top} rx={0.8} /></clipPath>
        <rect width={right - left} height={bottom - top} className={styles.desktop} />
        {content}
      </g>
    );
  };

  return (
    <div className={styles.drawing}>
      {SCENES.map(({ id: name }) => (
        <Image key={name} src={`${PICTURES}/${name}.webp`} alt="" width={1500} height={1688} unoptimized className={styles.picture} data-shown={name === view} />
      ))}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={scene.alt}>
        {view === 'local' && (
          <>
            {lines('dry', 0)}
            {lines('sendA', 1, loops.a)}
            {lines('sendB', 1, loops.b)}
            {lines('returnA', 2, loops.a)}
            {lines('returnB', 2, loops.b)}
            {hide(VIEWS.local.speaker.box)}
            {/* The lead of SEND B lies over the one of RETURN A */}
            <mask id={`${id}under`} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
              <rect width={W} height={H} fill="#fff" />
              <path d={VIEWS.local.leads.sendB} fill="none" stroke="#000" strokeWidth={3} />
            </mask>
            {signal(VIEWS.local.leads.main, 0, { cut: 'behind' })}
            {signal(VIEWS.local.leads.sendA, 1, { on: loops.a })}
            {signal(VIEWS.local.leads.sendB, 1, { on: loops.b })}
            {signal(VIEWS.local.leads.returnA, 2, { on: loops.a, cut: 'under' })}
            {signal(VIEWS.local.leads.returnB, 2, { on: loops.b })}
            {([['a', VIEWS.local.delay], ['b', VIEWS.local.reverb]] as const).map(([key, { screen: [left, top, right, bottom], led }]) => (
              <g key={key} className={styles.effect} data-lit={loops[key]}>
                <text x={left + 2.4} y={(top + bottom) / 2} dy=".35em">{LOOPS[key]}</text>
                <path d={key === 'a' ? ECHOES : ROOM} transform={`translate(${right - 3 - (key === 'a' ? 14.6 : 13.5)} ${(top + bottom) / 2}) scale(.75 .95)`} />
                <circle cx={led[0]} cy={led[1]} r={1} />
              </g>
            ))}
            {speaker(VIEWS.local.speaker.cone, 0)}
            <text x={176} y={152.5} textAnchor="middle" className={styles.caption}>Speaker</text>
            {[badge(0, 149, 122.6), badge(1, 47, 86), badge(1, 97, 71.5), badge(2, 77, 63.5), badge(2, 132, 71.5)]}
          </>
        )}

        {view === 'record' && screen(<RecordScreen playing={playing} lit={reached(1)} />)}

        {view === 'sends' && (
          <>
            {screen(<SendsScreen playing={playing} reached={reached} turning={turning} />)}
            {lines('returns', 3)}
            {hide(VIEWS.sends.speaker.box)}
            {signal(VIEWS.sends.leads.main, 3, { cut: 'behind' })}
            {signal(VIEWS.sends.leads.mcc, 2, { kind: 'midi' })}
            {speaker(VIEWS.sends.speaker.cone, 3)}
            <text x={179} y={66.5} textAnchor="middle" className={styles.caption}>Speaker</text>
            {[MIX.knobs.returnA, MIX.knobs.returnB].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r + 1.3} className={styles.source} data-lit={reached(3)} />)}
            {VIEWS.sends.mcc.knobs.map((at, i) => <Pointer key={i} at={at} value={0.3 + i * 0.15} turn={playing && reached(2) ? i : undefined} />)}
            <text x={177} y={221.5} textAnchor="middle" className={styles.caption}>MCC</text>
            {[badge(2, 158, 132), badge(3, 75.6, 122.4)]}
          </>
        )}

        {view === 'daw' && (
          <>
            {screen(<MixScreen playing={playing} reached={reached} turning={turning} />)}
            {hide(...VIEWS.daw.pa.map(({ box }) => box))}
            {signal(VIEWS.daw.leads.usb1, 2, { cut: 'behind' })}
            {signal(VIEWS.daw.leads.usb2, 2, { cut: 'behind' })}
            {VIEWS.daw.pa.map(({ cone }) => speaker(cone, 2))}
            <text x={176} y={221.5} textAnchor="middle" className={styles.caption}>PA</text>
            {badge(2, 153, 181)}
          </>
        )}

        {/* The one USB lead: everything that goes through it, and which way */}
        {view !== 'local' && (
          <>
            {VIEWS[view].usbStops.slice(2, -3).filter((_, i) => i % 2 === 0).map(([x, y, angle], i) => {
              const { step: at, back } = streams[i % streams.length];
              return (
                <g key={i} transform={`translate(${x} ${y}) rotate(${back ? angle : angle + 180})`} className={`${styles.chevron} ${styles[scene.steps[at].kind]}`} data-lit={reached(at)}>
                  <path d="M-.9 -1.25L.7 0L-.9 1.25" className={playing && reached(at) ? styles.moving : undefined} style={playing ? { animationDelay: `${(back ? i : -i) * 0.16 - 2}s` } : undefined} />
                </g>
              );
            })}
            {streams.map(({ step: at, name, back }, i) => {
              const y = TAGS.bottom - (streams.length - 1 - i) * TAGS.pitch;
              return (
                <g key={name}>
                  {badge(at, TAGS.x, y)}
                  <g className={`${styles.tag} ${styles[scene.steps[at].kind]}`} data-lit={reached(at)}>
                    <path d="M0 2.4V-2.2M-1.8 -.5L0 -2.3L1.8 -.5" transform={`translate(${TAGS.x + 7.4} ${y})${back ? ' rotate(180)' : ''}`} />
                    <text x={TAGS.x + 11} y={y} dy=".35em">{name}</text>
                  </g>
                </g>
              );
            })}
          </>
        )}

        {/* The Multi Mix and what is patched into it */}
        {CHANNELS.map(i => signal(VIEWS[view].leads[`in${i + 1}` as 'in1'], 0))}
        {MIX.sources.label.map(([x, y], i) => <text key={i} x={x} y={y + 5} textAnchor="middle" className={styles.caption}>{SOURCES[i]}</text>)}
        <text x={99.6} y={221.5} textAnchor="middle" className={styles.caption}>Multi Mix</text>
        {CHANNELS.flatMap(i => (['a', 'b', 'vol'] as const).map((row, n) => (
          <g key={`${row}${i}`}>
            {mapped.includes(row) && <Ring at={MIX.knobs[`${row}${i}`]} lit={reached(1)} />}
            <Pointer at={MIX.knobs[`${row}${i}`]} value={LEVELS[row][i]} turn={turning && mapped.includes(row) ? i + n * 1.5 : undefined} />
          </g>
        )))}
        {([['returnA', 0.7], ['returnB', 0.7], ['main', 0.74]] as const).map(([name, value], i) => (
          <g key={name}>
            {mapped.includes('return') && name !== 'main' && <Ring at={MIX.knobs[name]} lit={reached(1)} />}
            <Pointer at={MIX.knobs[name]} value={value} turn={turning && mapped.includes('return') && name !== 'main' ? i + 2 : undefined} />
          </g>
        ))}
      </svg>
    </div>
  );
}

// Around the knobs whose CCs the step is about
function Ring({ at: [x, y, r], lit }: { at: Spot; lit: boolean }) {
  return <circle cx={x} cy={y} r={r + 0.5} className={styles.ring} data-lit={lit} />;
}
