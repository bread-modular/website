/* eslint-disable @typescript-eslint/no-require-imports */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

// Stub CSS module imports so TSX components render cleanly in Node.
const Module = require('node:module');
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (typeof request === 'string' && request.endsWith('.module.css')) {
    return new Proxy({}, { get: (_, prop) => String(prop) });
  }
  return origLoad.call(this, request, parent, isMain);
};

const BUILD_DIR = process.env.SAMPLER_TEST_BUILD_DIR;
assert.ok(BUILD_DIR, 'SAMPLER_TEST_BUILD_DIR must be set (run via scripts/test-16bit-sampler.cjs)');

const base = join(BUILD_DIR, 'app/firmwares/apps/16bit-sampler');
const constants = require(join(base, 'constants.js'));
const wav = require(join(base, 'wav.js'));
const serial = require(join(base, 'serial.js'));
const SplitKeyboard = require(join(base, 'SplitKeyboard.js')).default;
const WaveformEditor = require(join(base, 'WaveformEditor.js')).default;
const MccFxPanel = require(join(base, 'MccFxPanel.js')).default;
const SamplerApp = require(join(base, 'index.js')).default;

// ---------------------------------------------------------------------------
// Synthetic WAV builders (pure math in memory, zero external audio)
// ---------------------------------------------------------------------------

function writeAscii(view, offset, str) {
  for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
}

function makeChunk(id, payloadBytes) {
  const pad = payloadBytes.byteLength & 1;
  const out = new Uint8Array(8 + payloadBytes.byteLength + pad);
  const view = new DataView(out.buffer);
  writeAscii(view, 0, id);
  view.setUint32(4, payloadBytes.byteLength, true);
  out.set(payloadBytes, 8);
  return out;
}

function concatBytes(parts) {
  const total = parts.reduce((acc, p) => acc + p.byteLength, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.byteLength;
  }
  return out;
}

function buildCustomWav({
  audioFormat = 1,
  channels = 1,
  sampleRate = 44100,
  bitsPerSample = 16,
  dataBytes,
  preChunks = [],
  postChunks = [],
  extensibleSubFormat = null,
}) {
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;

  let fmtPayload;
  if (audioFormat === 0xfffe && extensibleSubFormat != null) {
    fmtPayload = new Uint8Array(40);
    const fv = new DataView(fmtPayload.buffer);
    fv.setUint16(0, 0xfffe, true);
    fv.setUint16(2, channels, true);
    fv.setUint32(4, sampleRate, true);
    fv.setUint32(8, byteRate, true);
    fv.setUint16(12, blockAlign, true);
    fv.setUint16(14, bitsPerSample, true);
    fv.setUint16(16, 22, true); // cbSize
    fv.setUint16(18, bitsPerSample, true); // validBitsPerSample
    fv.setUint32(20, 0, true); // channelMask
    fv.setUint16(24, extensibleSubFormat, true);
    const tail = [0x00, 0x00, 0x10, 0x00, 0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71];
    for (let i = 0; i < tail.length; i++) fv.setUint8(28 + i, tail[i]);
  } else {
    fmtPayload = new Uint8Array(16);
    const fv = new DataView(fmtPayload.buffer);
    fv.setUint16(0, audioFormat, true);
    fv.setUint16(2, channels, true);
    fv.setUint32(4, sampleRate, true);
    fv.setUint32(8, byteRate, true);
    fv.setUint16(12, blockAlign, true);
    fv.setUint16(14, bitsPerSample, true);
  }

  const body = concatBytes([
    ...preChunks.map(([id, bytes]) => makeChunk(id, bytes)),
    makeChunk('fmt ', fmtPayload),
    makeChunk('data', dataBytes),
    ...postChunks.map(([id, bytes]) => makeChunk(id, bytes)),
  ]);

  const header = new Uint8Array(12);
  const hv = new DataView(header.buffer);
  writeAscii(hv, 0, 'RIFF');
  hv.setUint32(4, 4 + body.byteLength, true);
  writeAscii(hv, 8, 'WAVE');
  return concatBytes([header, body]);
}

function makePcm16MonoWav(samples, sampleRate = 44100) {
  const data = new Uint8Array(samples.length * 2);
  const dv = new DataView(data.buffer);
  for (let i = 0; i < samples.length; i++) dv.setInt16(i * 2, samples[i], true);
  return buildCustomWav({ sampleRate, channels: 1, bitsPerSample: 16, dataBytes: data });
}

// ---------------------------------------------------------------------------
// 1. WAV-only validation, mono mixdown, resampling, metadata stripping, DSP
// ---------------------------------------------------------------------------

