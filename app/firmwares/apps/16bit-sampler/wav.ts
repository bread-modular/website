// Pure TypeScript WAV-only decoder, mono mixdown, anti-aliased resampler,
// trim/fade renderer, canonical metadata-stripped 44-byte PCM16 WAV encoder,
// IEEE CRC32 and Base64 framing for the Eurorack 16bit Sampler board (v2 contract).

import {
  BOARD_BITS_PER_SAMPLE,
  BOARD_CHANNELS,
  BOARD_SAMPLE_RATE,
  BOARD_TAIL_PAD_SAMPLES,
  BOARD_WAV_HEADER_BYTES,
  MAX_EDITABLE_DURATION_SEC,
  MAX_SLOT_PCM_BYTES,
  MAX_SOURCE_FILE_BYTES,
  MAX_TOTAL_PCM_BYTES,
  MAX_UPLOAD_BASE64_CHARS,
  MAX_UPLOAD_WAV_BYTES,
} from './constants';

const WAVE_FORMAT_PCM = 0x0001;
const WAVE_FORMAT_IEEE_FLOAT = 0x0003;
const WAVE_FORMAT_EXTENSIBLE = 0xfffe;

// SubFormat GUID tail (remaining 12 bytes after 4-byte LE tag)
const GUID_PCM_TAIL = [0x00, 0x00, 0x10, 0x00, 0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71];

export class WavError extends Error {
  readonly code:
    | 'FILE_TOO_LARGE'
    | 'NOT_WAV'
    | 'UNSUPPORTED_FORMAT'
    | 'CORRUPT_WAV'
    | 'EMPTY_AUDIO'
    | 'EXCEEDS_BOARD_LIMIT';

  constructor(code: WavError['code'], message: string) {
    super(message);
    this.name = 'WavError';
    this.code = code;
  }
}

export interface DecodedWavSource {
  fileName: string;
  originalBytes: number;
  originalSampleRate: number;
  originalChannels: number;
  originalBitsPerSample: number;
  originalFormat: 'pcm' | 'ieee-float';
  originalFrameCount: number;
  originalDurationSec: number;
  strippedChunks: string[];
  // Mono float32 audio converted to BOARD_SAMPLE_RATE (44,100 Hz), normalized to [-1, 1].
  mono44k: Float32Array;
  durationSec: number;
}

export interface SampleEdit {
  trimStartSec: number;
  trimEndSec: number;
  fadeInSec: number;
  fadeOutSec: number;
}

export interface BoardBudgetContext {
  existingSlotPcmBytes?: number;
  totalUsedPcmBytes?: number;
  maxUploadWavBytes?: number;
  maxSlotPcmBytes?: number;
  maxTotalPcmBytes?: number;
}

