// Eurorack 16bit Sampler firmware specification & constants.
// Aligned 1:1 with finalized firmware contract v2 (modules/16bit/firmware/16bit, VERSION 1.6.0).

export const BOARD_SAMPLE_RATE = 44100;
export const BOARD_CHANNELS = 1;
export const BOARD_BITS_PER_SAMPLE = 16;
export const BOARD_WAV_HEADER_BYTES = 44;

// Hard firmware upload & storage limits (v2 contract):
// - Max single WAV upload: 1,500,000 bytes (MAX_UPLOAD_WAV_BYTES)
// - Max single slot PCM16: 1,500,000 bytes (750,000 samples ≈ 17.007 s)
// - Max Base64 payload: 2,097,152 chars (2 MiB WEB_SERIAL_BUFFER_SIZE)
// - Max total PCM16 across slots 1..11: 6,291,456 bytes (6 MiB ≈ 71.33 s)
export const MAX_UPLOAD_BASE64_CHARS = 2 * 1024 * 1024;
export const MAX_UPLOAD_WAV_BYTES = 1_500_000;
export const MAX_SLOT_PCM_BYTES = 1_500_000;
export const MAX_TOTAL_PCM_BYTES = 6_291_456;

// Canonical 44-byte WAV leaves 1,499,956 bytes = 749,978 PCM16 samples (~17.006 s).
// v2 firmware extracts exact data chunk PCM16 payload and plays 0..N-1 with zero transient skip or tail cut.
export const BOARD_TAIL_PAD_SAMPLES = 0;
export const MAX_UPLOAD_PCM_SAMPLES = Math.floor((MAX_UPLOAD_WAV_BYTES - BOARD_WAV_HEADER_BYTES) / 2);
export const MAX_EDITABLE_SAMPLES = Math.min(
  MAX_UPLOAD_PCM_SAMPLES,
  Math.floor(MAX_SLOT_PCM_BYTES / 2),
);
export const MAX_EDITABLE_DURATION_SEC = MAX_EDITABLE_SAMPLES / BOARD_SAMPLE_RATE;

// Browser safety cap for raw source files before trimming (prevents OOM on huge files).
export const MAX_SOURCE_FILE_BYTES = 64 * 1024 * 1024;

// Board memory budgets (RP2350A + 8 MB PSRAM + 14 MB LittleFS).
export const BOARD_PSRAM_TOTAL_BYTES = 8 * 1024 * 1024;
export const BOARD_FLASH_FS_BYTES = 14 * 1024 * 1024;

// USB identity for Web Serial.
export const USB_VENDOR_ID = 0x2e8a;
export const USB_PRODUCT_ID = 0x000a;
export const SERIAL_BAUD_RATE = 115200;

export type OutputGroup = 'A' | 'B';
export type FxId = 'noop' | 'delay' | 'metalverb' | 'rumble';
export type FxSlotKey = 'fx1' | 'fx2' | 'fx3';
export type MccBank = 'A' | 'B' | 'C';

export interface SamplerKeyDef {
  id: number;
  note: string;
  isBlack: boolean;
  // White key index (0..6) for layout positioning
  whiteIndex: number;
  group: OutputGroup;
  outputLabel: 'Out 1' | 'Out 2';
  builtIn: boolean;
  flashPath: string;
}