test('Sampler constants enforce 6+6 split routing and compiled UF2 builds match checksums', () => {
  assert.equal(constants.SAMPLER_KEYS.length, 12);
  assert.deepEqual(
    constants.SAMPLER_KEYS.filter((k) => k.group === 'A').map((k) => k.id),
    [0, 1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    constants.SAMPLER_KEYS.filter((k) => k.group === 'B').map((k) => k.id),
    [6, 7, 8, 9, 10, 11],
  );
  assert.equal(constants.SAMPLER_KEYS[0].builtIn, true);
  assert.ok(constants.SAMPLER_KEYS.slice(1).every((k) => !k.builtIn));
  assert.equal(constants.MAX_UPLOAD_WAV_BYTES, 1_500_000);
  assert.equal(constants.MAX_TOTAL_PCM_BYTES, 6_291_456);

  const uf2Checks = [
    ['public/downloads/16bit-sampler/16bit-sampler-1.7.1-p.uf2', 374272, '069818f86d287d59708a40e9317fe57d288f4a11c4c912f4362a66a764b5f3ff'],
    ['public/downloads/16bit-sampler/16bit-sampler-1.7.1-d.uf2', 374272, 'a88bfc8e02ae2f72d1832f576aa93856eddae8b91ebb7b1b188f6347ffaf2188'],
    // Kept for fallback.
    ['public/downloads/16bit-sampler/16bit-sampler-1.7.0-p.uf2', 374784, '4e4a1fcdf78af2c74b1f26e2f0912924829ea9302dc3212f367dc31bbfb20eed'],
    ['public/downloads/16bit-sampler/16bit-sampler-1.7.0-d.uf2', 374272, '715f638d28f4613285b53dcaec74e844ff01a513585c5cdd18db69fcf708cb97'],
  ];
  for (const [relPath, expectedBytes, expectedSha] of uf2Checks) {
    const buf = readFileSync(relPath);
    assert.equal(buf.byteLength, expectedBytes, `${relPath} byte size`);
    const sha = createHash('sha256').update(buf).digest('hex');
    assert.equal(sha, expectedSha, `${relPath} sha256`);
  }
});

test('CRC32 matches IEEE 802.3 standard vector', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(wav.computeCrc32(bytes), 0xcbf43926);
});

test('WAV parser rejects non-WAV, compressed, corrupt, and empty files with clear errors', () => {
  // MP3 / ID3 header
  assert.throws(
    () => wav.decodeAndConvertWav(new TextEncoder().encode('ID3\x03\x00\x00\x00\x00\x00\x00hello world'), 'song.mp3'),
    (err) => err.code === 'NOT_WAV' && /WAV/i.test(err.message),
  );
  // OGG header
  assert.throws(
    () => wav.decodeAndConvertWav(new TextEncoder().encode('OggS\x00\x02\x00\x00\x00\x00\x00\x00\x00\x00'), 'clip.ogg'),
    (err) => err.code === 'NOT_WAV',
  );
  // Too small
  assert.throws(
    () => wav.decodeAndConvertWav(new Uint8Array([0x52, 0x49, 0x46, 0x46]), 'tiny.wav'),
    (err) => err.code === 'NOT_WAV',
  );
  // Compressed ADPCM WAV (format 0x0002)
  const adpcm = buildCustomWav({ audioFormat: 0x0002, dataBytes: new Uint8Array(64) });
  assert.throws(
    () => wav.decodeAndConvertWav(adpcm, 'adpcm.wav'),
    (err) => err.code === 'UNSUPPORTED_FORMAT' && /ADPCM/i.test(err.message),
  );
  // Empty data chunk
  const emptyWav = buildCustomWav({ dataBytes: new Uint8Array(0) });
  assert.throws(
    () => wav.decodeAndConvertWav(emptyWav, 'empty.wav'),
    (err) => err.code === 'EMPTY_AUDIO',
  );
});