export interface RenderedBoardSample {
  // Exact trimmed & faded samples (decoded directly from quantized PCM16) for 1:1 preview.
  previewFloat32: Float32Array;
  trimmedSamples: number;
  trimmedDurationSec: number;
  appliedTrimStartSec: number;
  appliedTrimEndSec: number;
  appliedFadeInSec: number;
  appliedFadeOutSec: number;
  tailPadSamples: number;
  // Canonical 44-byte header + PCM16 mono 44.1 kHz WAV bytes (metadata stripped).
  wavBytes: Uint8Array;
  wavByteLength: number;
  pcmByteLength: number;
  // Upload framing stats (CRC32 + WAV encoded as Base64).
  crc32: number;
  base64Length: number;
  psramBytes: number;
  projectedTotalPcmBytes: number;
  maxTotalPcmBytes: number;
  withinBoardLimit: boolean;
  limitError: string | null;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function formatName(code: number): string {
  switch (code) {
    case 0x0002: return 'Microsoft ADPCM';
    case 0x0006: return 'A-law';
    case 0x0007: return 'u-law';
    case 0x0011: return 'IMA ADPCM';
    case 0x0055: return 'MP3-in-WAV';
    default: return `format 0x${code.toString(16)}`;
  }
}

/**
 * Strictly parses a RIFF/WAVE binary buffer, rejects non-WAV or compressed formats,
 * strips all metadata chunks, mixes down to mono, and resamples to 44,100 Hz.
 */
export function decodeAndConvertWav(buffer: ArrayBuffer | Uint8Array, fileName = 'sample.wav'): DecodedWavSource {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength > MAX_SOURCE_FILE_BYTES) {
    throw new WavError(
      'FILE_TOO_LARGE',
      `File is ${(bytes.byteLength / (1024 * 1024)).toFixed(1)} MB (browser limit is ${Math.round(MAX_SOURCE_FILE_BYTES / (1024 * 1024))} MB).`,
    );
  }
  if (bytes.byteLength < 12) {
    throw new WavError('NOT_WAV', 'File is too small to be a valid WAV file. Only uncompressed .wav files are supported.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = readAscii(view, 0, 4);
  const wave = readAscii(view, 8, 4);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new WavError('NOT_WAV', 'Only uncompressed WAV (.wav) files are supported. This file does not have a RIFF/WAVE header.');
  }

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let blockAlign = 0;
  let bitsPerSample = 0;
  let resolvedFormat: 'pcm' | 'ieee-float' | null = null;
  let foundFmt = false;
  let dataOffset = -1;
  let dataSize = 0;
  const strippedChunks: string[] = [];

  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const chunkId = readAscii(view, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const payloadStart = offset + 8;

    if (chunkId === 'fmt ') {
      if (chunkSize < 16 || payloadStart + chunkSize > bytes.byteLength) {
        throw new WavError('CORRUPT_WAV', 'WAV fmt chunk is truncated or malformed.');
      }
      audioFormat = view.getUint16(payloadStart, true);
      numChannels = view.getUint16(payloadStart + 2, true);
      sampleRate = view.getUint32(payloadStart + 4, true);
      blockAlign = view.getUint16(payloadStart + 12, true);
      bitsPerSample = view.getUint16(payloadStart + 14, true);

      if (audioFormat === WAVE_FORMAT_PCM) {
        resolvedFormat = 'pcm';
      } else if (audioFormat === WAVE_FORMAT_IEEE_FLOAT) {
        resolvedFormat = 'ieee-float';
      } else if (audioFormat === WAVE_FORMAT_EXTENSIBLE && chunkSize >= 40) {
        const subFormatTag = view.getUint16(payloadStart + 24, true);
        let guidMatch = true;
        for (let i = 0; i < GUID_PCM_TAIL.length; i++) {
          if (view.getUint8(payloadStart + 28 + i) !== GUID_PCM_TAIL[i]) {
            guidMatch = false;
            break;
          }
        }
        if (guidMatch && subFormatTag === WAVE_FORMAT_PCM) {
          resolvedFormat = 'pcm';
        } else if (guidMatch && subFormatTag === WAVE_FORMAT_IEEE_FLOAT) {
          resolvedFormat = 'ieee-float';
        }
      }

      if (!resolvedFormat) {
        throw new WavError(
          'UNSUPPORTED_FORMAT',
          `Unsupported WAV encoding (${formatName(audioFormat)}). Export as uncompressed PCM or IEEE float WAV.`,
        );
      }
      foundFmt = true;
    } else if (chunkId === 'data') {
      dataOffset = payloadStart;
      dataSize = Math.min(chunkSize, bytes.byteLength - payloadStart);
    } else {
      strippedChunks.push(chunkId.trim() || chunkId);
    }

    const step = chunkSize + (chunkSize & 1);
    if (payloadStart + step < offset) break;
    offset = payloadStart + step;
  }

  if (!foundFmt) {
    throw new WavError('CORRUPT_WAV', 'Invalid WAV file: missing fmt chunk.');
  }
  if (dataOffset < 0) {
    throw new WavError('CORRUPT_WAV', 'Invalid WAV file: missing data chunk.');
  }
  if (numChannels < 1 || numChannels > 32) {
    throw new WavError('UNSUPPORTED_FORMAT', `Unsupported channel count (${numChannels}).`);
  }
  if (sampleRate < 1000 || sampleRate > 384000) {
    throw new WavError('UNSUPPORTED_FORMAT', `Unsupported WAV sample rate (${sampleRate} Hz).`);
  }

  const validBits =
    resolvedFormat === 'pcm'
      ? bitsPerSample === 8 || bitsPerSample === 16 || bitsPerSample === 24 || bitsPerSample === 32
      : bitsPerSample === 32 || bitsPerSample === 64;
  if (!validBits) {
    throw new WavError(
      'UNSUPPORTED_FORMAT',
      `Unsupported ${resolvedFormat === 'pcm' ? 'PCM' : 'IEEE float'} bit depth (${bitsPerSample}-bit).`,
    );
  }

  const bytesPerSample = bitsPerSample / 8;
  const expectedBlockAlign = numChannels * bytesPerSample;
  const frameStride = blockAlign >= expectedBlockAlign ? blockAlign : expectedBlockAlign;
  const frameCount = Math.floor(dataSize / frameStride);
  if (frameCount <= 0) {
    throw new WavError('EMPTY_AUDIO', 'WAV file contains no audio samples.');
  }

  // Decode and mix down to mono Float32 in [-1, 1]
  const monoSource = new Float32Array(frameCount);
  const invChannels = 1 / numChannels;

  for (let frame = 0; frame < frameCount; frame++) {
    const frameBase = dataOffset + frame * frameStride;
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const p = frameBase + ch * bytesPerSample;
      let sample = 0;
      if (resolvedFormat === 'pcm') {
        if (bitsPerSample === 8) {
          sample = (view.getUint8(p) - 128) / 128;
        } else if (bitsPerSample === 16) {
          sample = view.getInt16(p, true) / 32768;
        } else if (bitsPerSample === 24) {
          const b0 = view.getUint8(p);
          const b1 = view.getUint8(p + 1);
          const b2 = view.getUint8(p + 2);
          let v = b0 | (b1 << 8) | (b2 << 16);
          if (v & 0x800000) v |= ~0xffffff;
          sample = v / 8388608;
        } else {
          sample = view.getInt32(p, true) / 2147483648;
        }
      } else {
        sample = bitsPerSample === 32 ? view.getFloat32(p, true) : view.getFloat64(p, true);
        if (!Number.isFinite(sample)) sample = 0;
      }
      sum += sample;
    }
    const mixed = sum * invChannels;
    monoSource[frame] = mixed < -1 ? -1 : mixed > 1 ? 1 : mixed;
  }

