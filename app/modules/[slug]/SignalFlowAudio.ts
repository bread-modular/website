// The sound of the Local Mix example: four small synth parts played through the
// Multi Mix's own mix (SEND n after VOL n, returns only into MAIN), with a delay on
// SEND A and a reverb on SEND B. Made in the browser with Web Audio, no samples.

export type Loop = 'a' | 'b';

// Knob positions, 0..1. The drawing points its knobs the same way.
export const MIX = {
  vol: [0.78, 0.66, 0.5, 0.6],
  a: [0, 0, 0.35, 0.95],
  b: [0.16, 0, 0.8, 0.5],
};

export interface Demo {
  setReturn(loop: Loop, open: boolean): void;
  stop(): void;
}

const STEP = 60 / 96 / 4;   // a 16th at 96 BPM
const STEPS = 32;
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

const KICK = [0, 7, 10, 16, 23, 26];
const CLAP = [4, 12, 20, 28];
const BASS: Record<number, number> = { 0: 38, 3: 38, 6: 41, 10: 38, 14: 36, 16: 34, 19: 34, 22: 41, 26: 36, 30: 36 };
const CHORDS: Record<number, number[]> = { 2: [62, 65, 69, 72], 18: [58, 62, 65, 69], 27: [60, 64, 67, 70] };
const LEAD: Record<number, number> = { 5: 81, 8: 77, 13: 74, 21: 79, 24: 77, 29: 72 };

function noise(ctx: AudioContext, seconds: number, shape: (t: number) => number, channels = 1) {
  const buffer = ctx.createBuffer(channels, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * shape(i / data.length);
  }
  return buffer;
}

// Call it from a click: browsers only let sound start there.
export function startDemo(): Demo {
  const ctx = new AudioContext();
  void ctx.resume();

  const gain = (value: number, to: AudioNode) => {
    const node = ctx.createGain();
    node.gain.value = value;
    node.connect(to);
    return node;
  };

  // MAIN, with a limiter to keep the browser's output clean
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.ratio.value = 12;
  limiter.connect(ctx.destination);
  const main = gain(0.8, limiter);

  // SEND A: a dotted eighth delay that gets darker with each repeat
  const returnA = gain(0, main);
  const delay = ctx.createDelay(1);
  delay.delayTime.value = STEP * 3;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 2600;
  delay.connect(tone);
  tone.connect(gain(0.58, delay));
  tone.connect(returnA);

  // SEND B: a reverb with a 2.6 s tail
  const returnB = gain(0, main);
  const reverb = ctx.createConvolver();
  reverb.buffer = noise(ctx, 2.6, t => (1 - t) ** 3.2, 2);
  reverb.connect(gain(2.2, returnB));   // a wet reverb is quiet: its module's own output level

  const channels = MIX.vol.map((vol, i) => {
    const channel = gain(vol, main);
    channel.connect(gain(MIX.a[i], delay));
    channel.connect(gain(MIX.b[i], reverb));
    return channel;
  });
  const [drums, bass, chords, lead] = channels;

  const hiss = noise(ctx, 0.3, () => 1);

  function envelope(at: number, peak: number, attack: number, length: number, to: AudioNode) {
    const env = gain(0, to);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(peak, at + attack);
    env.gain.exponentialRampToValueAtTime(0.0008, at + length);
    return env;
  }

  function note(type: OscillatorType, frequency: number, at: number, length: number, to: AudioNode, detune = 0) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, at);
    osc.detune.value = detune;
    osc.connect(to);
    osc.start(at);
    osc.stop(at + length);
    return osc;
  }

  function burst(at: number, length: number, peak: number, type: BiquadFilterType, frequency: number) {
    const source = ctx.createBufferSource();
    source.buffer = hiss;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    source.connect(filter);
    filter.connect(envelope(at, peak, 0.001, length, drums));
    source.start(at);
    source.stop(at + length);
  }

  function playStep(step: number, at: number) {
    if (KICK.includes(step)) {
      note('sine', 150, at, 0.32, envelope(at, 0.9, 0.002, 0.3, drums)).frequency.exponentialRampToValueAtTime(46, at + 0.09);
    }
    if (CLAP.includes(step)) burst(at, 0.16, 0.5, 'bandpass', 1700);
    if (step % 2 === 0) burst(at, 0.045, step % 4 === 2 ? 0.24 : 0.1, 'highpass', 8000);

    if (step in BASS) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 6;
      filter.frequency.setValueAtTime(900, at);
      filter.frequency.exponentialRampToValueAtTime(160, at + 0.22);
      filter.connect(envelope(at, 0.5, 0.004, 0.34, bass));
      note('sawtooth', hz(BASS[step]), at, 0.36, filter);
    }
    if (step in CHORDS) {
      const env = envelope(at, 0.17, 0.012, 0.7, chords);
      for (const n of CHORDS[step]) {
        note('triangle', hz(n), at, 0.72, env, -5);
        note('triangle', hz(n), at, 0.72, env, 6);
      }
    }
    if (step in LEAD) {
      note('square', hz(LEAD[step]), at, 0.2, envelope(at, 0.13, 0.003, 0.18, lead));
      note('sine', hz(LEAD[step]), at, 0.26, envelope(at, 0.3, 0.003, 0.24, lead));
    }
  }

  // Notes are booked a little ahead, so a busy page does not make them late
  let step = 0;
  let next = ctx.currentTime + 0.06;
  const book = () => {
    // after a stall (a slept laptop) go on from now instead of catching up
    if (next < ctx.currentTime) next = ctx.currentTime + 0.02;
    while (next < ctx.currentTime + 0.2) {
      playStep(step, next);
      step = (step + 1) % STEPS;
      next += STEP;
    }
  };
  book();
  const timer = setInterval(book, 50);
  const returns = { a: returnA, b: returnB };
  const level = 0.95;
  let stopped = false;

  return {
    setReturn(loop, open) {
      if (!stopped) returns[loop].gain.setTargetAtTime(open ? level : 0, ctx.currentTime, 0.04);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      main.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      setTimeout(() => void ctx.close(), 150);
    },
  };
}