test('Stereo 24-bit 48kHz WAV with metadata chunks converts to clean canonical 44-byte 44.1kHz mono PCM16', () => {
  const srcRate = 48000;
  const frames = 4800; // 0.1 s
  const data = new Uint8Array(frames * 2 * 3); // stereo 24-bit
  for (let i = 0; i < frames; i++) {
    // Left = +0.8, Right = -0.2 => mono average = +0.3
    const l = Math.round(0.8 * 8388607);
    const r = Math.round(-0.2 * 8388607);
    const p = i * 6;
    data[p] = l & 0xff;
    data[p + 1] = (l >> 8) & 0xff;
    data[p + 2] = (l >> 16) & 0xff;
    data[p + 3] = r & 0xff;
    data[p + 4] = (r >> 8) & 0xff;
    data[p + 5] = (r >> 16) & 0xff;
  }

  const dirtyWav = buildCustomWav({
    audioFormat: 1,
    channels: 2,
    sampleRate: srcRate,
    bitsPerSample: 24,
    dataBytes: data,
    preChunks: [['JUNK', new Uint8Array([1, 2, 3, 4, 5])]],
    postChunks: [
      ['LIST', new TextEncoder().encode('INFOINAM\x06\x00\x00\x00Title\x00')],
      ['id3 ', new TextEncoder().encode('SECRET_META')],
    ],
  });

  const decoded = wav.decodeAndConvertWav(dirtyWav, 'kick-stereo-48k.wav');
  assert.equal(decoded.originalChannels, 2);
  assert.equal(decoded.originalSampleRate, 48000);
  assert.equal(decoded.originalBitsPerSample, 24);
  assert.deepEqual(decoded.strippedChunks, ['JUNK', 'LIST', 'id3']);
  assert.equal(decoded.mono44k.length, 4410); // 0.1 s at 44.1 kHz

  // Mid-section should be steady ~+0.30 mono mixdown
  assert.ok(Math.abs(decoded.mono44k[2200] - 0.3) < 0.01, `expected ~0.3, got ${decoded.mono44k[2200]}`);

  const rendered = wav.renderEditedSample(decoded, wav.createDefaultEdit(decoded.durationSec));
  assert.equal(rendered.withinBoardLimit, true);
  assert.equal(rendered.trimmedSamples, 4410);
  assert.equal(rendered.wavByteLength, 44 + 4410 * 2);

  // Verify canonical 44-byte RIFF/WAVE header with zero metadata chunks
  const rv = new DataView(rendered.wavBytes.buffer, rendered.wavBytes.byteOffset, rendered.wavBytes.byteLength);
  const ascii = (off, len) => String.fromCharCode(...rendered.wavBytes.subarray(off, off + len));
  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(ascii(8, 4), 'WAVE');
  assert.equal(ascii(12, 4), 'fmt ');
  assert.equal(rv.getUint32(16, true), 16);
  assert.equal(rv.getUint16(20, true), 1); // PCM
  assert.equal(rv.getUint16(22, true), 1); // Mono
  assert.equal(rv.getUint32(24, true), 44100);
  assert.equal(rv.getUint16(34, true), 16); // 16-bit
  assert.equal(ascii(36, 4), 'data');
  assert.equal(rv.getUint32(40, true), 4410 * 2);

  // Ensure stripped metadata text never appears in rendered WAV
  const rawText = new TextDecoder('latin1').decode(rendered.wavBytes);
  assert.equal(rawText.includes('SECRET_META'), false);
  assert.equal(rawText.includes('LIST'), false);
  assert.equal(rawText.includes('JUNK'), false);
});

test('Supports 8-bit PCM, 32-bit IEEE float, and WAVE_FORMAT_EXTENSIBLE', () => {
  // 8-bit unsigned PCM (255 -> ~+0.992, 128 -> 0)
  const u8 = new Uint8Array([128, 255, 0, 128]);
  const d8 = wav.decodeAndConvertWav(buildCustomWav({ bitsPerSample: 8, dataBytes: u8 }), '8bit.wav');
  assert.equal(d8.mono44k.length, 4);
  assert.ok(Math.abs(d8.mono44k[0]) < 1e-6);
  assert.ok(d8.mono44k[1] > 0.98);
  assert.ok(d8.mono44k[2] < -0.99);

  // 32-bit IEEE float
  const f32 = new Uint8Array(16);
  const fv = new DataView(f32.buffer);
  fv.setFloat32(0, 0.5, true);
  fv.setFloat32(4, -0.5, true);
  fv.setFloat32(8, 1.5, true); // clamps to 1.0
  fv.setFloat32(12, -1.5, true); // clamps to -1.0
  const df = wav.decodeAndConvertWav(
    buildCustomWav({ audioFormat: 3, bitsPerSample: 32, dataBytes: f32 }),
    'f32.wav',
  );
  assert.ok(Math.abs(df.mono44k[0] - 0.5) < 1e-5);
  assert.equal(df.mono44k[2], 1);
  assert.equal(df.mono44k[3], -1);

  // WAVE_FORMAT_EXTENSIBLE wrapping IEEE float
  const dext = wav.decodeAndConvertWav(
    buildCustomWav({ audioFormat: 0xfffe, extensibleSubFormat: 3, bitsPerSample: 32, dataBytes: f32 }),
    'ext.wav',
  );
  assert.equal(dext.originalFormat, 'ieee-float');
  assert.ok(Math.abs(dext.mono44k[1] - -0.5) < 1e-5);
});

