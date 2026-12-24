// Browser-side Web Audio preview player for the user's rendered edited WAV buffer.
// Never loads or synthesizes external audio; plays strictly the rendered Float32 PCM buffer.

import { BOARD_SAMPLE_RATE } from './constants';

export class SamplePreviewPlayer {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private rafId: number | null = null;
  private playing = false;

  isPlaying(): boolean {
    return this.playing;
  }

  play(
    samples: Float32Array,
    callbacks: {
      onProgress?: (fraction: number) => void;
      onEnd?: () => void;
    } = {},
  ): void {
    this.stop();
    if (samples.length === 0) {
      callbacks.onEnd?.();
      return;
    }

    const AudioCtx =
      typeof window !== 'undefined'
        ? (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
        : undefined;
    if (!AudioCtx) {
      throw new Error('Web Audio API is not available in this browser.');
    }

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const buffer = this.ctx.createBuffer(1, samples.length, BOARD_SAMPLE_RATE);
    buffer.getChannelData(0).set(samples);

    const node = this.ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(this.ctx.destination);

    const durationSec = samples.length / BOARD_SAMPLE_RATE;
    const startTime = this.ctx.currentTime;
    this.source = node;
    this.playing = true;

    const tick = () => {
      if (!this.playing || !this.ctx) return;
      const elapsed = Math.max(0, this.ctx.currentTime - startTime);
      const frac = durationSec > 0 ? Math.min(1, elapsed / durationSec) : 1;
      callbacks.onProgress?.(frac);
      if (frac < 1 && this.playing) {
        this.rafId = requestAnimationFrame(tick);
      }
    };

    node.onended = () => {
      if (this.source !== node) return;
      this.playing = false;
      this.source = null;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      callbacks.onProgress?.(0);
      callbacks.onEnd?.();
    };

    node.start(0);
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(tick);
    }
  }

  stop(): void {
    this.playing = false;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.source) {
      const s = this.source;
      this.source = null;
      s.onended = null;
      try {
        s.stop();
      } catch {
        // Already stopped
      }
      try {
        s.disconnect();
      } catch {
        // Ignore
      }
    }
  }

  dispose(): void {
    this.stop();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}
