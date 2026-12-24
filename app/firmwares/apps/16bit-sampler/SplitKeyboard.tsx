'use client';

import React from 'react';
import { SAMPLER_KEYS, type SamplerKeyDef } from './constants';
import s from './sampler.module.css';

export interface SlotBadgeState {
  hasStagedFile: boolean;
  uploaded: boolean;
  boardSamples: number;
  fileName?: string;
}

export interface SplitKeyboardProps {
  selectedKey: number;
  onSelectKey: (keyId: number) => void;
  slotStates: Record<number, SlotBadgeState | undefined>;
  disabled?: boolean;
  connected?: boolean;
}

const WHITE_KEYS = SAMPLER_KEYS.filter((k) => !k.isBlack);
const BLACK_KEYS = SAMPLER_KEYS.filter((k) => k.isBlack);

function blackKeyLeftPercent(key: SamplerKeyDef): number {
  const whiteW = 100 / 7;
  // Slightly nudge F# right so the Group A (C..F) / Group B (F#..B) split stays visually clear
  if (key.id === 6) return 57.15;
  return (key.whiteIndex + 1) * whiteW;
}

export default function SplitKeyboard({
  selectedKey,
  onSelectKey,
  slotStates,
  disabled = false,
  connected = false,
}: SplitKeyboardProps) {
  const renderTag = (key: SamplerKeyDef) => {
    if (key.builtIn) return <span className={s.keyTag}>Kick</span>;
    const st = slotStates[key.id];
    if (st?.uploaded) return <span className={s.keyTag}>Sent</span>;
    if (st?.hasStagedFile) return <span className={`${s.keyTag} ${s.keyTagStaged}`}>WAV</span>;
    if (st && st.boardSamples > 0) return <span className={s.keyTag}>On</span>;
    return null;
  };

  const renderKey = (key: SamplerKeyDef) => {
    const isSelected = selectedKey === key.id;
    const st = slotStates[key.id];
    return (
      <button
        key={key.id}
        type="button"
        data-key-id={key.id}
        data-group={key.group}
        aria-pressed={isSelected}
        disabled={disabled}
        onClick={() => onSelectKey(key.id)}
        style={key.isBlack ? { left: `${blackKeyLeftPercent(key)}%` } : undefined}
        className={`${key.isBlack ? s.blackKey : s.whiteKey} ${key.group === 'A' ? s.keyGroupA : s.keyGroupB} ${isSelected ? s.keySelected : ''}`}
        title={`${key.note} (Slot ${String(key.id).padStart(2, '0')} · ${key.outputLabel}${key.builtIn ? ' · Built-in flash kick' : ''}${st?.fileName ? ` · ${st.fileName}` : ''}${connected ? ' · Click to select & trigger' : ''})`}
      >
        {renderTag(key)}
        <span className={s.keyNote}>{key.note}</span>
      </button>
    );
  };

  return (
    <div className={s.kbWrap}>
      <div className={s.kbOuts}>
        <div className={`${s.out} ${s.outA}`}>
          <b>Out 1</b> <span>C–F, filtered</span>
        </div>
        <div className={`${s.out} ${s.outB}`}>
          <b>Out 2</b> <span>F#–B, unfiltered</span>
        </div>
      </div>

      <div className={s.keyboard} role="group" aria-label="12-key split sampler keyboard">
        <div className={s.whiteKeys}>{WHITE_KEYS.map(renderKey)}</div>
        <div className={s.blackKeys}>{BLACK_KEYS.map(renderKey)}</div>
      </div>
    </div>
  );
}
