'use client';

import React, { useState } from 'react';
import {
  FX_DEFINITIONS,
  FX_OPTIONS,
  FX_SLOTS,
  GROUP_A_PANEL_CONTROLS,
  LATEST_FIRMWARE_VERSION,
  formatFreqShiftTotalHz,
  type FxId,
  type FxSlotConfig,
  type FxSlotKey,
} from './constants';
import s from './sampler.module.css';

export interface MccFxPanelProps {
  fxState: Record<FxSlotKey, FxId>;
  fxParams: Record<FxSlotKey, [number, number, number, number]>;
  supportedFx?: readonly FxId[];
  busySlot: FxSlotKey | null;
  connected: boolean;
  supportsLiveParams: boolean;
  onChangeFx: (slot: FxSlotKey, fx: FxId) => void;
  onChangeFxParam: (slot: FxSlotKey, slotIndex: 1 | 2 | 3, paramIndex: 0 | 1 | 2 | 3, value: number) => void;
  onResetFx: () => void;
}

const KNOB_START_DEG = -135;
const KNOB_SWEEP_DEG = 270;

function knobPointerCoords(ccValue: number): { x2: number; y2: number } {
  const frac = Math.max(0, Math.min(1, ccValue / 127));
  const deg = KNOB_START_DEG + frac * KNOB_SWEEP_DEG;
  const rad = ((deg - 90) * Math.PI) / 180;
  return {
    x2: 18 + Math.cos(rad) * 10,
    y2: 18 + Math.sin(rad) * 10,
  };
}