// 12-key octave: first 6 keys (0..5, C..F) -> Group A / Out 1 (filtered + FX1/FX2)
// second 6 keys (6..11, F#..B) -> Group B / Out 2 (unfiltered, FX3 only)
export const SAMPLER_KEYS: readonly SamplerKeyDef[] = [
  { id: 0, note: 'C', isBlack: false, whiteIndex: 0, group: 'A', outputLabel: 'Out 1', builtIn: true, flashPath: 'built-in kick (flash)' },
  { id: 1, note: 'C#', isBlack: true, whiteIndex: 0, group: 'A', outputLabel: 'Out 1', builtIn: false, flashPath: '/samples/01.raw' },
  { id: 2, note: 'D', isBlack: false, whiteIndex: 1, group: 'A', outputLabel: 'Out 1', builtIn: false, flashPath: '/samples/02.raw' },
  { id: 3, note: 'D#', isBlack: true, whiteIndex: 1, group: 'A', outputLabel: 'Out 1', builtIn: false, flashPath: '/samples/03.raw' },
  { id: 4, note: 'E', isBlack: false, whiteIndex: 2, group: 'A', outputLabel: 'Out 1', builtIn: false, flashPath: '/samples/04.raw' },
  { id: 5, note: 'F', isBlack: false, whiteIndex: 3, group: 'A', outputLabel: 'Out 1', builtIn: false, flashPath: '/samples/05.raw' },
  { id: 6, note: 'F#', isBlack: true, whiteIndex: 3, group: 'B', outputLabel: 'Out 2', builtIn: false, flashPath: '/samples/06.raw' },
  { id: 7, note: 'G', isBlack: false, whiteIndex: 4, group: 'B', outputLabel: 'Out 2', builtIn: false, flashPath: '/samples/07.raw' },
  { id: 8, note: 'G#', isBlack: true, whiteIndex: 4, group: 'B', outputLabel: 'Out 2', builtIn: false, flashPath: '/samples/08.raw' },
  { id: 9, note: 'A', isBlack: false, whiteIndex: 5, group: 'B', outputLabel: 'Out 2', builtIn: false, flashPath: '/samples/09.raw' },
  { id: 10, note: 'A#', isBlack: true, whiteIndex: 5, group: 'B', outputLabel: 'Out 2', builtIn: false, flashPath: '/samples/10.raw' },
  { id: 11, note: 'B', isBlack: false, whiteIndex: 6, group: 'B', outputLabel: 'Out 2', builtIn: false, flashPath: '/samples/11.raw' },
] as const;

export const FX_OPTIONS: readonly FxId[] = ['noop', 'delay', 'metalverb', 'rumble'] as const;

export interface FxKnobSpec {
  name: string;
  range: string;
  defaultCc: number;
  description: string;
}

export interface FxDefinition {
  id: FxId;
  title: string;
  summary: string;
  knobs: readonly [FxKnobSpec, FxKnobSpec, FxKnobSpec, FxKnobSpec];
}

export const FX_DEFINITIONS: Record<FxId, FxDefinition> = {
  noop: {
    id: 'noop',
    title: 'Bypass (Noop)',
    summary: 'Passes the bus through untouched with zero PSRAM overhead.',
    knobs: [
      { name: 'N/C', range: '—', defaultCc: 0, description: 'Not connected when slot is bypassed.' },
      { name: 'N/C', range: '—', defaultCc: 0, description: 'Not connected when slot is bypassed.' },
      { name: 'N/C', range: '—', defaultCc: 0, description: 'Not connected when slot is bypassed.' },
      { name: 'N/C', range: '—', defaultCc: 0, description: 'Not connected when slot is bypassed.' },
    ],
  },
  delay: {
    id: 'delay',
    title: 'Delay',
    summary: 'MIDI-clock synced delay (~176 KB PSRAM) with resonant high-pass feedback filter.',
    knobs: [
      { name: 'Delay Beats', range: '0 – 1/2 beat', defaultCc: 64, description: 'Delay time synced to MIDI clock BPM (defaults to 120 BPM when no clock is present).' },
      { name: 'Feedback', range: '0 – 99%', defaultCc: 48, description: 'Repeat decay amount from a single slapback to long dub tails.' },
      { name: 'Wet / Dry', range: '0 – 100%', defaultCc: 56, description: 'Mix balance from fully dry (0%) to fully wet (100%).' },
      { name: 'Filter Cutoff', range: 'Off / 100 Hz – 20 kHz', defaultCc: 0, description: 'At 0, bypasses the filter (LP 20 kHz Q 0.7). Turning up sweeps a high-pass filter (100 Hz – 20 kHz), becoming resonant above 500 Hz.' },
    ],
  },
  metalverb: {
    id: 'metalverb',
    title: 'MetalVerb',
    summary: 'Metallic feedback reverb (~176 KB PSRAM) with wobble modulation and low-pass damping.',
    knobs: [
      { name: 'Shakeness', range: '0 – 1/8 beat', defaultCc: 24, description: 'At 0 produces a tight metallic ring; turning up adds pitch wobble and diffusion.' },
      { name: 'Decay', range: '50 – 99%', defaultCc: 64, description: 'Controls reverb tail length from short room reflections to endless metallic wash.' },
      { name: 'Wet / Dry', range: '0 – 100%', defaultCc: 40, description: 'Mix balance from fully dry (0%) to fully wet (100%).' },
      { name: 'Lowpass Cutoff', range: '20 kHz – 100 Hz', defaultCc: 32, description: 'Darkens the reverb tail as you turn clockwise (0 = open 20 kHz, 127 = dark 100 Hz).' },
    ],
  },
  rumble: {
    id: 'rumble',
    title: 'Techno Rumble',
    summary: 'Onset-gated 48 dB/oct sub-bass rumble burst isolated to this bus (zero crossfeed between Out 1 and Out 2).',
    knobs: [
      { name: 'Cutoff', range: '100 – 180 Hz', defaultCc: 64, description: '8th-order (48 dB/oct) Butterworth low-pass cutoff shaping the sub rumble tone.' },
      { name: 'Decay', range: 'Exp / LFO', defaultCc: 48, description: 'First half (0–63) shapes exponential burst decay; past 63 becomes a sine-LFO tremolo up to 3 cycles/beat.' },
      { name: 'Rumble Vol', range: '0 – 100%', defaultCc: 72, description: 'Rumble volume blended alongside the dry bus signal.' },
      { name: 'Saturate', range: 'Off / Tanh / Fold', defaultCc: 0, description: 'At 0 = off; 1–63 adds tanh bass shaping; past 63 adds wavefold Colour harmonics.' },
    ],
  },
};

