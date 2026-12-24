'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BOARD_PSRAM_TOTAL_BYTES,
  BOARD_SAMPLE_RATE,
  BOARD_WAV_HEADER_BYTES,
  FX_DEFINITIONS,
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

interface Note {
  text: string;
  error?: boolean;
  // Where it is about, so it shows there: the module (top bar), the selected key or the effects
  at?: 'key' | 'fx';
}

const IDLE_NOTE: Note = {
  text: 'Plug the module into USB-C and press Connect. No module? Demo runs everything in your browser.',
};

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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const clientRef = useRef<SamplerSerialClient | null>(null);
  const previewRef = useRef<SamplePreviewPlayer | null>(null);
  const paramTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const [infoOpen, setInfoOpen] = useState(false);
  const [hasSerial, setHasSerial] = useState(true);

  const [connState, setConnState] = useState<ConnectionState>('idle');
  const [statusText, setStatusText] = useState('Not connected');
  const [note, setNote] = useState<Note>(IDLE_NOTE);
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
    setNote(reason ? { text: reason, error: true } : IDLE_NOTE);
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
          setNote(reason ? { text: reason, error: true } : IDLE_NOTE);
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
        const updateFor = info.routing !== 'split'
          ? 'split Out 1/Out 2 routing, Frequency Shifter and live FX controls'
          : info.supportedFx.includes('freqshift') ? '' : 'the Frequency Shifter effect';
        setNote({
          text: updateFor
            ? `This module runs v${info.version}. Update to v${LATEST_FIRMWARE_VERSION} for ${updateFor}.`
            : '',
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
      setNote((prev) => (prev.at === 'key' ? { text: '' } : prev));
      if (clientRef.current?.isConnected() && !busy) {
        void clientRef.current.playSample(keyId).catch((err) => {
          setNote({ text: `Could not trigger key: ${errorMessage(err)}`, error: true, at: 'key' });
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
      setNote({ text: `Could not trigger ${currentKeyDef.note}: ${errorMessage(err)}`, error: true, at: 'key' });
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
    } catch (err) {
      const msg = errorMessage(err);
      setUploadBanner({ text: `Delete failed: ${msg}`, error: true });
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
    } catch (err) {
      const msg = errorMessage(err);
      setUploadBanner({ text: `Upload failed: ${msg}`, error: true });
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
        text: `FX ${slot.slice(2)} is now ${FX_DEFINITIONS[fx].title}. All FX settings and recorded motion were reset.`,
        at: 'fx',
      });
    } catch (err) {
      setNote({ text: `Could not update ${slot.toUpperCase()}: ${errorMessage(err)}`, error: true, at: 'fx' });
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
          setNote({ text: `FX param error: ${errorMessage(err)}`, error: true, at: 'fx' });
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
      setNote({ text: 'Effects are back to their defaults: only MetalVerb in FX 2.', at: 'fx' });
    } catch (err) {
      setNote({ text: `Could not reset FX: ${errorMessage(err)}`, error: true, at: 'fx' });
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

  const statusClass = connected ? s.statusOn : connState === 'error' ? s.statusErr : '';
  const psramBytes = boardInfo?.psramUsageBytes ?? null;
  const pct = (part: number, total: number) => Math.min(100, Math.round((part / total) * 100));

  const keyRoute = currentKeyDef.group === 'A' ? 'Out 1, through the filter, FX 1 and FX 2' : 'Out 2, through FX 3 only';
  const keyTitle = currentKeyDef.builtIn
    ? 'Built-in kick'
    : currentDraft
      ? currentDraft.source.fileName
      : currentBoardSamples > 0
        ? 'Sample on the module'
        : 'No sample yet';
  const onBoardText = connected && currentBoardSamples > 0 && !currentKeyDef.builtIn
    ? ` · ${(currentBoardSamples / BOARD_SAMPLE_RATE).toFixed(2)} s on the module (${fmtMem(currentBoardSamples * 2)})`
    : '';

  let progress: { label: string; percent: number } | null = null;
  if (uploading && uploadProgress) {
    const { phase, percent, sentChars, totalChars } = uploadProgress;
    const labels: Partial<Record<UploadProgress['phase'], string>> = {
      preparing: 'Preparing the upload…',
      'waiting-ready': 'Waiting for the module…',
      sending: `Uploading ${percent}% (${sentChars.toLocaleString()} of ${totalChars.toLocaleString()} characters)`,
      verifying: 'Checking and saving on the module…',
    };
    progress = { label: labels[phase] ?? 'Uploading…', percent };
  }

  return (
    <div className={`${s.root} ${className ?? ''}`}>
      <header className={s.bar}>
        <span className={s.brand}>16BIT SAMPLER</span>
        <span className={`${s.status} ${statusClass}`} role="status">
          <span className={s.dot} />
          {statusText}
        </span>
        {boardInfo && (
          <div className={s.barActions}>
            <button
              type="button"
              className={s.btn}
              aria-expanded={infoOpen}
              aria-controls="sampler-module-info"
              onClick={() => setInfoOpen((v) => !v)}
            >
              <span className={s.chevron}>Module</span>
            </button>
            <button type="button" className={s.btn} disabled={busy} onClick={() => void disconnect()}>
              {connState === 'demo' ? 'Exit demo' : 'Disconnect'}
            </button>
          </div>
        )}
      </header>

      {boardInfo && (
        <div id="sampler-module-info" className={s.moduleInfo} hidden={!infoOpen}>
          <div className={s.moduleFacts}>
            <dl className={s.factTable}>
              <dt>Firmware</dt>
              <dd>v{boardInfo.version}{connState === 'demo' ? ' (demo)' : ''}</dd>
              <dt>Routing</dt>
              <dd>{boardInfo.routing === 'split' ? 'Split Out 1 / 2' : 'Legacy'}</dd>
              <dt>Audio</dt>
              <dd>44.1 kHz · PCM16</dd>
              <dt>Samples</dt>
              <dd>{fmtMem(boardInfo.usedPcmBytes)} / {fmtMem(boardInfo.maxTotalPcmBytes)}</dd>
              <div className={s.limitTrack} aria-hidden="true">
                <div className={s.limitFill} style={{ width: `${pct(boardInfo.usedPcmBytes, boardInfo.maxTotalPcmBytes)}%` }} />
              </div>
              {psramBytes !== null && (
                <>
                  <dt>PSRAM</dt>
                  <dd>{fmtMem(psramBytes)} / 8 MB</dd>
                  <div className={s.limitTrack} aria-hidden="true">
                    <div className={s.limitFill} style={{ width: `${pct(psramBytes, BOARD_PSRAM_TOTAL_BYTES)}%` }} />
                  </div>
                </>
              )}
            </dl>
            <button type="button" className={s.btn} disabled={!connected || busy} onClick={() => void handlePing()}>
              Ping / Blink LED
            </button>
          </div>
          <div className={s.logBox} role="log" aria-label="USB serial log" tabIndex={0}>
            {logs.length === 0
              ? 'Serial log idle.'
              : logs.map((entry, idx) => (
                <div
                  key={`${entry.ts}-${idx}`}
                  className={entry.dir === 'tx' ? s.logTx : entry.dir === 'error' ? s.logErr : undefined}
                >
                  {entry.dir === 'tx' ? '→ ' : entry.dir === 'rx' ? '← ' : '· '}
                  {entry.text}
                </div>
              ))}
          </div>
        </div>
      )}

      {connected && note.text && !note.at && (
        <p className={`${s.barNote} ${note.error ? s.error : s.note}`} role={note.error ? 'alert' : 'status'}>
          {note.text}
        </p>
      )}

      <div className={s.stage}>
        <div className={s.content} inert={!connected}>
          <section className={s.section} aria-label="Split keyboard and sample setup">
            <h2 className={s.srOnly}>Samples</h2>
            <SplitKeyboard
              selectedKey={selectedKey}
              onSelectKey={handleSelectKey}
              slotStates={slotBadges}
              disabled={busy}
              connected={connected}
            />

            <div className={s.task}>
              <div className={s.taskHead}>
                <span className={`${s.keyPill} ${currentKeyDef.group === 'A' ? s.keyPillA : s.keyPillB}`}>
                  {currentKeyDef.note}
                </span>
                <div className={s.taskTitle}>
                  <strong>{keyTitle}</strong>
                  <span title={currentKeyDef.flashPath}>
                    Slot {String(currentKeyDef.id).padStart(2, '0')} · {keyRoute}{onBoardText}
                  </span>
                </div>
                <div className={s.actions}>
                  {!currentKeyDef.builtIn && connected && boardInfo?.supportsV2 && currentBoardSamples > 0 && (
                    <button
                      type="button"
                      className={`${s.btn} ${s.btnDanger}`}
                      disabled={busy}
                      onClick={() => void handleDeleteSelected()}
                    >
                      {deleting ? 'Deleting…' : 'Delete'}
                    </button>
                  )}
                  {currentDraft && !currentKeyDef.builtIn && (
                    <button
                      type="button"
                      className={s.btn}
                      disabled={busy}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Replace WAV…
                    </button>
                  )}
                  <button
                    type="button"
                    className={s.btn}
                    disabled={!connected || busy}
                    onClick={() => void handleTriggerSelected()}
                  >
                    Trigger {currentKeyDef.note}
                  </button>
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

              {currentKeyDef.builtIn && (
                <p className={s.builtIn}>
                  This kick is part of the firmware and can&apos;t be replaced. Pick any other key to load your own sample.
                </p>
              )}

              {!currentKeyDef.builtIn && !currentDraft && (
                <div
                  className={`${s.dropzone} ${dragOver ? s.dropzoneActive : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                >
                  <p>
                    <strong>
                      Drop a WAV here to {currentBoardSamples > 0 ? 'replace' : 'load'} {currentKeyDef.note}
                    </strong>
                    Up to {maxSlotSec.toFixed(1)} s. Any sample rate or bit depth, converted to mono in your browser.
                  </p>
                  <button
                    type="button"
                    className={`${s.btn} ${s.btnPrimary}`}
                    disabled={busy}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Choose WAV…
                  </button>
                </div>
              )}

              {!currentKeyDef.builtIn && currentDraft && rendered && (
                <WaveformEditor
                  source={currentDraft.source}
                  edit={currentDraft.edit}
                  rendered={rendered}
                  group={currentKeyDef.group}
                  maxUploadWavBytes={maxUploadWavBytes}
                  isPlaying={isPlaying}
                  playheadFraction={playheadFraction}
                  disabled={busy}
                  progress={progress}
                  uploadButton={(
                    <button
                      type="button"
                      className={`${s.btn} ${s.btnPrimary}`}
                      disabled={!connected || busy || !rendered.withinBoardLimit}
                      onClick={() => void handleUpload()}
                      data-testid="upload-btn"
                    >
                      {uploading ? 'Uploading…' : `Upload to ${currentKeyDef.note}`}
                    </button>
                  )}
                  onChangeEdit={handleEditChange}
                  onPreviewToggle={handlePreviewToggle}
                />
              )}

              {fileError && <p className={s.error} role="alert">{fileError}</p>}
              {uploadBanner && (
                <p className={uploadBanner.error ? s.error : s.note} role={uploadBanner.error ? 'alert' : 'status'}>
                  {uploadBanner.text}
                </p>
              )}
              {note.at === 'key' && <p className={s.error} role="alert">{note.text}</p>}
            </div>
          </section>

          <MccFxPanel
            fxState={fxState}
            fxParams={fxParams}
            supportedFx={boardInfo?.supportedFx ?? FX_OPTIONS}
            busySlot={busyFxSlot}
            connected={connected && !busy}
            supportsLiveParams={!!boardInfo?.supportsV2}
            note={note.at === 'fx' ? note : null}
            onChangeFx={(slot, fx) => void handleFxChange(slot, fx)}
            onChangeFxParam={handleFxParamChange}
            onResetFx={() => void handleResetFx()}
          />
        </div>

        {!connected && (
          <div className={s.gate}>
            <div className={s.gateBox}>
              <h2 className={s.sectionTitle}>Connect your 16bit</h2>
              {!hasSerial && (
                <p className={s.error}>
                  This browser has no Web Serial. Use Chrome or Edge to connect over USB, or try the demo here.
                </p>
              )}
              <p className={note.error ? s.error : s.note}>{note.text}</p>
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
    </div>
  );
}