test('Waveform trimming and fade-in/out render exact edited samples for both preview and upload', () => {
  // 1.0 second constant +0.8 signal at 44.1 kHz, with first 0.25s = +0.2, middle 0.5s = +0.8, last 0.25s = -0.5
  const total = 44100;
  const samples = new Int16Array(total);
  for (let i = 0; i < total; i++) {
    if (i < 11025) samples[i] = Math.round(0.2 * 32767);
    else if (i < 33075) samples[i] = Math.round(0.8 * 32767);
    else samples[i] = Math.round(-0.5 * 32767);
  }
  const src = wav.decodeAndConvertWav(makePcm16MonoWav(samples), 'segments.wav');

  // Trim to middle 0.50 s [0.25, 0.75] with 50 ms fade-in and 50 ms fade-out
  const rendered = wav.renderEditedSample(src, {
    trimStartSec: 0.25,
    trimEndSec: 0.75,
    fadeInSec: 0.05,
    fadeOutSec: 0.05,
  });

  assert.equal(rendered.trimmedSamples, 22050);
  assert.equal(rendered.wavByteLength, 44 + 22050 * 2);

  const rv = new DataView(rendered.wavBytes.buffer, rendered.wavBytes.byteOffset, rendered.wavBytes.byteLength);
  // First and last sample must be strictly 0 due to fade-in and fade-out
  assert.equal(rv.getInt16(44, true), 0);
  assert.equal(rv.getInt16(44 + (22050 - 1) * 2, true), 0);

  // Midpoint sample must be full +0.8 amplitude (~26214)
  const midPcm = rv.getInt16(44 + 11025 * 2, true);
  assert.ok(Math.abs(midPcm - Math.round(0.8 * 32767)) <= 2, `midPcm=${midPcm}`);

  // Preview Float32 buffer matches exact quantized PCM16 samples in wavBytes 1:1
  assert.equal(rendered.previewFloat32.length, 22050);
  assert.equal(rendered.previewFloat32[0], 0);
  assert.equal(rendered.previewFloat32[22049], 0);
  assert.ok(Math.abs(rendered.previewFloat32[11025] - midPcm / 32768) < 1e-6);
});

test('Board per-slot (1.5 MB) and total (6 MiB) memory limits are enforced with replacement accounting', () => {
  // 18.0 s mono 44.1 kHz (> 17.006 s per-slot limit)
  const longMono = new Float32Array(44100 * 18);
  longMono.fill(0.25);
  const longSrc = {
    fileName: 'long.wav',
    originalBytes: longMono.length * 2 + 44,
    originalSampleRate: 44100,
    originalChannels: 1,
    originalBitsPerSample: 16,
    originalFormat: 'pcm',
    originalFrameCount: longMono.length,
    originalDurationSec: 18,
    strippedChunks: [],
    mono44k: longMono,
    durationSec: 18,
  };

  // Untrimmed 18 s must be rejected
  const overSlot = wav.renderEditedSample(longSrc, { trimStartSec: 0, trimEndSec: 18, fadeInSec: 0, fadeOutSec: 0 });
  assert.equal(overSlot.withinBoardLimit, false);
  assert.match(overSlot.limitError, /per-slot limit/i);
  assert.throws(() => wav.buildUploadPayload(overSlot), (e) => e.code === 'EXCEEDS_BOARD_LIMIT');

  // Trimmed to 10.0 s fits per-slot limit (882 KB)
  const okSlot = wav.renderEditedSample(longSrc, { trimStartSec: 0, trimEndSec: 10, fadeInSec: 0, fadeOutSec: 0 });
  assert.equal(okSlot.withinBoardLimit, true);

  // If board already uses 5.8 MiB on OTHER slots, adding 882 KB exceeds 6 MiB total
  const overTotal = wav.renderEditedSample(
    longSrc,
    { trimStartSec: 0, trimEndSec: 10, fadeInSec: 0, fadeOutSec: 0 },
    { budget: { existingSlotPcmBytes: 0, totalUsedPcmBytes: 5.8 * 1024 * 1024 } },
  );
  assert.equal(overTotal.withinBoardLimit, false);
  assert.match(overTotal.limitError, /slots 1–11/i);

  // Replacing an existing 1.0 MB slot when total is 5.8 MiB succeeds because old size is subtracted first
  const replaceOk = wav.renderEditedSample(
    longSrc,
    { trimStartSec: 0, trimEndSec: 10, fadeInSec: 0, fadeOutSec: 0 },
    { budget: { existingSlotPcmBytes: 1024 * 1024, totalUsedPcmBytes: 5.8 * 1024 * 1024 } },
  );
  assert.equal(replaceOk.withinBoardLimit, true);
});

// ---------------------------------------------------------------------------
// 2. Mocked Web Serial protocol tests (v2 contract + legacy fallback + faults)
// ---------------------------------------------------------------------------