  const mono44k =
    sampleRate === BOARD_SAMPLE_RATE
      ? monoSource
      : resampleMonoWindowedSinc(monoSource, sampleRate, BOARD_SAMPLE_RATE);

  return {
    fileName,
    originalBytes: bytes.byteLength,
    originalSampleRate: sampleRate,
    originalChannels: numChannels,
    originalBitsPerSample: bitsPerSample,
    originalFormat: resolvedFormat!,
    originalFrameCount: frameCount,
    originalDurationSec: frameCount / sampleRate,
    strippedChunks,
    mono44k,
    durationSec: mono44k.length / BOARD_SAMPLE_RATE,
  };
}

/**
 * Windowed-sinc (Blackman window, half-width 12) resampler with anti-aliasing
 * low-pass scaling when downsampling. Pure TypeScript, deterministic across
 * browsers and Node.js.
 */
export function resampleMonoWindowedSinc(
  input: Float32Array,
  fromRate: number,
  toRate: number,
): Float32Array {
  if (fromRate === toRate || input.length === 0) {
    return new Float32Array(input);
  }
  const ratio = toRate / fromRate;
  const outLength = Math.max(1, Math.round(input.length * ratio));
  const out = new Float32Array(outLength);

  const cutoff = ratio < 1 ? ratio * 0.96 : 1.0;
  const halfWidth = 12;
  const kernelRadius = Math.ceil(halfWidth / cutoff);

  for (let i = 0; i < outLength; i++) {
    const srcPos = i / ratio;
    const center = Math.floor(srcPos);
    const start = Math.max(0, center - kernelRadius);
    const end = Math.min(input.length - 1, center + kernelRadius);

    let sum = 0;
    let weightSum = 0;

    for (let j = start; j <= end; j++) {
      const dist = j - srcPos;
      const x = dist * cutoff;
      const sinc = Math.abs(x) < 1e-7 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const u = dist / kernelRadius;
      if (Math.abs(u) >= 1) continue;
      const w = 0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u);
      const k = sinc * w;
      sum += input[j] * k;
      weightSum += k;
    }

    const val = weightSum > 1e-9 ? sum / weightSum : 0;
    out[i] = val < -1 ? -1 : val > 1 ? 1 : val;
  }

  return out;
}