export interface FxSlotConfig {
  key: FxSlotKey;
  slotIndex: 1 | 2 | 3;
  label: string;
  group: OutputGroup;
  outputLabel: 'Out 1' | 'Out 2';
  bank: MccBank;
  ccNumbers: readonly [number, number, number, number];
  defaultFx: FxId;
}

export const FX_SLOTS: readonly FxSlotConfig[] = [
  {
    key: 'fx1',
    slotIndex: 1,
    label: 'FX 1',
    group: 'A',
    outputLabel: 'Out 1',
    bank: 'A',
    ccNumbers: [20, 21, 22, 23],
    defaultFx: 'noop',
  },
  {
    key: 'fx2',
    slotIndex: 2,
    label: 'FX 2',
    group: 'A',
    outputLabel: 'Out 1',
    bank: 'B',
    ccNumbers: [27, 28, 29, 30],
    defaultFx: 'metalverb',
  },
  {
    key: 'fx3',
    slotIndex: 3,
    label: 'FX 3',
    group: 'B',
    outputLabel: 'Out 2',
    bank: 'C',
    ccNumbers: [85, 86, 87, 88],
    defaultFx: 'noop',
  },
] as const;

export interface PanelControlDef {
  id: 'P1' | 'P2' | 'P3' | 'P4';
  name: string;
  input: string;
  detail: string;
}

// Front-panel controls apply strictly to Group A / Out 1.
export const GROUP_A_PANEL_CONTROLS: readonly PanelControlDef[] = [
  { id: 'P1', name: 'KickDrive', input: 'Knob + CV 1', detail: '0..+36 dB loudness-compensated soft-clip drive and low FDN rumble tail.' },
  { id: 'P2', name: 'HP Resonance', input: 'Knob + CV 2', detail: '24 dB/oct DJ high-pass resonance (flat <= 500 Hz, full peak >= 1.2 kHz up to +26 dB).' },
  { id: 'P3', name: 'Lowpass', input: 'Knob · CC 71', detail: 'Group A low-pass cutoff sweeping from 20 kHz (CCW) down to 50 Hz (CW).' },
  { id: 'P4', name: 'Highpass', input: 'Knob · CC 74', detail: 'Group A high-pass cutoff (20 Hz – 20 kHz; 2-part exp reaching 1.2 kHz at 25%).' },
] as const;

export function isValidFxId(value: string): value is FxId {
  return (FX_OPTIONS as readonly string[]).includes(value);
}

export function defaultParamsForFx(fx: FxId): [number, number, number, number] {
  const knobs = FX_DEFINITIONS[fx].knobs;
  return [knobs[0].defaultCc, knobs[1].defaultCc, knobs[2].defaultCc, knobs[3].defaultCc];
}