test('Mocked Web Serial: handshake, split routing info, key triggers, MCC FX & live params, upload, delete', async () => {
  const port = new serial.DemoSamplerPort();
  const client = new serial.SamplerSerialClient({ chunkDelayMs: 0 });

  await client.connect(port);
  const info = await client.queryBoardInfo();
  assert.equal(info.device, '16bit');
  assert.equal(info.app, 'sampler');
  assert.equal(info.version, '1.7.1');
  assert.equal(info.routing, 'split');
  assert.equal(info.supportsV2, true);
  assert.deepEqual(info.supportedFx, ['noop', 'delay', 'metalverb', 'rumble', 'freqshift']);
  assert.deepEqual(info.fx, { fx1: 'noop', fx2: 'metalverb', fx3: 'noop' });
  assert.equal(info.maxUploadWavBytes, 1500000);
  assert.equal(info.maxTotalPcmBytes, 6291456);
  assert.equal(info.slotSamples.length, 12);
  assert.ok(info.slotSamples[0] > 0, 'Slot 0 built-in kick reports non-zero length');

  // Trigger keys on both Out 1 (Group A) and Out 2 (Group B)
  await client.playSample(0);
  await client.playSample(7);
  assert.deepEqual(port.playedSamples, [0, 7]);

  // Configure MCC FX slots (including Frequency Shifter) & live parameters
  const updatedFx = await client.setFx('fx1', 'rumble');
  assert.equal(updatedFx.fx1, 'rumble');
  assert.equal(updatedFx.fx2, 'metalverb');
  const updatedFx2 = await client.setFx('fx2', 'freqshift');
  assert.equal(updatedFx2.fx2, 'freqshift');
  assert.deepEqual(port.fxParams.fx2, [64, 64, 127, 0]);
  const updatedFx3 = await client.setFx('fx3', 'freqshift');
  assert.equal(updatedFx3.fx3, 'freqshift');
  assert.deepEqual(port.fxParams.fx3, [64, 64, 127, 0]);
  // Frequency Shifter uses zero PSRAM (all 3 slots non-PSRAM now -> 0 bytes before sample uploads)
  assert.equal(await client.queryPsramUsage(), 0);

  await client.setFxParam(1, 2, 110);
  assert.equal(port.fxParams.fx1[2], 110);
  await client.setFxParam(2, 0, 127);
  await client.setFxParam(2, 1, 96);
  await client.setFxParam(2, 2, 95);
  await client.setFxParam(2, 3, 64);
  assert.deepEqual(port.fxParams.fx2, [127, 96, 95, 64]);
  await client.setFxParam(3, 0, 0);
  assert.equal(port.fxParams.fx3[0], 0);

  // Reset FX restores defaults
  const resetFx = await client.resetFx();
  assert.deepEqual(resetFx, { fx1: 'noop', fx2: 'metalverb', fx3: 'noop' });

  // Prepare a stereo 48kHz WAV with metadata, trim it, apply fade, and upload ONLY final rendered bytes to slot 6 (F#, Out 2)
  const rawSamples = new Uint8Array(4800 * 4); // 0.1 s stereo 16-bit at 48 kHz
  const rv = new DataView(rawSamples.buffer);
  for (let i = 0; i < 4800; i++) {
    const val = Math.round(Math.sin((2 * Math.PI * 440 * i) / 48000) * 20000);
    rv.setInt16(i * 4, val, true);
    rv.setInt16(i * 4 + 2, val, true);
  }
  const sourceWav = buildCustomWav({
    channels: 2,
    sampleRate: 48000,
    bitsPerSample: 16,
    dataBytes: rawSamples,
    postChunks: [['LIST', new TextEncoder().encode('INFOICMTmetadata')]],
  });
  const decoded = wav.decodeAndConvertWav(sourceWav, 'snare.wav');
  const rendered = wav.renderEditedSample(decoded, {
    trimStartSec: 0.02,
    trimEndSec: 0.07,
    fadeInSec: 0.005,
    fadeOutSec: 0.005,
  });

  const progressEvents = [];
  const uploadResult = await client.uploadSample(6, rendered, (p) => progressEvents.push(p));
  assert.equal(uploadResult.slot, 6);
  assert.equal(uploadResult.samples, rendered.trimmedSamples);
  assert.equal(uploadResult.bytes, rendered.pcmByteLength);
  assert.ok(progressEvents.some((p) => p.phase === 'waiting-ready'));
  assert.ok(progressEvents.some((p) => p.phase === 'sending'));
  assert.equal(progressEvents[progressEvents.length - 1].phase, 'done');

  // Verify mock board received exact rendered PCM16 bytes (trimmed + faded, NOT original stereo 48kHz WAV)
  const storedPcm = port.uploadedSamples.get(6);
  assert.ok(storedPcm);
  assert.equal(storedPcm.byteLength, rendered.pcmByteLength);
  assert.deepEqual(storedPcm, rendered.wavBytes.subarray(44));

  // Verify get-samples reflects slot 6 and delete-sample removes it
  const afterUploadSamples = await client.querySamples();
  assert.equal(afterUploadSamples[6], rendered.trimmedSamples);
  await client.deleteSample(6);
  const afterDeleteSamples = await client.querySamples();
  assert.equal(afterDeleteSamples[6], 0);

  // Slot 0 (built-in kick) upload & delete are both rejected
  await assert.rejects(() => client.uploadSample(0, rendered), /built-in flash kick/i);
  await assert.rejects(() => client.deleteSample(0), /built-in flash kick/i);

  // Ping works
  assert.equal(await client.ping(), true);

  await client.disconnect();
  assert.equal(client.isConnected(), false);
});

