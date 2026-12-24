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
  const renderBadge = (key: SamplerKeyDef) => {
    if (key.builtIn) {
      return <span className={s.keyTag}>FLASH</span>;
    }
    const st = slotStates[key.id];
    if (st?.uploaded) {
      return <span className={`${s.keyTag} ${s.keyTagUploaded}`}>SENT</span>;
    }
    if (st?.hasStagedFile) {
      return <span className={`${s.keyTag} ${s.keyTagStaged}`}>WAV</span>;
    }
    if (st && st.boardSamples > 0) {
      return <span className={`${s.keyTag} ${s.keyTagBoard}`}>ON</span>;
    }
    return null;
  };

  return (
    <div className={s.kbWrap}>
      <div className={s.groupHeaders}>
        <div className={`${s.groupHeader} ${s.groupHeaderA}`}>
          <div className={s.groupHeaderTop}>
            <span className={s.groupBadgeA}>GROUP A · OUT 1</span>
            <span className={s.groupKeys}>C – F (6 kick keys)</span>
          </div>
          <span className={s.groupSub}>Filtered · P1 Drive · P3 LP · FX 1 &amp; FX 2 · P4/P2 HP</span>
        </div>
        <div className={`${s.groupHeader} ${s.groupHeaderB}`}>
          <div className={s.groupHeaderTop}>
            <span className={s.groupBadgeB}>GROUP B · OUT 2</span>
            <span className={s.groupKeys}>F# – B (6 keys)</span>
          </div>
          <span className={s.groupSub}>Unfiltered · Bypass P1–P4 · FX 3 Only</span>
        </div>
      </div>

      <div className={s.keyboard} role="group" aria-label="12-key split sampler keyboard">
        <div className={s.groupSplitBackdrop} aria-hidden="true">
          <div className={s.splitZoneA} />
          <div className={s.splitZoneB} />
        </div>

        <div className={s.whiteKeys}>
          {WHITE_KEYS.map((key) => {
            const isSelected = selectedKey === key.id;
            const groupCls = key.group === 'A' ? s.keyGroupA : s.keyGroupB;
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
                className={`${s.whiteKey} ${groupCls} ${isSelected ? s.keySelected : ''} ${key.builtIn ? s.keyBuiltIn : ''}`}
                title={`${key.note} (Slot ${String(key.id).padStart(2, '0')} · ${key.outputLabel}${key.builtIn ? ' · Built-in flash kick' : ''}${st?.fileName ? ` · ${st.fileName}` : ''}${connected ? ' · Click to select & trigger' : ''})`}
              >
                {renderBadge(key)}
                <span className={s.keySlotNum}>{String(key.id).padStart(2, '0')}</span>
                <span className={s.keyNote}>{key.note}</span>
              </button>
            );
          })}
        </div>

        <div className={s.blackKeys}>
          {BLACK_KEYS.map((key) => {
            const isSelected = selectedKey === key.id;
            const groupCls = key.group === 'A' ? s.keyGroupA : s.keyGroupB;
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
                style={{ left: `${blackKeyLeftPercent(key)}%` }}
                className={`${s.blackKey} ${groupCls} ${isSelected ? s.keySelected : ''}`}
                title={`${key.note} (Slot ${String(key.id).padStart(2, '0')} · ${key.outputLabel}${st?.fileName ? ` · ${st.fileName}` : ''}${connected ? ' · Click to select & trigger' : ''})`}
              >
                {renderBadge(key)}
                <span className={s.keyNote}>{key.note}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
