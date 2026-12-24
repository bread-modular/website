'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BOARD_PSRAM_TOTAL_BYTES,
  BOARD_SAMPLE_RATE,
  BOARD_WAV_HEADER_BYTES,
  FX_OPTIONS,
  FX_SLOTS,
  LATEST_FIRMWARE_VERSION,
  MAX_TOTAL_PCM_BYTES,
  MAX_UPLOAD_WAV_BYTES,
  SAMPLER_KEYS,
  defaultParamsForFx,
  type FxId,
  type FxSlotKey,
} from './constants';
import {
  createDefaultEdit,
  decodeAndConvertWav,
  renderEditedSample,
  WavError,
  type DecodedWavSource,
  type SampleEdit,
} from './wav';
import {
  DemoSamplerPort,
  isWebSerialSupported,
  requestSamplerPort,
  SamplerSerialClient,
  type BoardInfo,
  type SerialLogEntry,
  type UploadProgress,
} from './serial';
import { SamplePreviewPlayer } from './preview';
import SplitKeyboard, { type SlotBadgeState } from './SplitKeyboard';
import WaveformEditor from './WaveformEditor';
import MccFxPanel from './MccFxPanel';
import s from './sampler.module.css';

interface SlotSampleDraft {
  source: DecodedWavSource;
  edit: SampleEdit;
  uploaded: boolean;
}

type ConnectionState = 'idle' | 'connecting' | 'live' | 'demo' | 'error';

const DEFAULT_FX_STATE: Record<FxSlotKey, FxId> = {
  fx1: FX_SLOTS[0].defaultFx,
  fx2: FX_SLOTS[1].defaultFx,
  fx3: FX_SLOTS[2].defaultFx,
};

function defaultFxParams(fx: Record<FxSlotKey, FxId>): Record<FxSlotKey, [number, number, number, number]> {
  return {
    fx1: defaultParamsForFx(fx.fx1),
    fx2: defaultParamsForFx(fx.fx2),
    fx3: defaultParamsForFx(fx.fx3),
  };
}

