'use client';

import React, { useId, useState } from 'react';
import {
  FX_DEFINITIONS,
  FX_OPTIONS,
  FX_SLOTS,
  GROUP_A_PANEL_CONTROLS,
  FREQSHIFT_MIN_FIRMWARE_VERSION,
  formatFreqShiftTotalHz,
  type FxId,
  type FxKnobSpec,
  type FxSlotConfig,
  type FxSlotKey,
  type OutputGroup,
} from './constants';
import s from './sampler.module.css';

export interface MccFxPanelProps {
  fxState: Record<FxSlotKey, FxId>;
  fxParams: Record<FxSlotKey, [number, number, number, number]>;
  supportedFx?: readonly FxId[];
  busySlot: FxSlotKey | null;
  connected: boolean;
  supportsLiveParams: boolean;
  // What the last effect change did, shown next to the slots
  note?: { text: string; error?: boolean } | null;
  onChangeFx: (slot: FxSlotKey, fx: FxId) => void;
  onChangeFxParam: (slot: FxSlotKey, slotIndex: 1 | 2 | 3, paramIndex: 0 | 1 | 2 | 3, value: number) => void;
  onResetFx: () => void;
}

// Knobs without a unit show their raw MIDI value
function knobValue(knob: FxKnobSpec, cc: number): string {
  return knob.formatValue ? knob.formatValue(cc) : String(cc);
}

const OUTS: readonly { group: OutputGroup; label: string; keys: string }[] = [
  { group: 'A', label: 'Out 1', keys: 'C–F, filtered' },
  { group: 'B', label: 'Out 2', keys: 'F#–B, unfiltered' },
];