test('Mocked Web Serial: rejects wrong firmware app and surfaces board upload errors cleanly', async () => {
  // Wrong app (polysynth)
  const wrongAppPort = new serial.DemoSamplerPort({ app: 'polysynth' });
  const c1 = new serial.SamplerSerialClient({ chunkDelayMs: 0, queryTimeoutMs: 500 });
  await c1.connect(wrongAppPort);
  await assert.rejects(() => c1.queryBoardInfo(), /polysynth/i);
  await c1.disconnect();

  // Board rejects upload with total_memory_exceeded
  const tinyBoard = new serial.DemoSamplerPort({ maxTotalPcmBytes: 200 });
  const c2 = new serial.SamplerSerialClient({ chunkDelayMs: 0 });
  await c2.connect(tinyBoard);
  const tinyWav = wav.decodeAndConvertWav(makePcm16MonoWav(new Int16Array(500).fill(1000)), 'hit.wav');
  // Render without client-side total budget so we test board-side ERR upload handling
  const rendered = wav.renderEditedSample(tinyWav, { trimStartSec: 0, trimEndSec: tinyWav.durationSec, fadeInSec: 0, fadeOutSec: 0 });
  await assert.rejects(
    () => c2.uploadSample(2, rendered),
    /total_memory_exceeded/i,
  );
  await c2.disconnect();
});

test('Mocked Web Serial: gracefully falls back on legacy firmware without get-sampler-info', async () => {
  // Minimal legacy port responding only to get-app, version, get-fx1..3
  let readCtrl = null;
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let buf = '';
  const legacyPort = {
    readable: null,
    writable: null,
    async open() {
      this.readable = new ReadableStream({ start(c) { readCtrl = c; } });
      this.writable = new WritableStream({
        write(chunk) {
          buf += dec.decode(chunk, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) !== -1) {
            const cmd = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            if (cmd === 'whoami') readCtrl.enqueue(enc.encode('::val::16bit::val::\n'));
            else if (cmd === 'get-app') readCtrl.enqueue(enc.encode('::val::sampler::val::\n'));
            else if (cmd === 'version') readCtrl.enqueue(enc.encode('::val::1.5.0::val::\n'));
            else if (cmd === 'get-fx1') readCtrl.enqueue(enc.encode('::val::delay::val::\n'));
            else if (cmd === 'get-fx2') readCtrl.enqueue(enc.encode('::val::metalverb::val::\n'));
            else if (cmd === 'get-fx3') readCtrl.enqueue(enc.encode('::val::rumble::val::\n'));
          }
        },
      });
    },
    async close() {
      try { readCtrl?.close(); } catch { /* ignore */ }
    },
  };

  const client = new serial.SamplerSerialClient({ queryTimeoutMs: 120 });
  await client.connect(legacyPort);
  const info = await client.queryBoardInfo();
  assert.equal(info.app, 'sampler');
  assert.equal(info.routing, 'legacy');
  assert.equal(info.supportsV2, false);
  assert.deepEqual(info.supportedFx, ['noop', 'delay', 'metalverb', 'rumble']);
  assert.equal(info.supportedFx.includes('freqshift'), false);
  assert.deepEqual(info.fx, { fx1: 'delay', fx2: 'metalverb', fx3: 'rumble' });
  await client.disconnect();
});

