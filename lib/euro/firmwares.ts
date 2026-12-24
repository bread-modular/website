// Firmwares for the digital Eurorack modules that have a settings page.
// Most pages are single file web apps from the hardware repo, built into
// app/firmwares/apps/<id> by scripts/sync-firmware-apps.mjs; the Audio Lab,
// Multi-Mix and 16bit Sampler pages are written here (app/firmwares/apps/*).

export interface FirmwareDownload {
  file: string;
  label: string;
  note: string;
  bytes: number;
  sha256: string;
}

export interface Firmware {
  id: string;
  module: string;
  name: string;
  // the page title, when "<module> <name>" reads badly
  title?: string;
  // how the page talks to the module: its USB serial port, or as an audio interface
  link: 'serial' | 'audio';
  tagline: string;
  description: string;
  // What the firmware does, in the page HTML for readers and agents
  features: string[];
  // Optional compiled firmware downloads under public/downloads/<id>/
  downloads?: FirmwareDownload[];
}

export const FIRMWARES: Firmware[] = [
  {
    id: '32bit-master',
    module: '32bit',
    name: 'Master',
    link: 'serial',
    tagline: 'End-of-chain processor',
    description: 'Turns the 32bit into the last stop of your patch: the kick into IN L, everything else into IN R, and a finished mono mix out of OUT L and OUT R. Set it up from your browser over USB.',
    features: [
      'Kick strip: trim, filter and a look-ahead limiter, in the order you choose.',
      'Mix strip: trim, filter and multiband dynamics that duck the mix under the kick (or under itself).',
      'Parallel bus: sends from the kick and the mix into a downward expander, which keeps the noise between the notes down, and a heavy compressor, returned under the main.',
      'Master strip: glue compressor, filter and a limiter that never passes its ceiling.',
      'Panel: attach any setting to CV 1, CV 2 or the MODE button, and choose what the LED shows.',
      'Settings are heard at once. Save them to the module, or export and import them as a text file.',
    ],
  },
  {
    id: 'audio-lab',
    module: 'USB Audio',
    name: 'Audio Lab',
    title: 'Audio Lab',
    link: 'audio',
    tagline: 'Scope, generator and analyzer',
    description: 'A two channel oscilloscope, a function generator and a spectrum analyzer in your browser. It works with any audio interface and is made for the USB Audio module: 2 in and 2 out at Eurorack levels (±5 V), DC coupled, so CVs work too.',
    features: [
      'Oscilloscope: IN 1 and IN 2 in volts at the jacks, with a trigger (auto, normal, single), roll mode from 200 ms/div and XY.',
      'Measurements on both inputs: frequency, peak to peak, max, min, mean and RMS.',
      'Function generator on OUT 1 and OUT 2: sine, triangle, saw, square with pulse width, noise, log sweep and DC.',
      'Set amplitude in volts peak to peak and an offset in volts; DC holds a steady voltage, so OUT 1 and OUT 2 make CVs.',
      'Spectrum analyzer in dBV with averaging, peak hold, the strongest tone and its THD.',
      'DC voltmeter for both inputs, for checking CVs and offsets.',
      'Demo mode patches the outputs into the inputs inside the page, so it works without the module.',
    ],
  },
  {
    id: 'multi-mix',
    module: 'Multi-Mix',
    name: 'Settings',
    title: 'Multi-Mix',
    link: 'serial',
    tagline: 'Mixer and USB audio interface',
    description: 'A four channel mixer with two effects sends and returns, and a MAIN out. It is a 6×4 USB audio interface too, and 14 of its 15 knobs send USB-MIDI CCs. Set it up from your browser over USB.',
    features: [
      'Device name: the name your computer shows for its audio, MIDI and serial ports.',
      'Pot law: linear (the default), or log like an audio taper pot, for the mix inside the module.',
      'Knob CC law: inverse log by default, so a DAW fader follows the same travel as the mix; or linear or log, with a curve of the CC value over the knob.',
      'Returns: RETURN A and RETURN B mix their jack (the default), the computer\'s RTN channel over USB, or both.',
      '14 knobs send USB-MIDI CCs: VOL, SEND A and SEND B of each channel, and the returns. MAIN has no CC of its own: turn it to send all 14 again.',
      'Every change is heard at once and saved in the module as you make it; or go back to the defaults.',
    ],
  },
  {
    id: '16bit-sampler',
    module: '16bit',
    name: 'Sampler',
    link: 'serial',
    tagline: 'Split-output 12-voice drum sampler',
    description: 'Turns the Eurorack 16bit into a 12-voice split-output drum sampler: the first six kick keys (C–F) run through KickDrive, filter and FX 1 & FX 2 to Out 1, while the upper six keys (F#–B) bypass the filter and run through FX 3 only to Out 2. Convert, trim, fade, preview and upload WAV samples and configure MCC FX slots over USB.',
    features: [
      'Split 12-key octave: keys C–F route to Out 1 (OUT L) with KickDrive, Lowpass/Highpass filter and FX 1 + FX 2; keys F#–B route unfiltered to Out 2 (OUT R) through FX 3 only, with zero crossfeed.',
      'Browser-side WAV-only conversion: mixes multi-channel WAVs down to mono, resamples to 44.1 kHz, converts to 16-bit PCM, and strips all metadata chunks into a canonical 44-byte WAV.',
      'Interactive waveform editor: drag trim start/end handles, dial in fade-in and fade-out ramps, preview the exact rendered audio, and upload only the final trimmed bytes with CRC32 verification.',
      'Enforces the board limits (1.5 MB / ~17.0 s per slot and 6 MiB total across slots 1–11), guards the built-in flash kick on C, supports deleting slots, and shows live sample and PSRAM usage.',
      'MCC FX setup and live USB parameter auditioning for all three slots (Bypass, Delay, MetalVerb, Techno Rumble, Frequency Shifter) across MCC Banks A (CC 20–23), B (CC 27–30) and C (CC 85–88), plus 4-bar Motion Recorder reference.',
      'Demo mode runs the full serial protocol, WAV conversion, editing and CRC32 upload checks locally without hardware.',
    ],
    downloads: [
      {
        file: '/downloads/16bit-sampler/16bit-sampler-1.7.0-p.uf2',
        label: '16bit Sampler v1.7.0 (JP1 = p, standard)',
        note: 'Protected NPN MIDI input — standard Big Modular 16bit carrier. Includes Frequency Shifter MCC FX. Hold BOOTSEL while plugging USB-C and drop the UF2 onto RPI-RP2.',
        bytes: 374784,
        sha256: '4e4a1fcdf78af2c74b1f26e2f0912924829ea9302dc3212f367dc31bbfb20eed',
      },
      {
        file: '/downloads/16bit-sampler/16bit-sampler-1.7.0-d.uf2',
        label: '16bit Sampler v1.7.0 (JP1 = d, direct MIDI)',
        note: 'Direct MIDI input build for JP1=d hardware configuration. Includes Frequency Shifter MCC FX.',
        bytes: 374272,
        sha256: '715f638d28f4613285b53dcaec74e844ff01a513585c5cdd18db69fcf708cb97',
      },
    ],
  },
];

export function firmwareTitle(firmware: Firmware) {
  return firmware.title ?? `${firmware.module} ${firmware.name}`;
}

export function getFirmware(id: string) {
  return FIRMWARES.find(firmware => firmware.id === id);
}
