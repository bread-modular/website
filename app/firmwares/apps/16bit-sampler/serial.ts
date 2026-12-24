// Web Serial protocol client & in-memory Demo serial port for the Eurorack 16bit Sampler.
// Aligned 1:1 with finalized firmware contract v3 (v1.7.0, 115200 8N1, ::val:: framing,
// get-sampler-info with supported_fx, get-samples, delete-sample, set-fx-param, reset-fx,
// write-sample-base64), preserving backward compatibility with v1.6.0 and legacy boards.

import {
  BOARD_BITS_PER_SAMPLE,
  BOARD_CHANNELS,
  BOARD_SAMPLE_RATE,
  FREQSHIFT_MIN_FIRMWARE_VERSION,
  FX_OPTIONS,
  FX_SLOTS,
  LATEST_FIRMWARE_VERSION,
  LEGACY_FX_OPTIONS,
  MAX_SLOT_PCM_BYTES,
  MAX_TOTAL_PCM_BYTES,
  MAX_UPLOAD_BASE64_CHARS,
  MAX_UPLOAD_WAV_BYTES,
  SERIAL_BAUD_RATE,
  defaultParamsForFx,
  isValidFxId,
  type FxId,
  type FxSlotKey,
} from './constants';
import {
  buildUploadPayload,
  computeCrc32,
  type RenderedBoardSample,
} from './wav';

export interface SamplerSerialPort {
  open(options: {
    baudRate: number;
    dataBits?: number;
    stopBits?: number;
    parity?: string;
    flowControl?: string;
  }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  setSignals?(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
}

export interface BoardInfo {
  device: string;
  app: string;
  version: string;
  routing: 'split' | 'legacy';
  supportsV2: boolean;
  supportedFx: FxId[];
  fx: Record<FxSlotKey, FxId>;
  slotSamples: number[]; // length 12, PCM16 sample count per slot 0..11
  usedPcmBytes: number;
  maxUploadWavBytes: number;
  maxSlotPcmBytes: number;
  maxTotalPcmBytes: number;
  psramUsageBytes: number | null;
}

export interface UploadResult {
  slot: number;
  samples: number | null;
  bytes: number | null;
  usedBytes: number | null;
  maxTotalBytes: number | null;
}

export interface UploadProgress {
  phase: 'preparing' | 'waiting-ready' | 'sending' | 'verifying' | 'done';
  sentChars: number;
  totalChars: number;
  percent: number;
}

export interface SerialLogEntry {
  dir: 'tx' | 'rx' | 'info' | 'error';
  text: string;
  ts: number;
}

export interface SamplerClientOptions {
  chunkSize?: number;
  chunkDelayMs?: number;
  queryTimeoutMs?: number;
  readyTimeoutMs?: number;
  saveTimeoutMs?: number;
  onLog?: (entry: SerialLogEntry) => void;
  onDisconnect?: (reason?: string) => void;
}

export function isWebSerialSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serial' in navigator &&
    typeof (navigator as Navigator & { serial?: { requestPort?: unknown } }).serial?.requestPort === 'function'
  );
}

export async function requestSamplerPort(): Promise<SamplerSerialPort> {
  if (!isWebSerialSupported()) {
    throw new Error('This browser does not support Web Serial. Use Chrome, Edge, or another Chromium-based browser.');
  }
  const nav = navigator as Navigator & {
    serial: { requestPort: (opts?: Record<string, unknown>) => Promise<SamplerSerialPort> };
  };
  return nav.serial.requestPort();
}

function parseErrUploadLine(line: string): string {
  const codeMatch = line.match(/code=([a-z0-9_]+)/i);
  const msgMatch = line.match(/msg=(.+)$/i);
  if (msgMatch) {
    return codeMatch ? `${msgMatch[1].trim()} (${codeMatch[1]})` : msgMatch[1].trim();
  }
  return line;
}

function parseOkUploadLine(line: string, fallbackSlot: number): UploadResult {
  const num = (key: string): number | null => {
    const m = line.match(new RegExp(`\\b${key}=(\\d+)`, 'i'));
    return m ? Number.parseInt(m[1], 10) : null;
  };
  return {
    slot: num('slot') ?? fallbackSlot,
    samples: num('samples'),
    bytes: num('bytes'),
    usedBytes: num('used_bytes'),
    maxTotalBytes: num('max_total_bytes'),
  };
}

export class SamplerSerialClient {
  private port: SamplerSerialPort | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private lineBuffer = '';
  private open = false;
  private epoch = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private lineListeners = new Set<(line: string) => void>();
  private encoder = new TextEncoder();
  private decoder = new TextDecoder();

  private readonly chunkSize: number;
  private readonly chunkDelayMs: number;
  private readonly queryTimeoutMs: number;
  private readonly readyTimeoutMs: number;
  private readonly saveTimeoutMs: number;
  private readonly onLog?: (entry: SerialLogEntry) => void;
  private readonly onDisconnect?: (reason?: string) => void;