export function createDefaultEdit(durationSec: number, maxDurationSec = MAX_EDITABLE_DURATION_SEC): SampleEdit {
  const safeEnd = Math.min(durationSec, maxDurationSec);
  return {
    trimStartSec: 0,
    trimEndSec: safeEnd,
    fadeInSec: 0,
    fadeOutSec: 0,
  };
}

export function clampEdit(edit: SampleEdit, durationSec: number): SampleEdit {
  const minSpan = Math.min(durationSec, 1 / BOARD_SAMPLE_RATE);
  const trimStartSec = Math.max(0, Math.min(edit.trimStartSec, Math.max(0, durationSec - minSpan)));
  const trimEndSec = Math.max(trimStartSec + minSpan, Math.min(edit.trimEndSec, durationSec));
  const span = Math.max(0, trimEndSec - trimStartSec);
  const fadeInSec = Math.max(0, Math.min(edit.fadeInSec, span));
  const fadeOutSec = Math.max(0, Math.min(edit.fadeOutSec, span));
  return { trimStartSec, trimEndSec, fadeInSec, fadeOutSec };
}

/**
 * Computes IEEE 802.3 CRC32 (reflected polynomial 0xEDB88320, init 0xFFFFFFFF, final ~crc)
 * matching the 16bit firmware's verification algorithm.
 */
export function computeCrc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (~crc) >>> 0;
}

/**
 * Encodes binary bytes to standard Base64 without stack overflow on large buffers.
 */
export function encodeBase64(data: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < data.length; i += chunkSize) {
    const sub = data.subarray(i, Math.min(i + chunkSize, data.length));
    let chunkStr = '';
    for (let j = 0; j < sub.length; j++) {
      chunkStr += String.fromCharCode(sub[j]);
    }
    binary += chunkStr;
  }
  return btoa(binary);
}

export function base64LengthForWavBytes(wavByteLength: number): number {
  return Math.ceil((wavByteLength + 4) / 3) * 4;
}

/**
 * Builds a canonical 44-byte RIFF/WAVE PCM16 mono 44.1 kHz file with zero metadata chunks.
 */
export function encodeCanonicalWav16(
  pcmSamples: Int16Array,
  sampleRate = BOARD_SAMPLE_RATE,
): Uint8Array {
  const dataByteLength = pcmSamples.length * 2;
  const totalBytes = BOARD_WAV_HEADER_BYTES + dataByteLength;
  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');

  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, WAVE_FORMAT_PCM, true);
  view.setUint16(22, BOARD_CHANNELS, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * BOARD_CHANNELS * (BOARD_BITS_PER_SAMPLE / 8), true);
  view.setUint16(32, BOARD_CHANNELS * (BOARD_BITS_PER_SAMPLE / 8), true);
  view.setUint16(34, BOARD_BITS_PER_SAMPLE, true);

  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  for (let i = 0; i < pcmSamples.length; i++) {
    view.setInt16(BOARD_WAV_HEADER_BYTES + i * 2, pcmSamples[i], true);
  }

  return out;
}

/**
 * Renders the exact edited sample (trim + fade-in + fade-out -> PCM16 mono 44.1 kHz)
 * used identically for both browser preview and board upload, enforcing both per-slot
 * and total 6 MiB board storage limits.
 */
