'use client';

import { useId, useState } from 'react';
import {
  FLOW_VIEWS, KNOB_CCS, START_KNOBS, levels,
  type EdgeId, type FlowView, type KnobId, type Knobs, type ViewId,
} from '@/lib/euro/multi-mix-flow';
import styles from './SignalFlow.module.css';

const JACK_R = 19;
const KNOB_R = 21;

type Point = [number, number];
type JackId = 'in' | 'rtnA' | 'rtnB' | 'sendAJack' | 'sendBJack' | 'out' | 'usb1' | 'usb2' | 'midiIn';

interface Drawing {
  width: number;
  height: number;
  jacks: Record<JackId, Point>;
  knobs: Record<KnobId, Point>;
  mix: Point;
  computer: { x: number; y: number; w: number; h: number };
  effect: Point;
  edges: Record<EdgeId, string>;
}

// Left to right for a wide page
const WIDE: Drawing = {
  width: 880,
  height: 512,
  jacks: {
    in: [70, 240], rtnA: [70, 320], rtnB: [70, 392], midiIn: [70, 470],
    sendAJack: [810, 92], sendBJack: [810, 162], out: [810, 240], usb1: [810, 392], usb2: [810, 470],
  },
  knobs: { vol: [280, 240], returnA: [280, 320], returnB: [280, 392], sendA: [470, 92], sendB: [470, 162], main: [640, 240] },
  mix: [470, 240],
  computer: { x: 120, y: 442, w: 540, h: 56 },
  effect: [470, 24],
  edges: {
    'in-vol': 'M89 240H259',
    'vol-mix': 'M301 240H449',
    'mix-main': 'M491 240H619',
    'main-out': 'M661 240H791',
    'vol-sendA': 'M301 240H360V92H449',
    'sendA-jack': 'M491 92H791',
    'vol-sendB': 'M301 240H360V162H449',
    'sendB-jack': 'M491 162H791',
    fx: 'M810 73V24H22V320H51',
    'rtnA-returnA': 'M89 320H259',
    'returnA-mix': 'M301 320H461V260',
    'rtnB-returnB': 'M89 392H259',
    'returnB-mix': 'M301 392H479V260',
    'in-usb': 'M89 240H140V442',
    'rtnA-usb': 'M89 320H162V442',
    'rtnB-usb': 'M89 392H184V442',
    'usb-returnA': 'M212 442V336H264',
    'usb-returnB': 'M234 442V408H266',
    'usb-usb1': 'M660 456H725V392H791',
    'usb-usb2': 'M660 470H791',
    'midi-usb': 'M89 470H120',
  },
};

// Top to bottom for a phone
const TALL: Drawing = {
  width: 350,
  height: 592,
  jacks: {
    midiIn: [36, 34], in: [118, 150], rtnA: [212, 150], rtnB: [300, 150],
    sendAJack: [44, 540], sendBJack: [108, 540], out: [212, 540], usb1: [274, 540], usb2: [322, 540],
  },
  knobs: { vol: [118, 246], returnA: [212, 246], returnB: [300, 246], sendA: [44, 360], sendB: [108, 360], main: [212, 450] },
  mix: [212, 360],
  computer: { x: 82, y: 8, w: 262, h: 52 },
  effect: [70, 92],
  edges: {
    'in-vol': 'M118 169V225',
    'vol-mix': 'M118 267V300H160V360H191',
    'mix-main': 'M212 381V429',
    'main-out': 'M212 471V521',
    'vol-sendA': 'M118 267V300H44V339',
    'sendA-jack': 'M44 381V521',
    'vol-sendB': 'M118 267V300H108V339',
    'sendB-jack': 'M108 381V521',
    fx: 'M44 559V582H10V92H212V131',
    'rtnA-returnA': 'M212 169V225',
    'returnA-mix': 'M212 267V339',
    'rtnB-returnB': 'M300 169V225',
    'returnB-mix': 'M300 267V360H233',
    'in-usb': 'M118 169V186H146V60',
    'rtnA-usb': 'M212 169V186H240V60',
    'rtnB-usb': 'M300 169V186H328V60',
    'usb-returnA': 'M180 60V246H191',
    'usb-returnB': 'M266 60V246H279',
    'usb-usb1': 'M340 60V490H274V521',
    'usb-usb2': 'M340 60V490H322V521',
    'midi-usb': 'M55 34H82',
  },
};