  constructor(options: SamplerClientOptions = {}) {
    this.chunkSize = options.chunkSize ?? 1024;
    this.chunkDelayMs = options.chunkDelayMs ?? 5;
    this.queryTimeoutMs = options.queryTimeoutMs ?? 3000;
    this.readyTimeoutMs = options.readyTimeoutMs ?? 4000;
    this.saveTimeoutMs = options.saveTimeoutMs ?? 15000;
    this.onLog = options.onLog;
    this.onDisconnect = options.onDisconnect;
  }

  isConnected(): boolean {
    return this.open && this.port !== null;
  }

  private log(dir: SerialLogEntry['dir'], text: string): void {
    this.onLog?.({ dir, text, ts: Date.now() });
  }

  async connect(port: SamplerSerialPort): Promise<void> {
    if (this.open) {
      await this.disconnect();
    }
    await port.open({
      baudRate: SERIAL_BAUD_RATE,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
      flowControl: 'none',
    });
    try {
      await port.setSignals?.({ dataTerminalReady: true });
    } catch {
      // Optional on some platforms / mock ports
    }
    if (!port.readable || !port.writable) {
      await port.close().catch(() => {});
      throw new Error('Serial port did not expose readable/writable streams.');
    }

    this.port = port;
    this.open = true;
    this.epoch++;
    this.lineBuffer = '';
    this.writer = port.writable.getWriter();
    this.reader = port.readable.getReader();
    this.log('info', 'Serial port opened (115200 8N1)');
    void this.readLoop(this.epoch);
  }

  async disconnect(reason?: string): Promise<void> {
    if (!this.port && !this.open) return;
    const wasOpen = this.open;
    const port = this.port;
    const reader = this.reader;
    const writer = this.writer;

    this.open = false;
    this.port = null;
    this.reader = null;
    this.writer = null;
    this.epoch++;
    this.lineBuffer = '';

    this.lineListeners.clear();

    try { await reader?.cancel(); } catch { /* ignore */ }
    try { reader?.releaseLock(); } catch { /* ignore */ }
    try { writer?.releaseLock(); } catch { /* ignore */ }
    try { await port?.close(); } catch { /* ignore */ }

    if (wasOpen) {
      this.log('info', reason ? `Disconnected: ${reason}` : 'Disconnected');
      this.onDisconnect?.(reason);
    }
  }

  private async readLoop(epoch: number): Promise<void> {
    const reader = this.reader;
    if (!reader) return;
    try {
      while (this.open && epoch === this.epoch) {
        const { value, done } = await reader.read();
        if (done || epoch !== this.epoch) break;
        if (value) {
          this.feedChunk(this.decoder.decode(value, { stream: true }));
        }
      }
    } catch (err) {
      if (this.open && epoch === this.epoch) {
        const msg = err instanceof Error ? err.message : String(err);
        this.log('error', `Read error: ${msg}`);
        await this.disconnect('USB connection lost');
      }
      return;
    }
    if (this.open && epoch === this.epoch) {
      await this.disconnect('Device disconnected');
    }
  }

  private feedChunk(text: string): void {
    this.lineBuffer += text;
    let idx: number;
    while ((idx = this.lineBuffer.indexOf('\n')) !== -1) {
      const line = this.lineBuffer.slice(0, idx).replace(/\r$/, '');
      this.lineBuffer = this.lineBuffer.slice(idx + 1);
      if (!line.trim()) continue;
      this.log('rx', line);
      for (const listener of Array.from(this.lineListeners)) {
        listener(line);
      }
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => {});
    return run;
  }

  private async writeRaw(text: string): Promise<void> {
    if (!this.open || !this.writer) {
      throw new Error('Not connected to module.');
    }
    await this.writer.write(this.encoder.encode(text));
  }

  private waitForLine(
    predicate: (line: string) => 'match' | 'error' | null,
    timeoutMs: number,
    timeoutLabel: string,
  ): { promise: Promise<string>; cancel: () => void } {
    const epoch = this.epoch;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let listener: ((line: string) => void) | null = null;
    let rejectRef: (err: Error) => void = () => {};

    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (listener) {
        this.lineListeners.delete(listener);
        listener = null;
      }
    };