function fmtMem(bytes: number | null): string {
  if (bytes === null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return String(err);
}

export default function SamplerApp({ className }: { className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const clientRef = useRef<SamplerSerialClient | null>(null);
  const previewRef = useRef<SamplePreviewPlayer | null>(null);
  const paramTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const [narrow, setNarrow] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
  const [hasSerial, setHasSerial] = useState(true);

  const [connState, setConnState] = useState<ConnectionState>('idle');
  const [statusText, setStatusText] = useState('Not connected');
  const [note, setNote] = useState<{ text: string; error?: boolean }>({
    text: 'Plug the 16bit Eurorack module into USB-C and press Connect, or press Demo to test every workflow without hardware.',
  });
  const [boardInfo, setBoardInfo] = useState<BoardInfo | null>(null);
  const [fxState, setFxState] = useState<Record<FxSlotKey, FxId>>(DEFAULT_FX_STATE);
  const [fxParams, setFxParams] = useState<Record<FxSlotKey, [number, number, number, number]>>(
    () => defaultFxParams(DEFAULT_FX_STATE),
  );
  const [busyFxSlot, setBusyFxSlot] = useState<FxSlotKey | null>(null);
  const [logs, setLogs] = useState<SerialLogEntry[]>([]);

  // Default to C# (slot 1, first uploadable Group A slot)
  const [selectedKey, setSelectedKey] = useState<number>(1);
  const [drafts, setDrafts] = useState<Record<number, SlotSampleDraft | undefined>>({});
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploadBanner, setUploadBanner] = useState<{ text: string; error?: boolean } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadFraction, setPlayheadFraction] = useState(0);

  const appendLog = useCallback((entry: SerialLogEntry) => {
    setLogs((prev) => [...prev.slice(-49), entry]);
  }, []);

  useEffect(() => {
    setHasSerial(isWebSerialSupported());
    previewRef.current = new SamplePreviewPlayer();
    const timers = paramTimersRef.current;
    return () => {
      for (const k of Object.keys(timers)) {
        clearTimeout(timers[k]);
        delete timers[k];
      }
      previewRef.current?.dispose();
      previewRef.current = null;
      void clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const isNarrow = el.clientWidth < 900;
      setNarrow(isNarrow);
      if (!isNarrow) setSideOpen(false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const stopPreview = useCallback(() => {
    previewRef.current?.stop();
    setIsPlaying(false);
    setPlayheadFraction(0);
  }, []);

  const disconnect = useCallback(async (reason?: string) => {
    const existing = clientRef.current;
    clientRef.current = null;
    if (existing) {
      await existing.disconnect(reason);
    }
    setConnState('idle');
    setStatusText('Not connected');
    setBoardInfo(null);
    setBusyFxSlot(null);
    setUploading(false);
    setDeleting(false);
    setUploadProgress(null);
    if (reason) {
      setNote({ text: reason, error: true });
    }
  }, []);

  const connect = useCallback(
    async (demo: boolean) => {
      await disconnect();
      setConnState('connecting');
      setStatusText(demo ? 'Starting demo…' : 'Connecting…');
      setUploadBanner(null);

      let port;
      try {
        port = demo ? new DemoSamplerPort() : await requestSamplerPort();
      } catch (err) {
        const msg = errorMessage(err);
        const cancelled = /No port selected|AbortError|cancel/i.test(msg);
        setConnState(cancelled ? 'idle' : 'error');
        setStatusText('Not connected');
        if (!cancelled) setNote({ text: msg, error: true });
        return;
      }

      const client = new SamplerSerialClient({
        chunkDelayMs: demo ? 0 : 5,
        onLog: appendLog,
        onDisconnect: (reason) => {
          if (clientRef.current !== client) return;
          clientRef.current = null;
          setConnState('idle');
          setStatusText('Not connected');
          setBoardInfo(null);
          setUploading(false);
          setDeleting(false);
          setUploadProgress(null);
          if (reason) setNote({ text: reason, error: true });
        },
      });
      clientRef.current = client;

      try {
        await client.connect(port);
        if (!demo) {
          await new Promise((r) => setTimeout(r, 250));
        }
        const info = await client.queryBoardInfo();
        if (clientRef.current !== client) return;
        setBoardInfo(info);
        setFxState(info.fx);
        setFxParams(defaultFxParams(info.fx));
        setConnState(demo ? 'demo' : 'live');
        setStatusText(demo ? `Demo · v${info.version}` : `Connected · v${info.version}`);
        setNote({
          text: demo
            ? `Demo mode active (v${info.version}): full serial protocol, WAV conversion, trim/fade/preview, CRC32 upload and live MCC FX controls (including Frequency Shifter) run locally.`
            : info.routing === 'split'
              ? info.supportedFx.includes('freqshift')
                ? `Connected to 16bit Sampler v${info.version} (split outputs). Click keys to trigger, edit & upload WAVs, or tweak MCC FX live.`
                : `Connected to 16bit Sampler v${info.version} (split outputs — update to v${LATEST_FIRMWARE_VERSION} for Frequency Shifter MCC FX).`
              : `Connected to 16bit Sampler v${info.version} (legacy firmware — update to v${LATEST_FIRMWARE_VERSION} for split Out 1/Out 2 routing, Frequency Shifter, and live FX controls).`,
        });
      } catch (err) {
        await client.disconnect();
        if (clientRef.current === client) clientRef.current = null;
        setConnState('error');
        setStatusText('Connection failed');
        setNote({ text: errorMessage(err), error: true });
      }
    },
    [appendLog, disconnect],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (new URLSearchParams(window.location.search).has('demo')) {
      void connect(true);
    }
  }, [connect]);

  const connected = connState === 'live' || connState === 'demo';
  const busy = uploading || deleting;
  const currentKeyDef = SAMPLER_KEYS[selectedKey];
  const currentDraft = drafts[selectedKey];
  const currentBoardSamples = boardInfo?.slotSamples[selectedKey] ?? 0;
  const maxUploadWavBytes = boardInfo?.maxUploadWavBytes ?? MAX_UPLOAD_WAV_BYTES;
  const maxTotalPcmBytes = boardInfo?.maxTotalPcmBytes ?? MAX_TOTAL_PCM_BYTES;
  const maxSlotSec = Math.floor((maxUploadWavBytes - BOARD_WAV_HEADER_BYTES) / 2) / BOARD_SAMPLE_RATE;

  const rendered = useMemo(() => {
    if (!currentDraft) return null;
    return renderEditedSample(currentDraft.source, currentDraft.edit, {
      budget: {
        existingSlotPcmBytes: selectedKey > 0 ? currentBoardSamples * 2 : 0,
        totalUsedPcmBytes: boardInfo?.usedPcmBytes ?? 0,
        maxUploadWavBytes,
        maxSlotPcmBytes: boardInfo?.maxSlotPcmBytes,
        maxTotalPcmBytes,
      },
    });
  }, [
    currentDraft,
    selectedKey,
    currentBoardSamples,
    boardInfo?.usedPcmBytes,
    boardInfo?.maxSlotPcmBytes,
    maxUploadWavBytes,
    maxTotalPcmBytes,
  ]);

  const slotBadges = useMemo<Record<number, SlotBadgeState | undefined>>(() => {
    const out: Record<number, SlotBadgeState | undefined> = {};
    for (const k of SAMPLER_KEYS) {
      const d = drafts[k.id];
      const boardSamples = boardInfo?.slotSamples[k.id] ?? 0;
      if (d || boardSamples > 0) {
        out[k.id] = {
          hasStagedFile: !!d,
          uploaded: !!d?.uploaded,
          boardSamples,
          fileName: d?.source.fileName,
        };
      }
    }
    return out;
  }, [drafts, boardInfo]);

  const refreshBoardMetrics = useCallback(async () => {
    const client = clientRef.current;
    if (!client?.isConnected()) return;
    const [samples, psram] = await Promise.all([
      client.querySamples(),
      client.queryPsramUsage(),
    ]);
    setBoardInfo((prev) => {
      if (!prev) return prev;
      const nextSamples = samples ?? prev.slotSamples;
      const usedPcmBytes = nextSamples.slice(1).reduce((sum, n) => sum + n * 2, 0);
      return {
        ...prev,
        slotSamples: nextSamples,
        usedPcmBytes,
        psramUsageBytes: psram ?? prev.psramUsageBytes,
      };
    });
  }, []);

  const handleSelectKey = useCallback(
    (keyId: number) => {
      stopPreview();
      setSelectedKey(keyId);
      setFileError(null);
      setUploadBanner(null);
      if (clientRef.current?.isConnected() && !busy) {
        void clientRef.current.playSample(keyId).catch((err) => {
          setNote({ text: `Could not trigger key: ${errorMessage(err)}`, error: true });
        });
      }
    },
    [stopPreview, busy],
  );

  const handleTriggerSelected = useCallback(async () => {
    if (!clientRef.current?.isConnected()) return;
    try {
      await clientRef.current.playSample(selectedKey);
    } catch (err) {
      setNote({ text: `Could not trigger ${currentKeyDef.note}: ${errorMessage(err)}`, error: true });
    }
  }, [currentKeyDef.note, selectedKey]);

  const handleDeleteSelected = useCallback(async () => {
    if (!clientRef.current?.isConnected() || selectedKey === 0) return;
    setDeleting(true);
    setUploadBanner(null);
    const targetKey = selectedKey;
    const targetNote = SAMPLER_KEYS[targetKey].note;
    try {
      await clientRef.current.deleteSample(targetKey);
      setDrafts((prev) => {
        const existing = prev[targetKey];
        if (!existing) return prev;
        return { ...prev, [targetKey]: { ...existing, uploaded: false } };
      });
      await refreshBoardMetrics();
      setUploadBanner({ text: `Deleted sample from ${targetNote} (Slot ${String(targetKey).padStart(2, '0')}).` });
      setNote({ text: `Removed ${SAMPLER_KEYS[targetKey].flashPath} from board.` });
    } catch (err) {
      const msg = errorMessage(err);
      setUploadBanner({ text: `Delete failed: ${msg}`, error: true });
      setNote({ text: `Delete on ${targetNote} failed: ${msg}`, error: true });
    } finally {
      setDeleting(false);
    }
  }, [refreshBoardMetrics, selectedKey]);

  const loadWavFile = useCallback(
    async (file: File) => {
      stopPreview();
      setFileError(null);
      setUploadBanner(null);

      if (selectedKey === 0) {
        setFileError('Key C (slot 0) uses the built-in flash kick and cannot be overwritten. Pick C# through B.');
        return;
      }

      const lower = file.name.toLowerCase();
      if (lower.includes('.') && !lower.endsWith('.wav')) {
        setFileError(`"${file.name}" is not a .wav file. Only uncompressed WAV files are supported.`);
        return;
      }

      try {
        const buffer = await file.arrayBuffer();
        const decoded = decodeAndConvertWav(buffer, file.name);
        const defaultEdit = createDefaultEdit(decoded.durationSec, maxSlotSec);
        setDrafts((prev) => ({
          ...prev,
          [selectedKey]: { source: decoded, edit: defaultEdit, uploaded: false },
        }));
        if (decoded.durationSec > maxSlotSec) {
          setUploadBanner({
            text: `Loaded ${decoded.durationSec.toFixed(2)} s WAV and auto-trimmed to the ${maxSlotSec.toFixed(2)} s per-slot board limit. Adjust trim handles if needed.`,
          });
        }
      } catch (err) {
        const msg =
          err instanceof WavError
            ? err.message
            : `Could not read WAV file: ${errorMessage(err)}`;
        setFileError(msg);
      }
    },
    [maxSlotSec, selectedKey, stopPreview],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void loadWavFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (busy || selectedKey === 0) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void loadWavFile(file);
  };

  const handleEditChange = useCallback(
    (nextEdit: SampleEdit) => {
      stopPreview();
      setUploadBanner(null);
      setDrafts((prev) => {
        const existing = prev[selectedKey];
        if (!existing) return prev;
        return {
          ...prev,
          [selectedKey]: { ...existing, edit: nextEdit, uploaded: false },
        };
      });
    },
    [selectedKey, stopPreview],
  );

  const handlePreviewToggle = useCallback(() => {
    if (!rendered || !previewRef.current) return;
    if (isPlaying) {
      stopPreview();
      return;
    }
    try {
      setIsPlaying(true);
      setPlayheadFraction(0);
      previewRef.current.play(rendered.previewFloat32, {
        onProgress: (frac) => setPlayheadFraction(frac),
        onEnd: () => {
          setIsPlaying(false);
          setPlayheadFraction(0);
        },
      });
    } catch (err) {
      setIsPlaying(false);
      setFileError(`Could not preview audio: ${errorMessage(err)}`);
    }
  }, [isPlaying, rendered, stopPreview]);

  const handleUpload = useCallback(async () => {
    if (!rendered || !clientRef.current?.isConnected() || selectedKey === 0) return;
    if (!rendered.withinBoardLimit) {
      setUploadBanner({ text: rendered.limitError || 'Sample exceeds board limits.', error: true });
      return;
    }

    stopPreview();
    setUploading(true);
    setUploadBanner(null);
    setUploadProgress({ phase: 'preparing', sentChars: 0, totalChars: rendered.base64Length, percent: 0 });

    const targetKey = selectedKey;
    const targetNote = SAMPLER_KEYS[targetKey].note;

    try {
      await clientRef.current.uploadSample(targetKey, rendered, (p) => setUploadProgress(p));
      setDrafts((prev) => {
        const existing = prev[targetKey];
        if (!existing) return prev;
        return { ...prev, [targetKey]: { ...existing, uploaded: true } };
      });
      await refreshBoardMetrics();
      setUploadBanner({
        text: `Uploaded to ${targetNote} (Slot ${String(targetKey).padStart(2, '0')}, ${SAMPLER_KEYS[targetKey].outputLabel}).`,
      });
      setNote({
        text: `Sample saved to ${targetNote} (${SAMPLER_KEYS[targetKey].flashPath}).`,
      });
    } catch (err) {
      const msg = errorMessage(err);
      setUploadBanner({ text: `Upload failed: ${msg}`, error: true });
      setNote({ text: `Upload to ${targetNote} failed: ${msg}`, error: true });
    } finally {
      setUploading(false);
    }
  }, [refreshBoardMetrics, rendered, selectedKey, stopPreview]);

  const handleFxChange = useCallback(async (slot: FxSlotKey, fx: FxId) => {
    if (!clientRef.current?.isConnected()) return;
    setBusyFxSlot(slot);
    try {
      const updated = await clientRef.current.setFx(slot, fx);
      setFxState(updated);
      setFxParams(defaultFxParams(updated));
      await refreshBoardMetrics();
      setNote({
        text: `${slot.toUpperCase()} set to ${fx}. Audio restarted on the module (FX params reset, RAM motion cleared).`,
      });
    } catch (err) {
      setNote({ text: `Could not update ${slot.toUpperCase()}: ${errorMessage(err)}`, error: true });
    } finally {
      setBusyFxSlot(null);
    }
  }, [refreshBoardMetrics]);

  const handleFxParamChange = useCallback(
    (slot: FxSlotKey, slotIndex: 1 | 2 | 3, paramIndex: 0 | 1 | 2 | 3, value: number) => {
      const clamped = Math.max(0, Math.min(127, Math.round(value)));
      setFxParams((prev) => {
        const nextTuple = [...prev[slot]] as [number, number, number, number];
        nextTuple[paramIndex] = clamped;
        return { ...prev, [slot]: nextTuple };
      });

      const key = `${slotIndex}-${paramIndex}`;
      if (paramTimersRef.current[key]) {
        clearTimeout(paramTimersRef.current[key]);
      }
      paramTimersRef.current[key] = setTimeout(() => {
        delete paramTimersRef.current[key];
        const client = clientRef.current;
        if (!client?.isConnected()) return;
        void client.setFxParam(slotIndex, paramIndex, clamped).catch((err) => {
          setNote({ text: `FX param error: ${errorMessage(err)}`, error: true });
        });
      }, 35);
    },
    [],
  );

  const handleResetFx = useCallback(async () => {
    if (!clientRef.current?.isConnected()) return;
    setBusyFxSlot('fx1');
    try {
      const updated = await clientRef.current.resetFx();
      setFxState(updated);
      setFxParams(defaultFxParams(updated));
      await refreshBoardMetrics();
      setNote({ text: 'FX slots reset to defaults (FX1: noop, FX2: metalverb, FX3: noop).' });
    } catch (err) {
      setNote({ text: `Could not reset FX: ${errorMessage(err)}`, error: true });
    } finally {
      setBusyFxSlot(null);
    }
  }, [refreshBoardMetrics]);

  const handlePing = useCallback(async () => {
    if (!clientRef.current?.isConnected()) return;
    try {
      await clientRef.current.ping();
      setNote({ text: 'Pong received — 16bit LED blinked 3×.' });
    } catch (err) {
      setNote({ text: `Ping failed: ${errorMessage(err)}`, error: true });
    }
  }, []);

  const statusBadgeClass =
    connState === 'live' || connState === 'demo'
      ? s.badgeOn
      : connState === 'error'
        ? s.badgeErr
        : '';

  const psramPct =
    boardInfo?.psramUsageBytes != null
      ? Math.min(100, Math.round((boardInfo.psramUsageBytes / BOARD_PSRAM_TOTAL_BYTES) * 100))
      : 0;
  const totalSamplePct = boardInfo
    ? Math.min(100, Math.round((boardInfo.usedPcmBytes / boardInfo.maxTotalPcmBytes) * 100))
    : 0;

  return (
    <div
      ref={rootRef}
      className={`${s.root} ${narrow ? s.narrow : ''} ${sideOpen ? s.sideOpen : ''} ${className ?? ''}`}
    >
      <div className={s.app}>
        <div className={s.main}>
          {/* Mobile top bar */}
          <div className={s.mobileBar}>
            <span className={s.mobileBrand}>16BIT SAMPLER</span>
            <span className={`${s.badge} ${statusBadgeClass}`}>
              <span className={s.dot} />
              <span>{statusText}</span>
            </span>
            <span className={s.spacer} />
            <button
              type="button"
              className={s.btn}
              onClick={() => setSideOpen((v) => !v)}
              aria-expanded={sideOpen}
            >
              {sideOpen ? 'Close' : 'Connection'}
            </button>
          </div>

          <div className={s.scrollArea}>
            {/* Section 1: Split Keyboard & Sample Setup */}
            <section className={s.panel} aria-label="Split keyboard and sample setup">
              <header className={s.panelHead}>
                <span className={s.panelName}>SAMPLES &amp; SPLIT KEYBOARD</span>
                <span className={s.panelSub}>
                  Click a key to select{connected ? ' & trigger on board' : ''} · WAV-only browser conversion (44.1 kHz mono PCM16)
                </span>
              </header>

              <div className={s.panelBody}>
                <SplitKeyboard
                  selectedKey={selectedKey}
                  onSelectKey={handleSelectKey}
                  slotStates={slotBadges}
                  disabled={busy}
                  connected={connected}
                />

                {/* Selected Slot Header */}
                <div className={s.slotHeader}>
                  <div className={s.slotIdentity}>
                    <span
                      className={`${s.slotKeyPill} ${
                        currentKeyDef.group === 'A' ? s.slotKeyPillA : s.slotKeyPillB
                      }`}
                    >
                      {currentKeyDef.note}
                    </span>
                    <div className={s.slotMetaText}>
                      <strong>
                        Slot {String(currentKeyDef.id).padStart(2, '0')} · Group {currentKeyDef.group} →{' '}
                        {currentKeyDef.outputLabel} (
                        {currentKeyDef.group === 'A' ? 'Filtered + FX1/FX2' : 'Unfiltered · FX3 only'})
                      </strong>
                      <span>
                        {currentKeyDef.flashPath}
                        {connected && !currentKeyDef.builtIn && (
                          <>
                            {' · '}
                            {currentBoardSamples > 0
                              ? `On board: ${(currentBoardSamples / BOARD_SAMPLE_RATE).toFixed(2)} s (${fmtMem(currentBoardSamples * 2)})`
                              : 'Empty on board'}
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className={s.slotActions}>
                    <button
                      type="button"
                      className={s.btn}
                      disabled={!connected || busy}
                      onClick={() => void handleTriggerSelected()}
                    >
                      Trigger {currentKeyDef.note}
                    </button>
                    {!currentKeyDef.builtIn && (
                      <>
                        <button
                          type="button"
                          className={s.btn}
                          disabled={busy}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          {currentDraft ? 'Replace WAV…' : 'Choose WAV…'}
                        </button>
                        {connected && boardInfo?.supportsV2 && currentBoardSamples > 0 && (
                          <button
                            type="button"
                            className={`${s.btn} ${s.btnDanger}`}
                            disabled={busy}
                            onClick={() => void handleDeleteSelected()}
                          >
                            {deleting ? 'Deleting…' : 'Delete'}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".wav,audio/wav,audio/x-wav"
                  className={s.hiddenInput}
                  aria-label="Select WAV audio file"
                  onChange={handleFileChange}
                />

                {/* Built-in key C notice OR WAV dropzone + waveform editor */}
                {currentKeyDef.builtIn ? (
                  <div className={s.builtInNotice}>
                    <strong>Built-in Kick on Key C (Slot 00)</strong>
                    <span>
                      Key C always plays the compiled-in flash kick through Group A / Out 1 (P1 KickDrive,
                      P3/P4 Filter, FX 1 &amp; FX 2) and cannot be overwritten. Select keys C#–F for custom
                      Out 1 samples, or F#–B for unfiltered Out 2 samples.
                    </span>
                  </div>
                ) : (
                  <>
                    {!currentDraft ? (
                      <div
                        className={`${s.dropzone} ${dragOver ? s.dropzoneActive : ''}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOver(true);
                        }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={handleDrop}
                      >
                        <div className={s.dropzoneTitle}>
                          Drop a .wav file here for {currentKeyDef.note} ({currentKeyDef.outputLabel})
                        </div>
                        <p className={s.dropzoneHint}>
                          WAV files only (8/16/24/32-bit PCM or 32/64-bit IEEE float, any channel count or
                          sample rate). Converted in your browser to mono 44.1 kHz 16-bit PCM with all
                          metadata chunks stripped. Max {maxSlotSec.toFixed(1)} s per slot (6 MiB total across slots 1–11).
                        </p>
                        <button
                          type="button"
                          className={`${s.btn} ${s.btnPrimary}`}
                          disabled={busy}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          Select WAV File
                        </button>
                      </div>
                    ) : (
                      rendered && (
                        <>
                          <WaveformEditor
                            source={currentDraft.source}
                            edit={currentDraft.edit}
                            rendered={rendered}
                            group={currentKeyDef.group}
                            maxUploadWavBytes={maxUploadWavBytes}
                            isPlaying={isPlaying}
                            playheadFraction={playheadFraction}
                            disabled={busy}
                            onChangeEdit={handleEditChange}
                            onPreviewToggle={handlePreviewToggle}
                          />

                          <div className={s.uploadBarRow}>
                            {uploading && uploadProgress ? (
                              <div className={s.uploadProgressWrap} role="status">
                                <span className={s.uploadProgressLabel}>
                                  {uploadProgress.phase === 'waiting-ready' && 'Waiting for board PSRAM buffer…'}
                                  {uploadProgress.phase === 'sending' &&
                                    `Uploading rendered WAV (${uploadProgress.percent}% · ${uploadProgress.sentChars.toLocaleString()} / ${uploadProgress.totalChars.toLocaleString()} Base64 chars)`}
                                  {uploadProgress.phase === 'verifying' && 'Verifying CRC32 & writing LittleFS flash…'}
                                  {uploadProgress.phase === 'preparing' && 'Preparing CRC32 + Base64 upload…'}
                                </span>
                                <div className={s.limitTrack}>
                                  <div className={s.limitFill} style={{ width: `${uploadProgress.percent}%` }} />
                                </div>
                              </div>
                            ) : (
                              <span className={s.fileMeta}>
                                Sends only the final trimmed, faded, metadata-stripped 44.1 kHz PCM16 mono WAV
                                with IEEE CRC32 verification.
                              </span>
                            )}

                            <button
                              type="button"
                              className={`${s.btn} ${s.btnPrimary}`}
                              disabled={!connected || busy || !rendered.withinBoardLimit}
                              onClick={() => void handleUpload()}
                              data-testid="upload-btn"
                            >
                              {uploading
                                ? 'Uploading…'
                                : `Upload to ${currentKeyDef.note} (${currentKeyDef.outputLabel})`}
                            </button>
                          </div>
                        </>
                      )
                    )}
                  </>
                )}

                {fileError && (
                  <div className={s.errorBanner} role="alert">
                    {fileError}
                  </div>
                )}

                {uploadBanner && (
                  <div
                    className={uploadBanner.error ? s.errorBanner : s.okBanner}
                    role={uploadBanner.error ? 'alert' : 'status'}
                  >
                    {uploadBanner.text}
                  </div>
                )}
              </div>
            </section>

            {/* Section 2: Split Routing, Filter & MCC FX Setup */}
            <MccFxPanel
              fxState={fxState}
              fxParams={fxParams}
              supportedFx={boardInfo?.supportedFx ?? FX_OPTIONS}
              busySlot={busyFxSlot}
              connected={connected && !busy}
              supportsLiveParams={!!boardInfo?.supportsV2}
              onChangeFx={(slot, fx) => void handleFxChange(slot, fx)}
              onChangeFxParam={handleFxParamChange}
              onResetFx={() => void handleResetFx()}
            />
          </div>

          {/* Connection Gate Overlay */}
          {!connected && (
            <div className={s.gate}>
              <div className={s.gateBox}>
                <div className={s.brand}>
                  16BIT <small>Eurorack Sampler · split outputs &amp; MCC FX</small>
                </div>
                <span className={`${s.badge} ${statusBadgeClass}`}>
                  <span className={s.dot} />
                  <span>{statusText}</span>
                </span>
                {!hasSerial && (
                  <p className={s.noteError}>
                    This browser has no Web Serial API. Use Chrome or Edge to connect over USB, or press
                    Demo to test sample conversion, trimming and MCC FX setup locally.
                  </p>
                )}
                <p className={note.error ? s.noteError : s.note}>{note.text}</p>
                <div className={s.gateButtons}>
                  <button
                    type="button"
                    className={`${s.btn} ${s.btnPrimary}`}
                    disabled={connState === 'connecting' || !hasSerial}
                    onClick={() => void connect(false)}
                  >
                    Connect
                  </button>
                  <button
                    type="button"
                    className={s.btn}
                    disabled={connState === 'connecting'}
                    onClick={() => void connect(true)}
                  >
                    Demo
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Side Panel */}
        <div className={s.scrim} onClick={() => setSideOpen(false)} />
        <aside className={s.side} aria-label="Module connection and status">
          <div className={s.brand}>
            16BIT <small>Eurorack Sampler</small>
          </div>

          <div className={s.sideGroup}>
            <div className={s.twoCols}>
              {connected ? (
                <button
                  type="button"
                  className={s.btn}
                  disabled={busy}
                  onClick={() => void disconnect()}
                >
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  className={`${s.btn} ${s.btnPrimary}`}
                  disabled={connState === 'connecting' || !hasSerial}
                  onClick={() => void connect(false)}
                >
                  Connect
                </button>
              )}
              <button
                type="button"
                className={`${s.btn} ${connState === 'demo' ? s.btnSelected : ''}`}
                disabled={connState === 'connecting' || busy}
                onClick={() => (connState === 'demo' ? void disconnect() : void connect(true))}
              >
                Demo
              </button>
            </div>
            <span className={`${s.badge} ${statusBadgeClass}`}>
              <span className={s.dot} />
              <span>{statusText}</span>
            </span>
          </div>

          <div className={s.sideGroup}>
            <h4>Module</h4>
            <div className={s.statusTable}>
              <span>Firmware</span>
              <b>{boardInfo ? `v${boardInfo.version}${connState === 'demo' ? ' (demo)' : ''}` : '—'}</b>
              <span>Routing</span>
              <b>{boardInfo ? (boardInfo.routing === 'split' ? 'Split Out 1 / 2' : 'Legacy') : '—'}</b>
              <span>Audio</span>
              <b>44.1 kHz · PCM16</b>
              <span>Samples</span>
              <b>
                {boardInfo
                  ? `${fmtMem(boardInfo.usedPcmBytes)} / ${fmtMem(boardInfo.maxTotalPcmBytes)}`
                  : '—'}
              </b>
              <span>PSRAM</span>
              <b>
                {boardInfo?.psramUsageBytes != null
                  ? `${fmtMem(boardInfo.psramUsageBytes)} / 8 MB`
                  : '—'}
              </b>
            </div>
            {boardInfo && (
              <div className={s.limitTrack} title={`Sample memory: ${totalSamplePct}% of 6 MiB`}>
                <div className={s.limitFill} style={{ width: `${totalSamplePct}%` }} />
              </div>
            )}
            {boardInfo?.psramUsageBytes != null && (
              <div className={s.limitTrack} title={`PSRAM usage: ${psramPct}% of 8 MB`}>
                <div className={s.limitFill} style={{ width: `${psramPct}%` }} />
              </div>
            )}
            <button
              type="button"
              className={s.btn}
              disabled={!connected || busy}
              onClick={() => void handlePing()}
            >
              Ping / Blink LED
            </button>
          </div>

          <div className={s.sideGroup}>
            <h4>Status</h4>
            <p className={note.error ? s.noteError : s.note}>{note.text}</p>
          </div>

          <div className={s.logBox} aria-label="USB serial log">
            {logs.length === 0 ? (
              <span className={s.logLine}>Serial log idle.</span>
            ) : (
              logs.map((entry, idx) => (
                <div
                  key={`${entry.ts}-${idx}`}
                  className={`${s.logLine} ${
                    entry.dir === 'tx' ? s.logTx : entry.dir === 'error' ? s.logErr : ''
                  }`}
                >
                  {entry.dir === 'tx' ? '→ ' : entry.dir === 'rx' ? '← ' : '· '}
                  {entry.text}
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