const JACK_LABELS: Record<JackId, string[]> = {
  in: ['IN', '1-4'], rtnA: ['RTN', 'A'], rtnB: ['RTN', 'B'], midiIn: ['MIDI', 'IN'],
  sendAJack: ['SEND', 'A'], sendBJack: ['SEND', 'B'], out: ['MAIN', 'OUT'], usb1: ['USB', '1'], usb2: ['USB', '2'],
};

const KNOB_LABELS: Record<KnobId, string[]> = {
  vol: ['VOL'], sendA: ['SEND', 'A'], sendB: ['SEND', 'B'], returnA: ['RTN', 'A'], returnB: ['RTN', 'B'], main: ['MAIN'],
};

const KNOB_NAMES: Record<KnobId, string> = {
  vol: 'VOL', sendA: 'SEND A', sendB: 'SEND B', returnA: 'RETURN A', returnB: 'RETURN B', main: 'MAIN',
};

const COMPUTER_TEXT: Record<ViewId, string> = {
  mix: 'USB audio and MIDI',
  effects: 'USB audio and MIDI',
  record: 'Records 6 tracks',
  play: 'Plays 4 channels',
  midi: 'Gets every knob as MIDI',
};

function Label({ at: [x, y], lines }: { at: Point; lines: string[] }) {
  return lines.map((line, i) => (
    <text key={line} x={x} y={y + 3.5 + (i - (lines.length - 1) / 2) * 10.5} textAnchor="middle">{line}</text>
  ));
}

// The knob's position as an arc, from 7 o'clock to 5 o'clock
function knobArc([x, y]: Point, value: number): string {
  const r = KNOB_R + 4;
  const at = (turn: number) => {
    const angle = (135 + 270 * turn) * Math.PI / 180;
    return `${(x + r * Math.cos(angle)).toFixed(2)} ${(y + r * Math.sin(angle)).toFixed(2)}`;
  };
  return `M${at(0)}A${r} ${r} 0 ${value > 2 / 3 ? 1 : 0} 1 ${at(value)}`;
}

function FlowDrawing({ drawing, view, knobs, className }: { drawing: Drawing; view: FlowView; knobs: Knobs; className: string }) {
  const arrow = useId();
  const paths = view.paths(knobs);
  const lit = (Object.entries(paths) as [EdgeId, number][]).filter(([, level]) => level > 0.004);
  const isLit = (...ids: EdgeId[]) => ids.some(id => id in paths);
  const jackEdges: Record<JackId, EdgeId[]> = {
    in: ['in-vol', 'in-usb'], rtnA: ['rtnA-returnA', 'rtnA-usb'], rtnB: ['rtnB-returnB', 'rtnB-usb'], midiIn: ['midi-usb'],
    sendAJack: ['sendA-jack'], sendBJack: ['sendB-jack'], out: ['main-out'], usb1: ['usb-usb1'], usb2: ['usb-usb2'],
  };
  const { computer, mix, effect } = drawing;
  const usesComputer = view.id === 'record' || view.id === 'play' || view.id === 'midi';

  return (
    <svg viewBox={`0 0 ${drawing.width} ${drawing.height}`} className={className} aria-hidden="true">
      <defs>
        <marker id={arrow} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto">
          <path d="M0 0L10 5L0 10z" fill="currentColor" />
        </marker>
      </defs>
      <g className={styles.wires}>
        {(Object.entries(drawing.edges) as [EdgeId, string][]).map(([id, d]) => (
          <path key={id} d={d} className={id === 'fx' ? styles.outside : undefined} />
        ))}
      </g>
      {lit.map(([id, level]) => (
        <g key={id} className={styles.lit}>
          <path d={drawing.edges[id]} strokeWidth={1.5 + 4.5 * Math.sqrt(level)} markerEnd={`url(#${arrow})`} />
          <path d={drawing.edges[id]} className={styles.moving} strokeWidth={1.5} />
        </g>
      ))}

      <g className={usesComputer ? styles.computerLit : styles.computer}>
        <rect x={computer.x} y={computer.y} width={computer.w} height={computer.h} rx={12} />
        <text x={computer.x + computer.w / 2} y={computer.y + computer.h / 2 - 4} textAnchor="middle" className={styles.computerName}>Your computer</text>
        <text x={computer.x + computer.w / 2} y={computer.y + computer.h / 2 + 13} textAnchor="middle">{COMPUTER_TEXT[view.id]}</text>
      </g>

      <g className={isLit('fx') ? styles.effectLit : styles.effect}>
        <rect x={effect[0] - 46} y={effect[1] - 13} width={92} height={26} rx={13} />
        <text x={effect[0]} y={effect[1] + 3.5} textAnchor="middle">Your effect</text>
      </g>

      <g className={isLit('mix-main') ? styles.mixLit : styles.mix}>
        <circle cx={mix[0]} cy={mix[1]} r={KNOB_R} />
        <path d={`M${mix[0] - 8} ${mix[1]}H${mix[0] + 8}M${mix[0]} ${mix[1] - 8}V${mix[1] + 8}`} />
      </g>

      {(Object.entries(drawing.jacks) as [JackId, Point][]).map(([id, at]) => (
        <g key={id} className={isLit(...jackEdges[id]) ? styles.jackLit : styles.jack}>
          <circle cx={at[0]} cy={at[1]} r={JACK_R} />
          <Label at={at} lines={JACK_LABELS[id]} />
        </g>
      ))}

      {(Object.entries(drawing.knobs) as [KnobId, Point][]).map(([id, at]) => (
        <g key={id} className={view.knobs.includes(id) || (view.id === 'midi' && id !== 'main') ? styles.knobLit : styles.knob}>
          <circle cx={at[0]} cy={at[1]} r={KNOB_R} />
          {view.knobs.includes(id) && <path d={knobArc(at, knobs[id])} />}
          <Label at={at} lines={KNOB_LABELS[id]} />
        </g>
      ))}
    </svg>
  );
}

