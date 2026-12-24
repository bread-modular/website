'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BOARD_SAMPLE_RATE,
  BOARD_WAV_HEADER_BYTES,
  MAX_UPLOAD_WAV_BYTES,
  type OutputGroup,
} from './constants';
import {
  buildWaveformPeaks,
  clampEdit,
  createDefaultEdit,
  type DecodedWavSource,
  type RenderedBoardSample,
  type SampleEdit,
} from './wav';
import s from './sampler.module.css';

export interface WaveformEditorProps {
  source: DecodedWavSource;
  edit: SampleEdit;
  rendered: RenderedBoardSample;
  group: OutputGroup;
  maxUploadWavBytes?: number;
  isPlaying: boolean;
  playheadFraction: number;
  disabled?: boolean;
  // While an upload runs, its progress takes the place of the file size
  progress?: { label: string; percent: number } | null;
  uploadButton?: React.ReactNode;
  onChangeEdit: (next: SampleEdit) => void;
  onPreviewToggle: () => void;
}

type DragTarget = 'start' | 'end' | null;

function fmtSec(sec: number): string {
  if (sec < 1) return `${Math.round(sec * 1000)} ms`;
  return `${sec.toFixed(2)} s`;
}

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function WaveformEditor({
  source,
  edit,
  rendered,
  group,
  maxUploadWavBytes = MAX_UPLOAD_WAV_BYTES,
  isPlaying,
  playheadFraction,
  disabled = false,
  progress = null,
  uploadButton,
  onChangeEdit,
  onPreviewToggle,
}: WaveformEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragTarget>(null);
  const editBeforeDragRef = useRef<SampleEdit | null>(null);
  const [canvasWidth, setCanvasWidth] = useState(640);

  const peaks = useMemo(
    () => buildWaveformPeaks(source.mono44k, Math.max(240, Math.min(1200, canvasWidth))),
    [source.mono44k, canvasWidth],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0) setCanvasWidth(Math.round(rect.width));
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width || canvasWidth);
    const cssH = Math.max(1, rect.height || 140);
    const pxW = Math.round(cssW * dpr);
    const pxH = Math.round(cssH * dpr);
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#0e0e0d';
    ctx.fillRect(0, 0, cssW, cssH);

    const midY = cssH / 2;
    ctx.strokeStyle = '#242421';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(cssW, midY);
    ctx.moveTo(0, cssH * 0.25);
    ctx.lineTo(cssW, cssH * 0.25);
    ctx.moveTo(0, cssH * 0.75);
    ctx.lineTo(cssW, cssH * 0.75);
    ctx.stroke();

    const dur = Math.max(1 / BOARD_SAMPLE_RATE, source.durationSec);
    const startX = (rendered.appliedTrimStartSec / dur) * cssW;
    const endX = (rendered.appliedTrimEndSec / dur) * cssW;
    const fadeInW = (rendered.appliedFadeInSec / dur) * cssW;
    const fadeOutW = (rendered.appliedFadeOutSec / dur) * cssW;

    const accent = group === 'A' ? '#e3a443' : '#5db7c9';
    const accentDim = 'rgba(143, 142, 133, 0.32)';
    const amp = cssH * 0.44;
    const buckets = peaks.min.length;

    for (let i = 0; i < buckets; i++) {
      const x = (i / buckets) * cssW;
      const inTrim = x >= startX && x <= endX;
      let env = 1;
      if (inTrim) {
        if (fadeInW > 0.5 && x < startX + fadeInW) {
          const t = (x - startX) / fadeInW;
          env *= 0.5 * (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, t))));
        }
        if (fadeOutW > 0.5 && x > endX - fadeOutW) {
          const t = (endX - x) / fadeOutW;
          env *= 0.5 * (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, t))));
        }
      }
      const lo = peaks.min[i] * (inTrim ? env : 1);
      const hi = peaks.max[i] * (inTrim ? env : 1);
      const yTop = midY - hi * amp;
      const yBot = midY - lo * amp;
      const barH = Math.max(1, yBot - yTop);
      ctx.fillStyle = inTrim ? accent : accentDim;
      ctx.fillRect(x, yTop, Math.max(1, cssW / buckets + 0.4), barH);
    }

    ctx.fillStyle = 'rgba(10, 10, 9, 0.62)';
    if (startX > 0) ctx.fillRect(0, 0, startX, cssH);
    if (endX < cssW) ctx.fillRect(endX, 0, cssW - endX, cssH);

    ctx.strokeStyle = 'rgba(240, 239, 236, 0.72)';
    ctx.lineWidth = 1.5;
    if (fadeInW > 1) {
      ctx.fillStyle = 'rgba(240, 239, 236, 0.08)';
      ctx.beginPath();
      ctx.moveTo(startX, cssH);
      ctx.lineTo(startX, 0);
      ctx.lineTo(startX + fadeInW, 0);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(startX, cssH - 4);
      ctx.lineTo(startX + fadeInW, 4);
      ctx.stroke();
    }
    if (fadeOutW > 1) {
      ctx.fillStyle = 'rgba(240, 239, 236, 0.08)';
      ctx.beginPath();
      ctx.moveTo(endX, cssH);
      ctx.lineTo(endX, 0);
      ctx.lineTo(endX - fadeOutW, 0);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(endX - fadeOutW, 4);
      ctx.lineTo(endX, cssH - 4);
      ctx.stroke();
    }

    const drawHandle = (x: number, label: string, alignRight: boolean) => {
      ctx.strokeStyle = rendered.withinBoardLimit ? '#f0efec' : '#d03b3b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, cssH);
      ctx.stroke();

      const flagW = 28;
      const flagH = 16;
      const fx = alignRight ? Math.max(0, x - flagW) : Math.min(cssW - flagW, x);
      ctx.fillStyle = rendered.withinBoardLimit ? accent : '#d03b3b';
      ctx.fillRect(fx, 0, flagW, flagH);
      ctx.fillStyle = '#1a1408';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, fx + flagW / 2, flagH / 2 + 0.5);
    };
    drawHandle(startX, 'IN', false);
    drawHandle(endX, 'OUT', true);

    if (isPlaying) {
      const px = startX + Math.max(0, Math.min(1, playheadFraction)) * (endX - startX);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, cssH);
      ctx.stroke();
    }

    ctx.restore();
  }, [peaks, source.durationSec, rendered, group, isPlaying, playheadFraction, canvasWidth]);

  const timeAtPointer = (e: React.PointerEvent<HTMLCanvasElement>): number => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = rect.width > 0 ? Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) : 0;
    return frac * source.durationSec;
  };

  const trimToPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const time = timeAtPointer(e);
    const next = dragRef.current === 'start'
      ? { ...edit, trimStartSec: Math.min(time, edit.trimEndSec - 0.005) }
      : { ...edit, trimEndSec: Math.max(time, edit.trimStartSec + 0.005) };
    onChangeEdit(clampEdit(next, source.durationSec));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const t = timeAtPointer(e);
    const distStart = Math.abs(t - edit.trimStartSec);
    const distEnd = Math.abs(t - edit.trimEndSec);
    dragRef.current = distStart <= distEnd ? 'start' : 'end';
    editBeforeDragRef.current = null;
    e.currentTarget.setPointerCapture(e.pointerId);
    // A finger may be about to scroll the page: it trims once it moves sideways or lifts
    if (e.pointerType !== 'touch') trimToPointer(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current || disabled) return;
    editBeforeDragRef.current ??= edit;
    trimToPointer(e);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current && !disabled && e.pointerType === 'touch') trimToPointer(e);
    dragRef.current = null;
  };

  // The browser took the touch over to scroll: undo what it trimmed on the way
  const handlePointerCancel = () => {
    if (dragRef.current && editBeforeDragRef.current) onChangeEdit(editBeforeDragRef.current);
    dragRef.current = null;
  };

  const maxSlotSec = Math.floor((maxUploadWavBytes - BOARD_WAV_HEADER_BYTES) / 2) / BOARD_SAMPLE_RATE;
  const trimmedSpanMs = Math.round(rendered.trimmedDurationSec * 1000);
  const maxMs = Math.round(source.durationSec * 1000);
  const startMs = Math.round(edit.trimStartSec * 1000);
  const endMs = Math.round(edit.trimEndSec * 1000);
  const fadeInMs = Math.round(edit.fadeInSec * 1000);
  const fadeOutMs = Math.round(edit.fadeOutSec * 1000);
  const maxFadeMs = Math.max(0, trimmedSpanMs);
  const slotLimitPct = Math.min(100, Math.round((rendered.wavByteLength / maxUploadWavBytes) * 100));

  return (
    <>
      <div className={s.waveBox}>
        <canvas
          ref={canvasRef}
          className={s.waveCanvas}
          aria-label="Editable sample waveform. Drag to adjust trim start and end."
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
        />
      </div>
      <div className={s.waveInfo}>
        <span>Drag the waveform to trim</span>
        <span>
          {fmtSec(rendered.appliedTrimStartSec)} – {fmtSec(rendered.appliedTrimEndSec)} ({fmtSec(rendered.trimmedDurationSec)})
        </span>
      </div>

      <div className={s.editControls}>
        <label>
          <span className={s.fieldHead}>
            <span>Trim Start</span>
            <b>{startMs} ms</b>
          </span>
          <input
            type="range"
            className={s.slider}
            min={0}
            max={Math.max(1, endMs - 5)}
            step={1}
            value={startMs}
            disabled={disabled}
            aria-label="Trim start milliseconds"
            onChange={(e) => {
              const v = Number(e.target.value) / 1000;
              onChangeEdit(clampEdit({ ...edit, trimStartSec: v }, source.durationSec));
            }}
          />
        </label>

        <label>
          <span className={s.fieldHead}>
            <span>Trim End</span>
            <b>{endMs} ms</b>
          </span>
          <input
            type="range"
            className={s.slider}
            min={Math.min(maxMs, startMs + 5)}
            max={Math.max(1, maxMs)}
            step={1}
            value={endMs}
            disabled={disabled}
            aria-label="Trim end milliseconds"
            onChange={(e) => {
              const v = Number(e.target.value) / 1000;
              onChangeEdit(clampEdit({ ...edit, trimEndSec: v }, source.durationSec));
            }}
          />
        </label>

        <label>
          <span className={s.fieldHead}>
            <span>Fade In</span>
            <b>{fadeInMs} ms</b>
          </span>
          <input
            type="range"
            className={s.slider}
            min={0}
            max={maxFadeMs}
            step={1}
            value={Math.min(fadeInMs, maxFadeMs)}
            disabled={disabled}
            aria-label="Fade in milliseconds"
            onChange={(e) => {
              const v = Number(e.target.value) / 1000;
              onChangeEdit(clampEdit({ ...edit, fadeInSec: v }, source.durationSec));
            }}
          />
        </label>

        <label>
          <span className={s.fieldHead}>
            <span>Fade Out</span>
            <b>{fadeOutMs} ms</b>
          </span>
          <input
            type="range"
            className={s.slider}
            min={0}
            max={maxFadeMs}
            step={1}
            value={Math.min(fadeOutMs, maxFadeMs)}
            disabled={disabled}
            aria-label="Fade out milliseconds"
            onChange={(e) => {
              const v = Number(e.target.value) / 1000;
              onChangeEdit(clampEdit({ ...edit, fadeOutSec: v }, source.durationSec));
            }}
          />
        </label>
      </div>

      {rendered.limitError && (
        <p className={s.error} role="alert">{rendered.limitError}</p>
      )}

      <div className={s.uploadRow}>
        <div className={s.actions}>
          <button
            type="button"
            className={`${s.btn} ${isPlaying ? s.btnStop : ''}`}
            onClick={onPreviewToggle}
            disabled={disabled}
            data-testid="preview-btn"
          >
            {isPlaying ? '■ Stop preview' : '▶ Preview'}
          </button>
          <button
            type="button"
            className={s.btn}
            disabled={disabled}
            onClick={() => onChangeEdit(createDefaultEdit(source.durationSec, maxSlotSec))}
          >
            Reset edits
          </button>
          {!rendered.withinBoardLimit && (
            <button
              type="button"
              className={s.btn}
              disabled={disabled}
              onClick={() =>
                onChangeEdit(
                  clampEdit(
                    { ...edit, trimEndSec: Math.min(source.durationSec, edit.trimStartSec + maxSlotSec) },
                    source.durationSec,
                  ),
                )
              }
            >
              Fit to {maxSlotSec.toFixed(1)} s limit
            </button>
          )}
        </div>
        <div className={s.uploadInfo} role={progress ? 'status' : undefined}>
          <span>
            {progress
              ? progress.label
              : `${fmtBytes(rendered.wavByteLength)} of ${fmtBytes(maxUploadWavBytes)} per key`}
          </span>
          <div className={s.limitTrack} aria-hidden="true">
            <div
              className={`${s.limitFill} ${rendered.withinBoardLimit ? '' : s.limitFillOver}`}
              style={{ width: `${progress ? progress.percent : slotLimitPct}%` }}
            />
          </div>
        </div>
        {uploadButton}
      </div>

      <details className={s.more}>
        <summary className={s.chevron}>File details</summary>
        <ul className={s.moreBody}>
          <li>
            Source: {source.originalChannels === 1 ? 'mono' : `${source.originalChannels} channels, mixed to mono`},{' '}
            {(source.originalSampleRate / 1000).toFixed(1)} kHz, {source.originalBitsPerSample}-bit{' '}
            {source.originalFormat === 'ieee-float' ? 'float' : 'PCM'}
            {source.strippedChunks.length > 0 ? `. Removed metadata: ${source.strippedChunks.join(', ')}` : ', no metadata'}
          </li>
          <li>Sent to the board: 44.1 kHz · 16-bit Mono PCM WAV, only the trimmed and faded part, checked with CRC32</li>
          <li>
            Board total after upload: {fmtBytes(rendered.projectedTotalPcmBytes)} of {fmtBytes(rendered.maxTotalPcmBytes)}
          </li>
        </ul>
      </details>
    </>
  );
}
