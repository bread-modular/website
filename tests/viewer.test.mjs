// The 3D viewer of MCC: its printed panel and callouts against the hardware data.
//   node --test tests/viewer.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { VIEWER_MODULES } from '../app/modules/viewer/modules.ts';
import { PANEL_ART } from '../lib/euro/panel-art.ts';

const file = path => fileURLToPath(new URL(`../${path}`, import.meta.url));
const mcc = VIEWER_MODULES.mcc;
const { width, holes, labels } = JSON.parse(readFileSync(file('lib/euro/panels.json'), 'utf8')).mcc;

function readGlb(path) {
  const data = readFileSync(path);
  const length = data.readUInt32LE(12);
  return { json: JSON.parse(data.subarray(20, 20 + length)), bin: data.subarray(28 + length) };
}

// Points of a node in panel millimetres
async function points({ json, bin }, name) {
  await MeshoptDecoder.ready;
  const node = json.nodes.find(n => n.name === name);
  return json.meshes[node.mesh].primitives.flatMap(primitive => {
    const accessor = json.accessors[primitive.attributes.POSITION];
    const { extensions: { EXT_meshopt_compression: view } } = json.bufferViews[accessor.bufferView];
    const out = new Uint8Array(view.count * view.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, view.count, view.byteStride, bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), view.mode, view.filter);
    const values = new Int16Array(out.buffer);
    return Array.from({ length: accessor.count }, (_, i) => [0, 1, 2].map(k => (
      Math.max(-1, values[(i * view.byteStride + (accessor.byteOffset ?? 0)) / 2 + k] / 32767) * node.scale[k] + node.translation[k]
    )));
  });
}

test('every layer, picture and panel of the viewer exists', () => {
  for (const viewer of Object.values(VIEWER_MODULES)) {
    const names = readGlb(file(`public${viewer.model}`)).json.nodes.map(node => node.name);
    for (const layer of Object.keys(viewer.layers)) assert.ok(names.includes(layer), `${viewer.name}: ${layer}`);
    for (const { layer } of viewer.callouts ?? []) assert.ok(viewer.layers[layer], `${viewer.name}: ${layer}`);
    for (const poster of [viewer.poster, viewer.explodedPoster]) {
      assert.ok(existsSync(file(`public${poster}`)), poster);
    }
  }
});

test('the only panel is the 2 mm print, with every hole and nothing on it', async () => {
  const glb = readGlb(file('public/module-viewer/mcc.glb'));
  assert.deepEqual(glb.json.nodes.map(node => node.name).filter(Boolean).sort(), ['carrier', 'knobs', 'nuts', 'panel']);
  assert.deepEqual(Object.keys(mcc.layers).sort(), ['carrier', 'knobs', 'nuts', 'panel']);
  const blank = await points(glb, 'panel');
  const range = (list, k) => [Math.min(...list.map(p => p[k])), Math.max(...list.map(p => p[k]))];
  const near = (actual, expected) => actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 0.01, `${actual} is not ${expected}`));
  near(range(blank, 0), [0, width]);
  near(range(blank, 1), [-128.5, 0]);
  near(range(blank, 2), [-1.6, 0.4]);
  near([range(await points(glb, 'nuts'), 2)[0]], [0.4]);   // on its front

  // Matt black all over: no picture on it, one dark colour
  const { primitives } = glb.json.meshes[glb.json.nodes.find(n => n.name === 'panel').mesh];
  assert.equal(primitives.length, 1);
  const material = glb.json.materials[primitives[0].material];
  const { baseColorTexture, metallicFactor, roughnessFactor } = material.pbrMetallicRoughness;
  assert.equal(baseColorTexture, undefined);
  assert.equal(metallicFactor, 0);
  assert.ok(roughnessFactor > 0.7);

  const radius = { screw: 1.6, jack: 3.1, pot: 3.6, led: 1.6, button: 2.1 };
  const inner = blank.filter(([x, y]) => x > 0.01 && x < width - 0.01 && y < -0.01 && y > -128.49);
  for (const { kind, x, y } of holes) {
    const rim = inner.filter(p => Math.abs(Math.hypot(p[0] - x, p[1] + y) - radius[kind]) < 0.03);
    assert.ok(rim.length > 20, `${kind} at ${x}, ${y}`);
  }
  // And nothing else: no lettering
  assert.ok(inner.every(p => holes.some(({ kind, x, y }) => Math.abs(Math.hypot(p[0] - x, p[1] + y) - radius[kind]) < 0.03)));
});

test('the callouts point at their controls', () => {
  const hole = id => holes.find(h => h.id === id);
  const targets = { 'midi-in': 'j1', 'midi-out': 'j2', 'knob-1': 'p1', 'knob-2': 'p2', 'knob-3': 'p3', 'knob-4': 'p4', bank: 'b1' };
  assert.deepEqual(mcc.callouts.map(({ id }) => id).sort(), Object.keys(targets).sort());
  for (const { id, near } of mcc.callouts) {
    const { x, y } = hole(targets[id]);
    assert.ok(Math.hypot(near[0] - x, near[1] - y) < 8, id);
  }
  assert.deepEqual(mcc.callouts.filter(c => c.outward).map(c => c.id), ['midi-out']);
});

test('the banks send the CCs of the stock firmware', () => {
  const knobs = mcc.callouts.filter(c => c.knob !== undefined).map(c => c.knob);
  assert.deepEqual(mcc.banks.map(({ name, first }) => [name, ...knobs.map(knob => first + knob)]), [
    ['A', 20, 21, 22, 23],
    ['B', 27, 28, 29, 30],
    ['C', 85, 86, 87, 88],
  ]);
  assert.deepEqual(mcc.banks.map(({ led }) => led.slice(0, 2)), holes.filter(h => h.kind === 'led').map(h => [h.x, h.y]));
});

test('the case configurator draws MCC without lettering or lines', () => {
  assert.deepEqual(labels, []);
  assert.equal(PANEL_ART.mcc, undefined);
});