test('Frequency Shifter parameter mapping, deadzone, defaults, and v1.6.0 older-board compatibility', async () => {
  // Constants & exact v1.7.0 knob labels/ranges/defaults
  const def = constants.FX_DEFINITIONS.freqshift;
  assert.equal(def.id, 'freqshift');
  assert.equal(def.title, 'Frequency Shifter');
  assert.deepEqual(
    def.knobs.map((k) => [k.name, k.range, k.defaultCc]),
    [
      ['Shift', '-2000 – +2000 Hz', 64],
      ['Fine', '-20.0 – +20.0 Hz', 64],
      ['Wet/Dry', '0 – 100%', 127],
      ['Feedback', '0 – 100%', 0],
    ],
  );
  assert.deepEqual(constants.defaultParamsForFx('freqshift'), [64, 64, 127, 0]);

  // Bipolar center deadzone covers CC 62..65 -> exact 0.0 Hz
  for (const cc of [62, 63, 64, 65]) {
    assert.equal(constants.freqShiftBipolarUnit(cc), 0, `CC ${cc} must be in deadzone`);
    assert.equal(constants.freqShiftCoarseHz(cc), 0);
    assert.equal(constants.freqShiftFineHz(cc), 0);
    assert.equal(constants.formatFreqShiftCoarseHz(cc), '0.0 Hz');
    assert.equal(constants.formatFreqShiftFineHz(cc), '0.0 Hz');
  }
  assert.ok(constants.freqShiftBipolarUnit(61) < 0);
  assert.ok(constants.freqShiftBipolarUnit(66) > 0);

  // Extremes & total shift bounds (-2020..+2020 Hz)
  assert.equal(constants.freqShiftCoarseHz(0), -2000);
  assert.equal(constants.freqShiftCoarseHz(127), 2000);
  assert.equal(constants.freqShiftFineHz(0), -20);
  assert.equal(constants.freqShiftFineHz(127), 20);
  assert.equal(constants.freqShiftTotalHz(0, 0), -2020);
  assert.equal(constants.freqShiftTotalHz(127, 127), 2020);
  assert.equal(constants.formatFreqShiftCoarseHz(0), '-2000 Hz');
  assert.equal(constants.formatFreqShiftCoarseHz(127), '+2000 Hz');
  assert.equal(constants.formatFreqShiftFineHz(0), '-20.0 Hz');
  assert.equal(constants.formatFreqShiftFineHz(127), '+20.0 Hz');
  assert.equal(constants.formatFreqShiftTotalHz(127, 127), '+2020 Hz');
  assert.equal(constants.formatFreqShiftTotalHz(64, 64), '0.0 Hz');
  assert.equal(constants.formatPercentCc(0), '0%');
  assert.equal(constants.formatPercentCc(127), '100%');
  // Small shifts (< 10 Hz) show 1 decimal, >= 10 Hz show integer
  assert.match(constants.formatFreqShiftCoarseHz(68), /^\+\d+\.\d Hz$/);
  assert.match(constants.formatFreqShiftCoarseHz(75), /^\+\d+ Hz$/);

  // Simulated v1.6.0 board (omits supported_fx and rejects freqshift without mutating slot)
  const v160Port = new serial.DemoSamplerPort({
    version: '1.6.0',
    supportedFx: constants.LEGACY_FX_OPTIONS,
    omitSupportedFx: true,
  });
  const client = new serial.SamplerSerialClient({ chunkDelayMs: 0 });
  await client.connect(v160Port);
  const info = await client.queryBoardInfo();
  assert.equal(info.version, '1.6.0');
  assert.equal(info.routing, 'split');
  assert.equal(info.supportsV2, true);
  assert.deepEqual(info.supportedFx, ['noop', 'delay', 'metalverb', 'rumble']);
  assert.equal(info.supportedFx.includes('freqshift'), false);

  // Attempting to set freqshift on v1.6.0 board rejects cleanly & preserves existing slot FX
  await assert.rejects(() => client.setFx('fx2', 'freqshift'), /rejected "freqshift"/i);
  assert.equal(v160Port.fx.fx2, 'metalverb');

  // Legacy FX still work normally on v1.6.0
  const okLegacy = await client.setFx('fx1', 'rumble');
  assert.equal(okLegacy.fx1, 'rumble');
  await client.disconnect();
});

// ---------------------------------------------------------------------------
// 3. UI markup & split workflow assertions
// ---------------------------------------------------------------------------