const volts = (level: number) => `${level.toFixed(2)} V`;

export default function SignalFlow() {
  const [viewId, setViewId] = useState<ViewId>('mix');
  const [knobs, setKnobs] = useState<Knobs>(START_KNOBS);
  const view = FLOW_VIEWS.find(v => v.id === viewId)!;
  const level = levels(knobs);

  return (
    <div className={styles.flow} data-view={viewId}>
      <div className={styles.views} role="group" aria-label="Signal path to show">
        {FLOW_VIEWS.map(option => (
          <button
            key={option.id}
            type="button"
            className={option.id === viewId ? styles.viewActive : styles.view}
            aria-pressed={option.id === viewId}
            onClick={() => setViewId(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className={styles.about} aria-live="polite">
        <h3>{view.title}</h3>
        <p>{view.text}</p>
      </div>

      <div className={styles.stage}>
        <FlowDrawing drawing={WIDE} view={view} knobs={knobs} className={styles.wide} />
        <FlowDrawing drawing={TALL} view={view} knobs={knobs} className={styles.tall} />
      </div>

      {view.knobs.length > 0 && (
        <div className={styles.controls}>
          <div className={styles.sliders}>
            {view.knobs.map(id => (
              <label key={id}>
                <span>{KNOB_NAMES[id]}<b>{Math.round(knobs[id] * 100)}%</b></span>
                <input
                  type="range" min={0} max={100} step={1} value={Math.round(knobs[id] * 100)}
                  onChange={e => setKnobs({ ...knobs, [id]: Number(e.target.value) / 100 })}
                />
              </label>
            ))}
          </div>
          <p className={styles.readout}>
            1.00 V into IN 1
            <span aria-hidden="true"> → </span><span className={styles.hidden}> gives </span>
            {viewId === 'mix'
              ? <strong>{volts(level.dryOut)} at MAIN OUT</strong>
              : <><strong>{volts(level.sendA)} at SEND A</strong>, {volts(level.dryOut)} dry and {volts(level.wetOut)} effect at MAIN OUT</>}
            <small>
              Default linear knobs, nominal levels{viewId === 'effects' && ', an effect that keeps the level'}.
            </small>
          </p>
        </div>
      )}

      {viewId === 'midi' && (
        <ul className={styles.ccs}>
          {KNOB_CCS.map(({ knob, cc }) => <li key={knob}><strong>{knob}</strong> <span>{cc}</span></li>)}
        </ul>
      )}
    </div>
  );
}