export function renderEditedSample(
  source: DecodedWavSource,
  edit: SampleEdit,
  options: { tailPadSamples?: number; budget?: BoardBudgetContext } = {},
): RenderedBoardSample {
  const tailPadSamples = options.tailPadSamples ?? BOARD_TAIL_PAD_SAMPLES;
  const maxUploadWavBytes = options.budget?.maxUploadWavBytes ?? MAX_UPLOAD_WAV_BYTES;
  const maxSlotPcmBytes = options.budget?.maxSlotPcmBytes ?? MAX_SLOT_PCM_BYTES;
  const maxTotalPcmBytes = options.budget?.maxTotalPcmBytes ?? MAX_TOTAL_PCM_BYTES;
  const existingSlotPcmBytes = options.budget?.existingSlotPcmBytes ?? 0;
  const totalUsedPcmBytes = options.budget?.totalUsedPcmBytes ?? 0;

  const totalSamples = source.mono44k.length;
  const clamped = clampEdit(edit, source.durationSec);

  const startIdx = Math.max(0, Math.min(totalSamples - 1, Math.round(clamped.trimStartSec * BOARD_SAMPLE_RATE)));
  const endIdx = Math.max(startIdx + 1, Math.min(totalSamples, Math.round(clamped.trimEndSec * BOARD_SAMPLE_RATE)));
  const trimmedSamples = endIdx - startIdx;

  let fadeInSamples = Math.min(trimmedSamples, Math.max(0, Math.round(clamped.fadeInSec * BOARD_SAMPLE_RATE)));
  let fadeOutSamples = Math.min(trimmedSamples, Math.max(0, Math.round(clamped.fadeOutSec * BOARD_SAMPLE_RATE)));

  if (fadeInSamples + fadeOutSamples > trimmedSamples && fadeInSamples + fadeOutSamples > 0) {
    const scale = trimmedSamples / (fadeInSamples + fadeOutSamples);
    fadeInSamples = Math.floor(fadeInSamples * scale);
    fadeOutSamples = Math.floor(fadeOutSamples * scale);
  }

  const pcmWithPad = new Int16Array(trimmedSamples + tailPadSamples);
  const previewFloat32 = new Float32Array(trimmedSamples);

  for (let i = 0; i < trimmedSamples; i++) {
    let gain = 1;
    if (fadeInSamples > 0 && i < fadeInSamples) {
      const t = fadeInSamples === 1 ? 0 : i / (fadeInSamples - 1);
      gain *= 0.5 * (1 - Math.cos(Math.PI * t));
    }
    if (fadeOutSamples > 0 && i >= trimmedSamples - fadeOutSamples) {
      const idxFromEnd = trimmedSamples - 1 - i;
      const t = fadeOutSamples === 1 ? 0 : idxFromEnd / (fadeOutSamples - 1);
      gain *= 0.5 * (1 - Math.cos(Math.PI * t));
    }
    const raw = source.mono44k[startIdx + i] * gain;
    const clampedSample = raw < -1 ? -1 : raw > 1 ? 1 : raw;
    const int16 =
      clampedSample < 0
        ? Math.max(-32768, Math.round(clampedSample * 32768))
        : Math.min(32767, Math.round(clampedSample * 32767));
    pcmWithPad[i] = int16;
    previewFloat32[i] = int16 / 32768;
  }

  const wavBytes = encodeCanonicalWav16(pcmWithPad, BOARD_SAMPLE_RATE);
  const wavByteLength = wavBytes.byteLength;
  const pcmByteLength = pcmWithPad.length * 2;
  const crc32 = computeCrc32(wavBytes);
  const base64Length = base64LengthForWavBytes(wavByteLength);
  const psramBytes = pcmByteLength;
  const projectedTotalPcmBytes = Math.max(0, totalUsedPcmBytes - existingSlotPcmBytes) + pcmByteLength;

  let limitError: string | null = null;
  if (trimmedSamples <= 0) {
    limitError = 'Trimmed sample is empty. Expand the trim range.';
  } else if (
    wavByteLength > maxUploadWavBytes ||
    pcmByteLength > maxSlotPcmBytes ||
    base64Length > MAX_UPLOAD_BASE64_CHARS
  ) {
    const maxSec = (Math.floor((maxUploadWavBytes - BOARD_WAV_HEADER_BYTES) / 2) / BOARD_SAMPLE_RATE).toFixed(2);
    limitError = `Rendered sample is ${(trimmedSamples / BOARD_SAMPLE_RATE).toFixed(2)} s (${(wavByteLength / 1024).toFixed(0)} KB), exceeding the board's ${maxSec} s (${Math.floor(maxUploadWavBytes / 1024)} KB) per-slot limit. Trim the selection shorter.`;
  } else if (projectedTotalPcmBytes > maxTotalPcmBytes) {
    const availBytes = Math.max(0, maxTotalPcmBytes - Math.max(0, totalUsedPcmBytes - existingSlotPcmBytes));
    const availSec = (availBytes / 2 / BOARD_SAMPLE_RATE).toFixed(2);
    limitError = `This sample would use ${(projectedTotalPcmBytes / (1024 * 1024)).toFixed(2)} MB across slots 1–11 (board limit ${(maxTotalPcmBytes / (1024 * 1024)).toFixed(2)} MB). Trim to <= ${availSec} s or delete another slot.`;
  }

  return {
    previewFloat32,
    trimmedSamples,
    trimmedDurationSec: trimmedSamples / BOARD_SAMPLE_RATE,
    appliedTrimStartSec: startIdx / BOARD_SAMPLE_RATE,
    appliedTrimEndSec: endIdx / BOARD_SAMPLE_RATE,
    appliedFadeInSec: fadeInSamples / BOARD_SAMPLE_RATE,
    appliedFadeOutSec: fadeOutSamples / BOARD_SAMPLE_RATE,
    tailPadSamples,
    wavBytes,
    wavByteLength,
    pcmByteLength,
    crc32,
    base64Length,
    psramBytes,
    projectedTotalPcmBytes,
    maxTotalPcmBytes,
    withinBoardLimit: limitError === null,
    limitError,
  };
}