test('UI components render split 6+6 keyboard, Out 1 filtered / Out 2 unfiltered routing, MCC banks, and editor', () => {
  const kbHtml = renderToStaticMarkup(
    React.createElement(SplitKeyboard, {
      selectedKey: 1,
      onSelectKey: () => {},
      slotStates: { 2: { hasStagedFile: true, uploaded: true, boardSamples: 4410, fileName: 'kick.wav' } },
      connected: true,
    }),
  );
  // First 6 keys (0..5) must be Group A, second 6 keys (6..11) must be Group B
  for (let i = 0; i < 6; i++) {
    assert.ok(kbHtml.includes(`data-key-id="${i}" data-group="A"`), `Key ${i} should be Group A`);
  }
  for (let i = 6; i < 12; i++) {
    assert.ok(kbHtml.includes(`data-key-id="${i}" data-group="B"`), `Key ${i} should be Group B`);
  }
  assert.ok(kbHtml.includes('C–F, filtered'));
  assert.ok(kbHtml.includes('F#–B, unfiltered'));
  assert.ok(kbHtml.includes('>Kick<'));
  assert.ok(kbHtml.includes('>Sent<'));

  const fxHtml = renderToStaticMarkup(
    React.createElement(MccFxPanel, {
      fxState: { fx1: 'rumble', fx2: 'freqshift', fx3: 'delay' },
      fxParams: { fx1: [64, 48, 72, 0], fx2: [64, 64, 127, 0], fx3: [64, 48, 56, 0] },
      supportedFx: constants.FX_OPTIONS,
      busySlot: null,
      connected: true,
      supportsLiveParams: true,
      onChangeFx: () => {},
      onChangeFxParam: () => {},
      onResetFx: () => {},
    }),
  );
  // Strictly uses the 3 existing FX slots (FX 1, FX 2, FX 3) — no extra panel or slot
  assert.equal((fxHtml.match(/data-fx-slot="/g) || []).length, 3);
  // Settings start closed behind each effect's selector
  assert.equal((fxHtml.match(/aria-expanded="false" aria-controls=/g) || []).length, 3);
  assert.ok(fxHtml.includes('Out 1 (OUT L)'));
  assert.ok(fxHtml.includes('Out 2 (OUT R)'));
  assert.ok(fxHtml.includes('P1–P4 filter and drive are bypassed'));
  assert.ok(fxHtml.includes('MCC bank A'));
  assert.ok(fxHtml.includes('MCC bank B'));
  assert.ok(fxHtml.includes('MCC bank C'));
  assert.ok(fxHtml.includes('CC 20'));
  assert.ok(fxHtml.includes('CC 27'));
  assert.ok(fxHtml.includes('CC 85'));
  assert.ok(fxHtml.includes('Reset FX'));
  assert.ok(fxHtml.includes('>Frequency Shifter<'));
  assert.ok(fxHtml.includes('>Shift<'));
  assert.ok(fxHtml.includes('>Fine<'));
  assert.ok(fxHtml.includes('>Wet/Dry<'));
  assert.ok(fxHtml.includes('>Feedback<'));
  assert.ok(fxHtml.includes('Total 0.0 Hz'));
  assert.ok(fxHtml.includes('100%'));

  // Older board (v1.6.0 / legacy): freqshift option is disabled with v1.7.0 hint
  const legacyFxHtml = renderToStaticMarkup(
    React.createElement(MccFxPanel, {
      fxState: { fx1: 'noop', fx2: 'metalverb', fx3: 'noop' },
      fxParams: { fx1: [0, 0, 0, 0], fx2: [24, 64, 40, 32], fx3: [0, 0, 0, 0] },
      supportedFx: constants.LEGACY_FX_OPTIONS,
      busySlot: null,
      connected: true,
      supportsLiveParams: true,
      onChangeFx: () => {},
      onChangeFxParam: () => {},
      onResetFx: () => {},
    }),
  );
  assert.match(legacyFxHtml, /<option[^>]*value="freqshift"[^>]*disabled/);
  assert.ok(legacyFxHtml.includes('requires v1.7.0'));

  // WaveformEditor renders trim/fade controls and board limit info
  const src = wav.decodeAndConvertWav(makePcm16MonoWav(new Int16Array(4410).fill(12000)), 'hat.wav');
  const edit = wav.createDefaultEdit(src.durationSec);
  const rendered = wav.renderEditedSample(src, edit);
  const edHtml = renderToStaticMarkup(
    React.createElement(WaveformEditor, {
      source: src,
      edit,
      rendered,
      group: 'B',
      isPlaying: false,
      playheadFraction: 0,
      onChangeEdit: () => {},
      onPreviewToggle: () => {},
    }),
  );
  assert.ok(edHtml.includes('▶ Preview'));
  assert.ok(edHtml.includes('Trim Start'));
  assert.ok(edHtml.includes('Trim End'));
  assert.ok(edHtml.includes('Fade In'));
  assert.ok(edHtml.includes('Fade Out'));
  assert.ok(edHtml.includes('44.1 kHz · 16-bit Mono PCM'));

  // Full SamplerApp shell renders cleanly without crashing on server/initial render
  const appHtml = renderToStaticMarkup(React.createElement(SamplerApp));
  assert.ok(appHtml.includes('12-key split sampler keyboard'));
  assert.ok(appHtml.includes('>Effects<'));
  assert.ok(appHtml.includes('Connect'));
  assert.ok(appHtml.includes('Demo'));
  assert.ok(appHtml.includes('accept=".wav,audio/wav,audio/x-wav"'));
});