    const promise = new Promise<string>((resolve, reject) => {
      rejectRef = reject;
      listener = (line: string) => {
        if (settled) return;
        if (!this.open || epoch !== this.epoch) {
          settled = true;
          cleanup();
          reject(new Error('Disconnected while waiting for module reply.'));
          return;
        }
        const verdict = predicate(line);
        if (verdict === 'match') {
          settled = true;
          cleanup();
          resolve(line);
        } else if (verdict === 'error') {
          settled = true;
          cleanup();
          reject(new Error(line));
        }
      };
      this.lineListeners.add(listener);
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(`Timed out waiting for ${timeoutLabel}.`));
      }, timeoutMs);
    });

    const cancel = () => {
      if (settled) return;
      settled = true;
      cleanup();
      rejectRef(new Error('Operation cancelled.'));
    };

    return { promise, cancel };
  }

  async sendCommand(command: string): Promise<void> {
    return this.enqueue(async () => {
      this.log('tx', command);
      await this.writeRaw(`${command}\n`);
    });
  }

  async queryValue(command: string, timeoutMs = this.queryTimeoutMs): Promise<string> {
    return this.enqueue(async () => {
      let extracted: string | null = null;
      const waiter = this.waitForLine(
        (line) => {
          const match = line.match(/::val::(.*?)::val::/);
          if (match) {
            extracted = match[1];
            return 'match';
          }
          return null;
        },
        timeoutMs,
        `reply to "${command}"`,
      );
      try {
        this.log('tx', command);
        await this.writeRaw(`${command}\n`);
        await waiter.promise;
        return extracted ?? '';
      } catch (err) {
        waiter.cancel();
        throw err;
      }
    });
  }

  async querySamples(): Promise<number[] | null> {
    try {
      const raw = await this.queryValue('get-samples', 1500);
      const parts = raw.split(',').map((p) => Number.parseInt(p.trim(), 10));
      if (parts.length === 12 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
        return parts;
      }
      return null;
    } catch {
      return null;
    }
  }

  async queryBoardInfo(): Promise<BoardInfo> {
    let device = '16bit';
    try {
      const who = await this.queryValue('whoami', 1200);
      if (who) device = who;
    } catch {
      // Optional on older firmware
    }

    const app = await this.queryValue('get-app');
    if (app !== 'sampler') {
      throw new Error(
        app
          ? `Connected module is running "${app}" firmware, not the 16bit Sampler firmware.`
          : 'Module did not identify as 16bit Sampler firmware.',
      );
    }

    // Try v2 single-line JSON info first; fall back gracefully on legacy firmware
    let version = 'unknown';
    let routing: 'split' | 'legacy' = 'legacy';
    let supportsV2 = false;
    let maxUploadWavBytes = MAX_UPLOAD_WAV_BYTES;
    let maxSlotPcmBytes = MAX_SLOT_PCM_BYTES;
    let maxTotalPcmBytes = MAX_TOTAL_PCM_BYTES;
    let usedPcmBytes = 0;
    let supportedFx: FxId[] = [...LEGACY_FX_OPTIONS];
    let fx: Record<FxSlotKey, FxId> = { fx1: 'noop', fx2: 'metalverb', fx3: 'noop' };

    try {
      const rawInfo = await this.queryValue('get-sampler-info', 1500);
      const parsed = JSON.parse(rawInfo) as Partial<{
        version: string;
        routing: string;
        max_upload_wav_bytes: number;
        max_slot_pcm_bytes: number;
        max_total_pcm_bytes: number;
        used_pcm_bytes: number;
        supported_fx: unknown;
        fx1: string;
        fx2: string;
        fx3: string;
      }>;
      supportsV2 = true;
      if (typeof parsed.version === 'string' && parsed.version) version = parsed.version;
      if (parsed.routing === 'split') routing = 'split';
      if (typeof parsed.max_upload_wav_bytes === 'number' && parsed.max_upload_wav_bytes > 0) {
        maxUploadWavBytes = parsed.max_upload_wav_bytes;
      }
      if (typeof parsed.max_slot_pcm_bytes === 'number' && parsed.max_slot_pcm_bytes > 0) {
        maxSlotPcmBytes = parsed.max_slot_pcm_bytes;
      }
      if (typeof parsed.max_total_pcm_bytes === 'number' && parsed.max_total_pcm_bytes > 0) {
        maxTotalPcmBytes = parsed.max_total_pcm_bytes;
      }
      if (typeof parsed.used_pcm_bytes === 'number' && parsed.used_pcm_bytes >= 0) {
        usedPcmBytes = parsed.used_pcm_bytes;
      }
      if (Array.isArray(parsed.supported_fx)) {
        const valid = parsed.supported_fx.filter(
          (item): item is FxId => typeof item === 'string' && isValidFxId(item),
        );
        if (valid.length > 0) {
          supportedFx = Array.from(new Set(valid));
        }
      }
      fx = {
        fx1: typeof parsed.fx1 === 'string' && isValidFxId(parsed.fx1) ? parsed.fx1 : 'noop',
        fx2: typeof parsed.fx2 === 'string' && isValidFxId(parsed.fx2) ? parsed.fx2 : 'metalverb',
        fx3: typeof parsed.fx3 === 'string' && isValidFxId(parsed.fx3) ? parsed.fx3 : 'noop',
      };
    } catch {
      // Fall back to legacy commands
      try {
        const v = await this.queryValue('version', 1500);
        if (v) version = v;
      } catch {
        // Optional
      }
      const rawFx1 = await this.queryValue('get-fx1');
      const rawFx2 = await this.queryValue('get-fx2');
      const rawFx3 = await this.queryValue('get-fx3');
      fx = {
        fx1: isValidFxId(rawFx1) ? rawFx1 : 'noop',
        fx2: isValidFxId(rawFx2) ? rawFx2 : 'metalverb',
        fx3: isValidFxId(rawFx3) ? rawFx3 : 'noop',
      };
    }

    const slotSamples = (await this.querySamples()) ?? new Array(12).fill(0);
    if (!supportsV2) {
      usedPcmBytes = slotSamples.slice(1).reduce((sum, n) => sum + n * 2, 0);
    }
    const psramUsageBytes = await this.queryPsramUsage();

    return {
      device,
      app,
      version,
      routing,
      supportsV2,
      supportedFx,
      fx,
      slotSamples,
      usedPcmBytes,
      maxUploadWavBytes,
      maxSlotPcmBytes,
      maxTotalPcmBytes,
      psramUsageBytes,
    };
  }

  async queryPsramUsage(): Promise<number | null> {
    try {
      const raw = await this.queryValue('psram-usage', 1200);
      const parsed = Number.parseInt(raw, 10);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    } catch {
      return null;
    }
  }

  async ping(): Promise<boolean> {
    return this.enqueue(async () => {
      const waiter = this.waitForLine(
        (line) => (line.trim().toLowerCase() === 'pong' ? 'match' : null),
        1500,
        'pong',
      );
      try {
        this.log('tx', 'ping');
        await this.writeRaw('ping\n');
        await waiter.promise;
        return true;
      } catch (err) {
        waiter.cancel();
        throw err;
      }
    });
  }

  async playSample(keyId: number): Promise<void> {
    if (!Number.isInteger(keyId) || keyId < 0 || keyId > 11) {
      throw new Error(`Invalid key index: ${keyId}`);
    }
    await this.sendCommand(`play-sample ${keyId}`);
  }

  async deleteSample(keyId: number): Promise<void> {
    if (!Number.isInteger(keyId) || keyId < 0 || keyId > 11) {
      throw new Error(`Invalid sample key slot: ${keyId}`);
    }
    if (keyId === 0) {
      throw new Error('Key C (slot 0) plays the built-in flash kick and cannot be deleted.');
    }
    const res = await this.queryValue(`delete-sample ${keyId}`);
    if (res !== 'ok') {
      throw new Error(res.startsWith('err:') ? `Board rejected delete (${res.slice(4)}).` : `Delete failed: ${res}`);
    }
  }

  async setFx(slot: FxSlotKey, fx: FxId): Promise<Record<FxSlotKey, FxId>> {
    if (!isValidFxId(fx)) {
      throw new Error(`Unsupported FX "${fx}".`);
    }
    // Firmware replies plain-text "OK set-fx<n> <fx>" or "ERR set-fx ..." (no ::val:: for /ui/16bit compat).
    await this.sendCommand(`set-${slot} ${fx}`);
    const fx1 = await this.queryValue('get-fx1');
    const fx2 = await this.queryValue('get-fx2');
    const fx3 = await this.queryValue('get-fx3');
    const result: Record<FxSlotKey, FxId> = {
      fx1: isValidFxId(fx1) ? fx1 : 'noop',
      fx2: isValidFxId(fx2) ? fx2 : 'metalverb',
      fx3: isValidFxId(fx3) ? fx3 : 'noop',
    };
    if (result[slot] !== fx) {
      throw new Error(
        `Board rejected "${fx}" on ${slot.toUpperCase()} (kept "${result[slot]}"). Update firmware to v${FREQSHIFT_MIN_FIRMWARE_VERSION} for Frequency Shifter support.`,
      );
    }
    return result;
  }

  async setFxParam(slotIndex: 1 | 2 | 3, paramIndex: 0 | 1 | 2 | 3, value: number): Promise<void> {
    const ccVal = Math.max(0, Math.min(127, Math.round(value)));
    const res = await this.queryValue(`set-fx-param ${slotIndex} ${paramIndex} ${ccVal}`, 1500);
    if (res !== 'ok') {
      throw new Error(res.startsWith('err:') ? `FX param rejected (${res.slice(4)}).` : `FX param failed: ${res}`);
    }
  }

  async resetFx(): Promise<Record<FxSlotKey, FxId>> {
    const res = await this.queryValue('reset-fx', 3000);
    if (res !== 'ok') {
      throw new Error(`Reset FX failed: ${res}`);
    }
    const fx1 = await this.queryValue('get-fx1');
    const fx2 = await this.queryValue('get-fx2');
    const fx3 = await this.queryValue('get-fx3');
    return {
      fx1: isValidFxId(fx1) ? fx1 : 'noop',
      fx2: isValidFxId(fx2) ? fx2 : 'metalverb',
      fx3: isValidFxId(fx3) ? fx3 : 'noop',
    };
  }

  async uploadSample(
    keyId: number,
    rendered: RenderedBoardSample,
    onProgress?: (progress: UploadProgress) => void,
  ): Promise<UploadResult> {
    if (!Number.isInteger(keyId) || keyId < 0 || keyId > 11) {
      throw new Error(`Invalid sample key slot: ${keyId}`);
    }
    if (keyId === 0) {
      throw new Error('Key C (slot 0) plays the built-in flash kick and cannot be overwritten.');
    }

    onProgress?.({ phase: 'preparing', sentChars: 0, totalChars: rendered.base64Length, percent: 0 });
    const payload = buildUploadPayload(rendered);

    return this.enqueue(async () => {
      if (!this.open || !this.writer) {
        throw new Error('Not connected to module.');
      }

      const cmd = `write-sample-base64 ${keyId} ${payload.originalSize} ${payload.base64Length}`;
      onProgress?.({ phase: 'waiting-ready', sentChars: 0, totalChars: payload.base64Length, percent: 0 });

      const readyWaiter = this.waitForLine(
        (line) => {
          if (/Ready to receive/i.test(line)) return 'match';
          if (/^ERR upload\b/i.test(line)) return 'error';
          if (/(too large|invalid|failed|error|out of memory|not enough)/i.test(line)) return 'error';
          return null;
        },
        this.readyTimeoutMs,
        'board ready acknowledgement',
      );

      try {
        this.log('tx', cmd);
        await this.writeRaw(`${cmd}\n`);
        await readyWaiter.promise;
      } catch (err) {
        readyWaiter.cancel();
        throw new Error(parseErrUploadLine(err instanceof Error ? err.message : String(err)));
      }

      const slotTag = String(keyId).padStart(2, '0');
      let seenSaved = false;
      const saveWaiter = this.waitForLine(
        (line) => {
          if (/^OK upload\b/i.test(line)) return 'match';
          if (new RegExp(`Sample\\s+${slotTag}\\s+saved`, 'i').test(line)) {
            seenSaved = true;
            return 'match';
          }
          if (/^ERR upload\b/i.test(line)) return 'error';
          if (/(Failed to save|CRC|mismatch|decode error|invalid|error)/i.test(line)) return 'error';
          return null;
        },
        this.saveTimeoutMs,
        `save confirmation for sample ${slotTag}`,
      );

      try {
        let sent = 0;
        const total = payload.base64Length;
        while (sent < total) {
          if (!this.open) throw new Error('Disconnected during sample upload.');
          const end = Math.min(sent + this.chunkSize, total);
          await this.writeRaw(payload.base64Data.slice(sent, end));
          sent = end;
          const percent = Math.min(99, Math.round((sent / total) * 99));
          onProgress?.({ phase: 'sending', sentChars: sent, totalChars: total, percent });
          if (this.chunkDelayMs > 0 && sent < total) {
            await new Promise((r) => setTimeout(r, this.chunkDelayMs));
          }
        }

        onProgress?.({ phase: 'verifying', sentChars: total, totalChars: total, percent: 99 });
        await this.writeRaw('\n');
        const confirmLine = await saveWaiter.promise;
        onProgress?.({ phase: 'done', sentChars: total, totalChars: total, percent: 100 });
        this.log(
          'info',
          `Sample ${slotTag} uploaded (${payload.originalSize} B WAV, CRC 0x${payload.crc32.toString(16).padStart(8, '0')})`,
        );
        if (/^OK upload\b/i.test(confirmLine)) {
          return parseOkUploadLine(confirmLine, keyId);
        }
        return {
          slot: keyId,
          samples: seenSaved ? rendered.trimmedSamples : null,
          bytes: rendered.pcmByteLength,
          usedBytes: null,
          maxTotalBytes: null,
        };
      } catch (err) {
        saveWaiter.cancel();
        throw new Error(parseErrUploadLine(err instanceof Error ? err.message : String(err)));
      }
    });
  }
}