/**
 * Prepends 4-byte LE IEEE CRC32 to the rendered canonical WAV and encodes as Base64
 * for `write-sample-base64 <id> <original-size> <base64-length>`.
 */
export function buildUploadPayload(rendered: RenderedBoardSample): {
  originalSize: number;
  base64Data: string;
  base64Length: number;
  crc32: number;
} {
  if (!rendered.withinBoardLimit) {
    throw new WavError('EXCEEDS_BOARD_LIMIT', rendered.limitError || 'Sample exceeds board upload limit.');
  }
  const framed = new Uint8Array(rendered.wavBytes.byteLength + 4);
  const crc = rendered.crc32;
  framed[0] = crc & 0xff;
  framed[1] = (crc >>> 8) & 0xff;
  framed[2] = (crc >>> 16) & 0xff;
  framed[3] = (crc >>> 24) & 0xff;
  framed.set(rendered.wavBytes, 4);

  const base64Data = encodeBase64(framed);
  if (base64Data.length > MAX_UPLOAD_BASE64_CHARS) {
    throw new WavError(
      'EXCEEDS_BOARD_LIMIT',
      `Encoded upload is ${base64Data.length} Base64 chars (max ${MAX_UPLOAD_BASE64_CHARS}).`,
    );
  }
  return {
    originalSize: rendered.wavBytes.byteLength,
    base64Data,
    base64Length: base64Data.length,
    crc32: crc,
  };
}

/**
 * Downsamples waveform to min/max bucket pairs for fast canvas rendering.
 */
export function buildWaveformPeaks(samples: Float32Array, buckets: number): { min: Float32Array; max: Float32Array } {
  const count = Math.max(1, Math.floor(buckets));
  const min = new Float32Array(count);
  const max = new Float32Array(count);
  if (samples.length === 0) return { min, max };

  const step = samples.length / count;
  for (let b = 0; b < count; b++) {
    const start = Math.floor(b * step);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((b + 1) * step)));
    let lo = samples[start];
    let hi = samples[start];
    for (let i = start + 1; i < end; i++) {
      const v = samples[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    min[b] = lo;
    max[b] = hi;
  }
  return { min, max };
}