export default function MccFxPanel({
  fxState,
  fxParams,
  supportedFx = FX_OPTIONS,
  busySlot,
  connected,
  supportsLiveParams,
  onChangeFx,
  onChangeFxParam,
  onResetFx,
}: MccFxPanelProps) {
  const [showCcNumbers, setShowCcNumbers] = useState(true);
  const [activeKnobKey, setActiveKnobKey] = useState<string | null>(null);

  const groupASlots = FX_SLOTS.filter((slot) => slot.group === 'A');
  const groupBSlots = FX_SLOTS.filter((slot) => slot.group === 'B');

  const renderFxCard = (slot: FxSlotConfig) => {
    const fxId = fxState[slot.key];
    const def = FX_DEFINITIONS[fxId];
    const params = fxParams[slot.key];
    const isBusy = busySlot !== null;

    return (
      <div
        key={slot.key}
        className={`${s.fxCard} ${slot.group === 'A' ? s.fxCardA : s.fxCardB}`}
        data-fx-slot={slot.key}
      >
        <div className={s.fxCardHead}>
          <div className={s.fxSlotTitle}>
            <span className={s.fxSlotName}>{slot.label}</span>
            <span className={s.mccBankPill}>MCC BANK {slot.bank}</span>
          </div>
          <label className={s.fxSelectWrap}>
            <span className={s.srOnly}>{slot.label} effect algorithm</span>
            <select
              value={fxId}
              disabled={!connected || isBusy}
              aria-label={`${slot.label} algorithm`}
              onChange={(e) => onChangeFx(slot.key, e.target.value as FxId)}
              className={s.fxSelect}
            >
              {FX_OPTIONS.map((opt) => {
                const isSupported = supportedFx.includes(opt) || opt === fxId;
                return (
                  <option key={opt} value={opt} disabled={!isSupported}>
                    {FX_DEFINITIONS[opt].title} ({opt})
                    {!isSupported ? ` — requires v${LATEST_FIRMWARE_VERSION}` : ''}
                  </option>
                );
              })}
            </select>
          </label>
        </div>

        <p className={s.fxSummary}>{def.summary}</p>

        <div className={s.mccModuleBox}>
          <div className={s.mccKnobsRow}>
            {def.knobs.map((knob, idx) => {
              const paramIdx = idx as 0 | 1 | 2 | 3;
              const cc = slot.ccNumbers[idx];
              const ccVal = params[idx];
              const kKey = `${slot.key}-${idx}`;
              const isSelected = activeKnobKey === kKey;
              const isNc = knob.name === 'N/C';
              const ptr = knobPointerCoords(ccVal);
              const canEditParam = connected && supportsLiveParams && !isNc && !isBusy;

              return (
                <div
                  key={kKey}
                  className={`${s.mccKnobCell} ${isSelected ? s.mccKnobActive : ''} ${isNc ? s.mccKnobNc : ''}`}
                >
                  <button
                    type="button"
                    className={s.mccKnobBtn}
                    onClick={() => setActiveKnobKey(isSelected ? null : kKey)}
                    title={`${knob.name} (CC ${cc}): ${knob.description}`}
                  >
                    <svg viewBox="0 0 36 36" className={s.mccKnobSvg} aria-hidden="true">
                      <circle cx="18" cy="18" r="13" className={s.mccKnobBody} />
                      <path
                        d="M 8.8 27.2 A 13 13 0 1 1 27.2 27.2"
                        className={s.mccKnobTrack}
                      />
                      {!isNc && (
                        <line x1="18" y1="18" x2={ptr.x2} y2={ptr.y2} className={s.mccKnobPtr} />
                      )}
                    </svg>
                    <span className={s.mccKnobName}>{knob.name}</span>
                    {!isNc && knob.formatValue && (
                      <span className={s.mccKnobVal}>{knob.formatValue(ccVal)}</span>
                    )}
                    {showCcNumbers && (
                      <span className={s.mccKnobCc}>
                        CC {cc}{!isNc ? ` · ${ccVal}` : ''}
                      </span>
                    )}
                  </button>
                  {!isNc && (
                    <input
                      type="range"
                      min={0}
                      max={127}
                      step={1}
                      value={ccVal}
                      disabled={!canEditParam}
                      aria-label={`${slot.label} ${knob.name} (CC ${cc})`}
                      className={s.mccSlider}
                      onFocus={() => setActiveKnobKey(kKey)}
                      onChange={(e) =>
                        onChangeFxParam(slot.key, slot.slotIndex, paramIdx, Number(e.target.value))
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>

          {def.knobs.map((knob, idx) => {
            const kKey = `${slot.key}-${idx}`;
            if (activeKnobKey !== kKey) return null;
            return (
              <div key={kKey} className={s.mccKnobDetail}>
                <strong>
                  {knob.name} · CC {slot.ccNumbers[idx]} ({knob.range}) ·{' '}
                  {knob.formatValue
                    ? `${knob.formatValue(params[idx])} (CC ${params[idx]}/127)`
                    : `Value ${params[idx]}/127`}
                </strong>
                <span>{knob.description}</span>
              </div>
            );
          })}

          <div className={s.mccFooter}>
            <div className={s.mccBankSwitches}>
              <span className={s.mccFooterLabel}>MCC Bank:</span>
              {(['A', 'B', 'C'] as const).map((bank) => (
                <span
                  key={bank}
                  className={`${s.bankChip} ${slot.bank === bank ? s.bankChipOn : ''}`}
                >
                  {bank}
                </span>
              ))}
            </div>
            <span className={s.mccCcRange}>
              {fxId === 'freqshift'
                ? `Total ${formatFreqShiftTotalHz(params[0], params[1])} · `
                : ''}
              CC {slot.ccNumbers[0]}–{slot.ccNumbers[3]}
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className={s.panel} aria-label="Routing, filter and MCC FX setup">
      <header className={s.panelHead}>
        <span className={s.panelName}>SIGNAL ROUTING &amp; MCC FX</span>
        <span className={s.panelSub}>
          Out 1 filtered + FX1/FX2 · Out 2 unfiltered + FX3
          {supportsLiveParams ? ' · Live USB CC auditioning' : ''}
        </span>
        <span className={s.spacer} />
        <button
          type="button"
          className={s.toggleBtn}
          disabled={!connected || !supportsLiveParams || busySlot !== null}
          onClick={onResetFx}
          title="Reset FX1=noop, FX2=metalverb, FX3=noop and save to board"
        >
          Reset FX
        </button>
        <button
          type="button"
          className={`${s.toggleBtn} ${showCcNumbers ? s.toggleOn : ''}`}
          aria-pressed={showCcNumbers}
          onClick={() => setShowCcNumbers((v) => !v)}
        >
          MIDI CCs
        </button>
      </header>

      <div className={s.routingGrid}>
        {/* Group A -> Out 1 */}
        <div className={`${s.busColumn} ${s.busColumnA}`}>
          <div className={s.busTitleRow}>
            <span className={s.groupBadgeA}>OUT 1 (OUT L)</span>
            <span className={s.busDesc}>First 6 kick keys (C – F) · Filtered</span>
          </div>

          <div className={s.signalFlow} aria-label="Out 1 signal path">
            <span>C–F</span>
            <i>→</i>
            <span>P1 Drive</span>
            <i>→</i>
            <span>P3 LP</span>
            <i>→</i>
            <span>FX 1</span>
            <i>→</i>
            <span>FX 2</span>
            <i>→</i>
            <span>P4/P2 HP</span>
            <i>→</i>
            <b>Out 1</b>
          </div>

          <div className={s.filterCard}>
            <div className={s.filterCardHead}>
              <span>GROUP A PANEL FILTER &amp; DRIVE</span>
              <span className={s.filterTag}>Active on Out 1 only</span>
            </div>
            <div className={s.panelControlsGrid}>
              {GROUP_A_PANEL_CONTROLS.map((ctrl) => (
                <div key={ctrl.id} className={s.panelCtrlItem} title={ctrl.detail}>
                  <div className={s.panelCtrlTop}>
                    <span className={s.ctrlId}>{ctrl.id}</span>
                    <strong>{ctrl.name}</strong>
                  </div>
                  <span className={s.ctrlInput}>{ctrl.input}</span>
                </div>
              ))}
            </div>
          </div>

          <div className={s.fxList}>
            {groupASlots.map(renderFxCard)}
          </div>
        </div>

        {/* Group B -> Out 2 */}
        <div className={`${s.busColumn} ${s.busColumnB}`}>
          <div className={s.busTitleRow}>
            <span className={s.groupBadgeB}>OUT 2 (OUT R)</span>
            <span className={s.busDesc}>Second 6 keys (F# – B) · FX only, unfiltered</span>
          </div>

          <div className={s.signalFlow} aria-label="Out 2 signal path">
            <span>F#–B</span>
            <i>→</i>
            <span className={s.flowBypass}>Filter Bypassed</span>
            <i>→</i>
            <span>FX 3</span>
            <i>→</i>
            <b>Out 2</b>
          </div>

          <div className={s.bypassCard}>
            <span className={s.bypassMark} aria-hidden="true">✕</span>
            <div>
              <strong>P1–P4 Filter &amp; Drive Bypassed</strong>
              <p>
                Keys F# through B route straight into FX 3 and Out 2 with zero crossfeed from Group A
                (including isolated Rumble onset gating).
              </p>
            </div>
          </div>

          <div className={s.fxList}>
            {groupBSlots.map(renderFxCard)}
          </div>

          <div className={s.mccGuideCard}>
            <h5>MCC &amp; MOTION RECORDER SETUP</h5>
            <ul>
              <li>
                <b>3-Bank MCC Cascade:</b> Set MCC modules to <b>Bank A</b> (FX 1, CC 20–23), <b>Bank B</b> (FX 2, CC 27–30), and <b>Bank C</b> (FX 3, CC 85–88). The 16bit accepts MIDI CCs on any channel.
              </li>
              <li>
                <b>Live USB Audition:</b> Dragging the sliders above sends <code>set-fx-param</code> through the exact MCC CC path (temporary; hardware MCC knobs take over when turned).
              </li>
              <li>
                <b>Filter CCs &amp; Motion Recorder:</b> CC 71 mirrors P3 Lowpass and CC 74 mirrors P4 Highpass on Out 1. The <b>MODE</b> button records 4 bars (24 PPQN MIDI clock) of P1–P4 plus all 12 MCC CCs in RAM; changing an FX slot or uploading resets FX params and clears RAM motion.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