// ---------------------------------------------------------------------------
// In-memory Demo SerialPort speaking the exact 16bit Sampler v2 wire protocol.
// Validates CRC32, Base64 length, canonical WAV header, per-slot & 6 MiB total
// memory budgets, delete-sample, set-fx-param, reset-fx, and get-sampler-info!
// ---------------------------------------------------------------------------

function decodeBase64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export class DemoSamplerPort implements SamplerSerialPort {
  readable: ReadableStream<Uint8Array> | null = null;
  writable: WritableStream<Uint8Array> | null = null;

  private readController: ReadableStreamDefaultController<Uint8Array> | null = null;
  private encoder = new TextEncoder();
  private decoder = new TextDecoder();
  private rxBuffer = '';
  private closed = false;

  readonly version: string;
  readonly app: string;
  readonly maxUploadWavBytes: number;
  readonly maxSlotPcmBytes: number;
  readonly maxTotalPcmBytes: number;
  readonly supportedFx: FxId[];
  readonly omitSupportedFx: boolean;
  readonly fx: Record<FxSlotKey, FxId>;
  readonly fxParams: Record<FxSlotKey, [number, number, number, number]>;
  readonly uploadedSamples = new Map<number, Uint8Array>();
  readonly playedSamples: number[] = [];
  readonly receivedCommands: string[] = [];

  private pendingUpload: { id: number; originalSize: number; base64Length: number } | null = null;

  constructor(options: {
    version?: string;
    app?: string;
    fx?: Partial<Record<FxSlotKey, FxId>>;
    supportedFx?: readonly FxId[];
    omitSupportedFx?: boolean;
    maxUploadWavBytes?: number;
    maxSlotPcmBytes?: number;
    maxTotalPcmBytes?: number;
  } = {}) {
    this.version = options.version ?? LATEST_FIRMWARE_VERSION;
    this.app = options.app ?? 'sampler';
    this.maxUploadWavBytes = options.maxUploadWavBytes ?? MAX_UPLOAD_WAV_BYTES;
    this.maxSlotPcmBytes = options.maxSlotPcmBytes ?? MAX_SLOT_PCM_BYTES;
    this.maxTotalPcmBytes = options.maxTotalPcmBytes ?? MAX_TOTAL_PCM_BYTES;
    this.supportedFx = options.supportedFx ? [...options.supportedFx] : [...FX_OPTIONS];
    this.omitSupportedFx = options.omitSupportedFx ?? false;
    this.fx = {
      fx1: options.fx?.fx1 ?? FX_SLOTS[0].defaultFx,
      fx2: options.fx?.fx2 ?? FX_SLOTS[1].defaultFx,
      fx3: options.fx?.fx3 ?? FX_SLOTS[2].defaultFx,
    };
    this.fxParams = {
      fx1: defaultParamsForFx(this.fx.fx1),
      fx2: defaultParamsForFx(this.fx.fx2),
      fx3: defaultParamsForFx(this.fx.fx3),
    };
  }

  async open(): Promise<void> {
    this.closed = false;
    this.rxBuffer = '';
    this.pendingUpload = null;

    this.readable = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.readController = controller;
      },
      cancel: () => {
        this.closed = true;
      },
    });

    this.writable = new WritableStream<Uint8Array>({
      write: (chunk) => {
        if (this.closed) return;
        this.onBytes(chunk);
      },
    });
  }

  async close(): Promise<void> {
    this.closed = true;
    try {
      this.readController?.close();
    } catch {
      // Already closed
    }
    this.readController = null;
  }

  private emit(line: string): void {
    if (this.closed || !this.readController) return;
    this.readController.enqueue(this.encoder.encode(`${line}\n`));
  }

  private usedPcmBytes(): number {
    let total = 0;
    for (const pcm of this.uploadedSamples.values()) {
      total += pcm.byteLength;
    }
    return total;
  }

  private computePsramBytes(): number {
    let bytes = this.usedPcmBytes();
    for (const key of ['fx1', 'fx2', 'fx3'] as FxSlotKey[]) {
      if (this.fx[key] === 'delay' || this.fx[key] === 'metalverb') {
        bytes += 176 * 1024;
      }
    }
    return bytes;
  }

  private slotSampleCounts(): number[] {
    const counts = new Array<number>(12).fill(0);
    // Built-in flash kick on slot 0 (~0.45 s at 44.1 kHz)
    counts[0] = 19845;
    for (const [id, pcm] of this.uploadedSamples.entries()) {
      if (id >= 1 && id <= 11) counts[id] = Math.floor(pcm.byteLength / 2);
    }
    return counts;
  }

  private onBytes(chunk: Uint8Array): void {
    this.rxBuffer += this.decoder.decode(chunk, { stream: true });
    let idx: number;
    while ((idx = this.rxBuffer.indexOf('\n')) !== -1) {
      const line = this.rxBuffer.slice(0, idx).replace(/\r$/, '');
      this.rxBuffer = this.rxBuffer.slice(idx + 1);
      this.handleLine(line);
    }
  }

  private handleLine(line: string): void {
    if (this.pendingUpload) {
      const upload = this.pendingUpload;
      this.pendingUpload = null;
      const slotTag = String(upload.id).padStart(2, '0');
      if (line.length !== upload.base64Length) {
        this.emit(`ERR upload slot=${upload.id} code=truncated_transfer msg=Length mismatch (${line.length} vs ${upload.base64Length})`);
        return;
      }
      let decoded: Uint8Array;
      try {
        decoded = decodeBase64ToBytes(line);
      } catch {
        this.emit(`ERR upload slot=${upload.id} code=invalid_wav msg=Base64 decode error`);
        return;
      }
      if (decoded.byteLength < 4 + 44) {
        this.emit(`ERR upload slot=${upload.id} code=invalid_wav msg=Payload too small`);
        return;
      }
      const view = new DataView(decoded.buffer, decoded.byteOffset, decoded.byteLength);
      const expectedCrc = view.getUint32(0, true);
      const wav = decoded.subarray(4);
      if (wav.byteLength !== upload.originalSize) {
        this.emit(`ERR upload slot=${upload.id} code=truncated_transfer msg=WAV size mismatch`);
        return;
      }
      const actualCrc = computeCrc32(wav);
      if (actualCrc !== expectedCrc) {
        this.emit(`ERR upload slot=${upload.id} code=checksum_mismatch msg=CRC32 checksum mismatch`);
        return;
      }

      // Parse RIFF/WAVE header and extract exact data chunk PCM16 payload
      const wv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
      const isRiff = wav[0] === 0x52 && wav[1] === 0x49 && wav[2] === 0x46 && wav[3] === 0x46;
      const isWave = wav[8] === 0x57 && wav[9] === 0x41 && wav[10] === 0x56 && wav[11] === 0x45;
      if (!isRiff || !isWave) {
        this.emit(`ERR upload slot=${upload.id} code=invalid_wav msg=Not a RIFF/WAVE file`);
        return;
      }
      const isFmt = wav[12] === 0x66 && wav[13] === 0x6d && wav[14] === 0x74 && wav[15] === 0x20;
      const isData = wav[36] === 0x64 && wav[37] === 0x61 && wav[38] === 0x74 && wav[39] === 0x61;
      if (!isFmt || !isData) {
        this.emit(`ERR upload slot=${upload.id} code=invalid_wav msg=Expected canonical 44-byte WAV header`);
        return;
      }
      const fmtCode = wv.getUint16(20, true);
      const channels = wv.getUint16(22, true);
      const rate = wv.getUint32(24, true);
      const bits = wv.getUint16(34, true);
      const dataLen = wv.getUint32(40, true);

      if (fmtCode !== 1) {
        this.emit(`ERR upload slot=${upload.id} code=unsupported_format msg=Only PCM format 1 supported`);
        return;
      }
      if (channels !== BOARD_CHANNELS) {
        this.emit(`ERR upload slot=${upload.id} code=unsupported_channels msg=Mono required`);
        return;
      }
      if (rate !== BOARD_SAMPLE_RATE) {
        this.emit(`ERR upload slot=${upload.id} code=unsupported_sample_rate msg=44100 Hz required`);
        return;
      }
      if (bits !== BOARD_BITS_PER_SAMPLE) {
        this.emit(`ERR upload slot=${upload.id} code=unsupported_bit_depth msg=16-bit PCM required`);
        return;
      }
      if (dataLen === 0 || 44 + dataLen > wav.byteLength) {
        this.emit(`ERR upload slot=${upload.id} code=empty_sample msg=Empty or truncated PCM data`);
        return;
      }
      if (dataLen > this.maxSlotPcmBytes) {
        this.emit(`ERR upload slot=${upload.id} code=slot_too_large msg=Exceeds per-slot PCM limit`);
        return;
      }

      const prevSlotBytes = this.uploadedSamples.get(upload.id)?.byteLength ?? 0;
      const projected = this.usedPcmBytes() - prevSlotBytes + dataLen;
      if (projected > this.maxTotalPcmBytes) {
        this.emit(`ERR upload slot=${upload.id} code=total_memory_exceeded msg=Total sample memory limit (6 MiB) exceeded`);
        return;
      }

      const pcm = new Uint8Array(wav.subarray(44, 44 + dataLen));
      this.uploadedSamples.set(upload.id, pcm);
      const samples = Math.floor(pcm.byteLength / 2);
      const used = this.usedPcmBytes();
      this.emit(`Sample ${slotTag} saved`);
      this.emit(
        `OK upload slot=${upload.id} samples=${samples} bytes=${pcm.byteLength} used_bytes=${used} max_total_bytes=${this.maxTotalPcmBytes}`,
      );
      return;
    }

    const cmd = line.trim();
    if (!cmd) return;
    this.receivedCommands.push(cmd);

    if (cmd === 'whoami') {
      this.emit('::val::16bit::val::');
    } else if (cmd === 'get-app') {
      this.emit(`::val::${this.app}::val::`);
    } else if (cmd === 'version') {
      this.emit(`::val::${this.version}::val::`);
    } else if (cmd === 'ping') {
      this.emit('pong');
    } else if (cmd === 'psram-usage') {
      this.emit(`::val::${this.computePsramBytes()}::val::`);
    } else if (cmd === 'audio-load') {
      this.emit('avg 14.2% peak 21.8% underruns 0');
    } else if (cmd === 'get-sampler-info') {
      const payload: Record<string, unknown> = {
        app: this.app,
        version: this.version,
        routing: 'split',
        sample_rate: BOARD_SAMPLE_RATE,
        bits: BOARD_BITS_PER_SAMPLE,
        channels: BOARD_CHANNELS,
        slots: 12,
        group_a: [0, 1, 2, 3, 4, 5],
        group_b: [6, 7, 8, 9, 10, 11],
        locked_slots: [0],
        max_upload_wav_bytes: this.maxUploadWavBytes,
        max_slot_pcm_bytes: this.maxSlotPcmBytes,
        max_total_pcm_bytes: this.maxTotalPcmBytes,
        used_pcm_bytes: this.usedPcmBytes(),
        fx1: this.fx.fx1,
        fx2: this.fx.fx2,
        fx3: this.fx.fx3,
      };
      if (!this.omitSupportedFx) {
        payload.supported_fx = this.supportedFx;
      }
      this.emit(`::val::${JSON.stringify(payload)}::val::`);
    } else if (cmd === 'get-samples') {
      this.emit(`::val::${this.slotSampleCounts().join(',')}::val::`);
    } else if (cmd === 'get-fx1') {
      this.emit(`::val::${this.fx.fx1}::val::`);
    } else if (cmd === 'get-fx2') {
      this.emit(`::val::${this.fx.fx2}::val::`);
    } else if (cmd === 'get-fx3') {
      this.emit(`::val::${this.fx.fx3}::val::`);
    } else if (/^set-fx([123])\s+(\S+)$/.test(cmd)) {
      const m = cmd.match(/^set-fx([123])\s+(\S+)$/)!;
      const slot = `fx${m[1]}` as FxSlotKey;
      const fx = m[2];
      if (isValidFxId(fx) && this.supportedFx.includes(fx)) {
        this.fx[slot] = fx;
        this.fxParams[slot] = defaultParamsForFx(fx);
        this.emit(`OK set-${slot} ${fx}`);
      } else {
        this.emit(`ERR set-fx code=unknown_fx msg=No such fx found: ${fx}`);
      }
    } else if (/^set-fx-param\s+(\d+)\s+(\d+)\s+(\d+)$/.test(cmd)) {
      const m = cmd.match(/^set-fx-param\s+(\d+)\s+(\d+)\s+(\d+)$/)!;
      const slotIdx = Number.parseInt(m[1], 10);
      const paramIdx = Number.parseInt(m[2], 10);
      const val = Number.parseInt(m[3], 10);
      if (slotIdx < 1 || slotIdx > 3 || paramIdx < 0 || paramIdx > 3 || val < 0 || val > 127) {
        this.emit('::val::err:invalid_args::val::');
      } else {
        const key = `fx${slotIdx}` as FxSlotKey;
        this.fxParams[key][paramIdx] = val;
        this.emit('::val::ok::val::');
      }
    } else if (cmd === 'reset-fx') {
      this.fx.fx1 = FX_SLOTS[0].defaultFx;
      this.fx.fx2 = FX_SLOTS[1].defaultFx;
      this.fx.fx3 = FX_SLOTS[2].defaultFx;
      this.fxParams.fx1 = defaultParamsForFx(this.fx.fx1);
      this.fxParams.fx2 = defaultParamsForFx(this.fx.fx2);
      this.fxParams.fx3 = defaultParamsForFx(this.fx.fx3);
      this.emit('::val::ok::val::');
    } else if (/^delete-sample\s+(\d+)$/.test(cmd)) {
      const m = cmd.match(/^delete-sample\s+(\d+)$/)!;
      const id = Number.parseInt(m[1], 10);
      if (id === 0) {
        this.emit('::val::err:slot_locked::val::');
      } else if (id < 1 || id > 11) {
        this.emit('::val::err:invalid_args::val::');
      } else {
        this.uploadedSamples.delete(id);
        this.emit('::val::ok::val::');
      }
    } else if (/^play-sample\s+(\d+)$/.test(cmd)) {
      const m = cmd.match(/^play-sample\s+(\d+)$/)!;
      const id = Number.parseInt(m[1], 10);
      if (id < 0 || id > 11) {
        this.emit(`ERR play-sample invalid slot ${id}`);
      } else {
        this.playedSamples.push(id);
      }
    } else if (/^write-sample-base64\s+(\d+)\s+(\d+)\s+(\d+)$/.test(cmd)) {
      const m = cmd.match(/^write-sample-base64\s+(\d+)\s+(\d+)\s+(\d+)$/)!;
      const id = Number.parseInt(m[1], 10);
      const originalSize = Number.parseInt(m[2], 10);
      const base64Length = Number.parseInt(m[3], 10);
      const slotTag = String(id).padStart(2, '0');
      if (id === 0) {
        this.emit('ERR upload slot=0 code=slot_locked msg=Slot 0 is built-in kick');
        return;
      }
      if (id < 1 || id > 11) {
        this.emit(`ERR upload slot=${id} code=invalid_args msg=Invalid slot`);
        return;
      }
      if (originalSize > this.maxUploadWavBytes) {
        this.emit(`ERR upload slot=${id} code=wav_too_large msg=WAV exceeds ${this.maxUploadWavBytes} byte limit`);
        return;
      }
      if (base64Length > MAX_UPLOAD_BASE64_CHARS) {
        this.emit(`ERR upload slot=${id} code=base64_too_large msg=Base64 exceeds 2 MiB limit`);
        return;
      }
      this.pendingUpload = { id, originalSize, base64Length };
      this.emit(`Ready to receive ${base64Length} Base64 chars for sample ${slotTag} (original ${originalSize} bytes)`);
    } else {
      this.emit(`Unknown command: ${cmd}`);
    }
  }
}