export default function MccFxPanel({
  fxState,
  fxParams,
  supportedFx = FX_OPTIONS,
  busySlot,
  connected,
  supportsLiveParams,
  note = null,
  onChangeFx,
  onChangeFxParam,
  onResetFx,
}: MccFxPanelProps) {
  const id = useId();
  const [showCcNumbers, setShowCcNumbers] = useState(false);
  const [openSlots, setOpenSlots] = useState<Partial<Record<FxSlotKey, boolean>>>({});
  const [helpKey, setHelpKey] = useState<string | null>(null);
  const isBusy = busySlot !== null;

  const renderParam = (slot: FxSlotConfig, idx: 0 | 1 | 2 | 3) => {
    const knob = FX_DEFINITIONS[fxState[slot.key]].knobs[idx];
    const cc = slot.ccNumbers[idx];
    const ccVal = fxParams[slot.key][idx];
    const key = `${slot.key}-${idx}`;
    const helpOpen = helpKey === key;

    return (
      <div key={key}>
        <div className={s.fieldHead}>
          <button
            type="button"
            className={s.paramName}
            aria-expanded={helpOpen}
            onClick={() => setHelpKey(helpOpen ? null : key)}
            title={`${knob.name} (CC ${cc}): ${knob.description}`}
          >
            {knob.name}
          </button>
          <b>
            {knobValue(knob, ccVal)}
            {showCcNumbers && (
              <span className={s.paramCc}>CC {cc}{knob.formatValue ? ` · ${ccVal}` : ''}</span>
            )}
          </b>
        </div>
        <input
          type="range"
          min={0}
          max={127}
          step={1}
          value={ccVal}
          disabled={!connected || !supportsLiveParams || isBusy}
          aria-label={`${slot.label} ${knob.name} (CC ${cc})`}
          aria-valuetext={knobValue(knob, ccVal)}
          className={s.slider}
          onChange={(e) => onChangeFxParam(slot.key, slot.slotIndex, idx, Number(e.target.value))}
        />
        {helpOpen && (
          <p className={s.paramHelp}>
            {knob.range}. {knob.description}
          </p>
        )}
      </div>
    );
  };

  const renderFxCard = (slot: FxSlotConfig) => {
    const fxId = fxState[slot.key];
    const def = FX_DEFINITIONS[fxId];
    const params = fxParams[slot.key];
    const bypassed = fxId === 'noop';
    const open = !bypassed && !!openSlots[slot.key];
    const settingsId = `${id}-${slot.key}`;

    return (
      <div key={slot.key} className={s.fxCard} data-fx-slot={slot.key}>
        <label>
          <span className={s.fxLabel}>
            <b>{slot.label}</b>
            <span>MCC bank {slot.bank}</span>
          </span>
          <select
            value={fxId}
            disabled={!connected || isBusy}
            aria-label={`${slot.label} algorithm`}
            onChange={(e) => {
              setOpenSlots((prev) => ({ ...prev, [slot.key]: true }));
              onChangeFx(slot.key, e.target.value as FxId);
            }}
            className={s.fxSelect}
          >
            {FX_OPTIONS.map((opt) => {
              const isSupported = supportedFx.includes(opt) || opt === fxId;
              return (
                <option key={opt} value={opt} disabled={!isSupported}>
                  {FX_DEFINITIONS[opt].title}
                  {!isSupported ? ` — requires v${FREQSHIFT_MIN_FIRMWARE_VERSION}` : ''}
                </option>
              );
            })}
          </select>
        </label>

        {bypassed ? (
          <p className={s.fxIdle}>No effect in this slot</p>
        ) : (
          <button
            type="button"
            className={s.fxToggle}
            aria-expanded={open}
            aria-controls={settingsId}
            aria-label={`${slot.label} settings`}
            onClick={() => setOpenSlots((prev) => ({ ...prev, [slot.key]: !open }))}
          >
            <span className={s.chevron}>Settings</span>
            {!open && (
              <span className={s.fxValues}>
                {def.knobs.map((knob, idx) => knobValue(knob, params[idx])).join(' · ')}
              </span>
            )}
          </button>
        )}

        {!bypassed && (
          <div id={settingsId} className={s.fxSettings} hidden={!open}>
            {([0, 1, 2, 3] as const).map((idx) => renderParam(slot, idx))}
            {fxId === 'freqshift' && (
              <p className={s.fxTotal}>Total {formatFreqShiftTotalHz(params[0], params[1])}</p>
            )}
            <p className={s.fxSummary}>{def.summary}</p>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className={s.section} aria-label="Effects, routing and MCC setup">
      <header className={s.sectionHead}>
        <h2 className={s.sectionTitle}>Effects</h2>
        {note && (
          <p
            className={`${s.sectionNote} ${note.error ? s.error : s.note}`}
            role={note.error ? 'alert' : 'status'}
          >
            {note.text}
          </p>
        )}
        <div className={s.barActions}>
          <button
            type="button"
            className={`${s.btn} ${showCcNumbers ? s.btnOn : ''}`}
            aria-pressed={showCcNumbers}
            title="Show the MIDI CC number and value of every setting"
            onClick={() => setShowCcNumbers((v) => !v)}
          >
            MIDI CCs
          </button>
          <button
            type="button"
            className={s.btn}
            disabled={!connected || !supportsLiveParams || isBusy}
            onClick={onResetFx}
            title="Reset FX1=noop, FX2=metalverb, FX3=noop and save to board"
          >
            Reset FX
          </button>
        </div>
      </header>

      <div className={s.outs}>
        {OUTS.map((out) => (
          <div key={out.group} className={`${s.outGroup} ${out.group === 'B' ? s.outGroupB : ''}`}>
            <h3 className={`${s.out} ${out.group === 'A' ? s.outA : s.outB}`}>
              <b>{out.label}</b> <span>{out.keys}</span>
            </h3>
            <div className={s.fxRow}>
              {FX_SLOTS.filter((slot) => slot.group === out.group).map(renderFxCard)}
            </div>
          </div>
        ))}
      </div>

      <details className={s.more}>
        <summary className={s.chevron}>Routing, panel knobs and MCC setup</summary>
        <div className={`${s.moreBody} ${s.moreCols}`}>
          <div>
            <h3>Signal routing</h3>
            <p><b>Out 1 (OUT L):</b> C–F → P1 Drive → P3 Lowpass → FX 1 → FX 2 → P4/P2 Highpass</p>
            <p>
              <b>Out 2 (OUT R):</b> F#–B → FX 3. P1–P4 filter and drive are bypassed, with zero crossfeed
              from Out 1 (including isolated Rumble onset gating).
            </p>
          </div>
          <div>
            <h3>Panel knobs, Out 1 only</h3>
            <ul>
              {GROUP_A_PANEL_CONTROLS.map((ctrl) => (
                <li key={ctrl.id}>
                  <b>{ctrl.id} {ctrl.name}</b> ({ctrl.input}): {ctrl.detail}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3>MCC and Motion Recorder</h3>
            <ul>
              <li>
                Set the MCC modules to{' '}
                {FX_SLOTS.map((slot, i) => (
                  <React.Fragment key={slot.key}>
                    {i > 0 ? ', ' : ''}
                    <b>bank {slot.bank}</b> for {slot.label} (CC {slot.ccNumbers[0]}–{slot.ccNumbers[3]})
                  </React.Fragment>
                ))}
                . The 16bit accepts MIDI CCs on any channel.
              </li>
              <li>
                The sliders above send <code>set-fx-param</code> through the same path as the MCC CCs. They are
                temporary: hardware MCC knobs take over when turned.
              </li>
              <li>
                CC 71 mirrors P3 Lowpass and CC 74 mirrors P4 Highpass on Out 1.
              </li>
              <li>
                The <b>MODE</b> button records 4 bars (24 PPQN MIDI clock) of P1–P4 plus all 12 MCC CCs in RAM.
                Changing an FX slot or uploading resets FX params and clears RAM motion.
              </li>
            </ul>
          </div>
        </div>
      </details>
    </section>
  );
}
