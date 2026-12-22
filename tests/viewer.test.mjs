// The 3D viewer of the modules: panels, controls and callouts against the hardware data.
//   node --test tests/viewer.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { VIEWER_MODULES } from '../app/modules/viewer/modules.ts';
import { moduleModel, moduleSocialImage } from '../lib/euro/module-assets.ts';
import { PANEL_ART } from '../lib/euro/panel-art.ts';

const file = path => fileURLToPath(new URL(`../${path}`, import.meta.url));
const mcc = VIEWER_MODULES.mcc;
const power = VIEWER_MODULES['usb-power-15w'];
const PANELS = JSON.parse(readFileSync(file('lib/euro/panels.json'), 'utf8'));
const { width, holes, labels } = PANELS.mcc;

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
  for (const [slug, viewer] of Object.entries(VIEWER_MODULES)) {
    assert.equal(viewer.model, moduleModel(slug));
    const names = readGlb(file(`public${viewer.model}`)).json.nodes.map(node => node.name);
    for (const layer of Object.keys(viewer.layers)) assert.ok(names.includes(layer), `${viewer.name}: ${layer}`);
    for (const { layer } of viewer.callouts ?? []) assert.ok(viewer.layers[layer], `${viewer.name}: ${layer}`);
    for (const poster of [viewer.poster, viewer.explodedPoster, moduleSocialImage(slug)]) {
      assert.ok(existsSync(file(`public${poster}`)), poster);
    }
  }
});

test('the only panel is the 2 mm print, with every hole and nothing on it', async () => {
  const glb = readGlb(file(`public${mcc.model}`));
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

// Panel holes H5 and H6, and the depths in docs/assembly-geometry.json of the hardware
const LED = { x: 6.1, y: 43, radius: 1.5, tip: 0.2 };
const RETRY = { x: 5.8, y: 49.5, radius: 1, tip: -2.05 };

test('USB Power has its LED in the upper hole and the recessed retry button in the lower one', async () => {
  const board = await points(readGlb(file(`public${power.model}`)), 'board');
  for (const { x, y, radius, tip } of [LED, RETRY]) {
    // Nothing else on the board comes this close to the panel there
    const front = board.filter(p => Math.hypot(p[0] - x, p[1] + y) < radius + 0.05 && p[2] > -2.6);
    assert.ok(front.length > 20, `nothing in the hole at ${x}, ${y}`);
    assert.ok(Math.abs(Math.max(...front.map(p => p[2])) - tip) < 0.03, `depth at ${y}: ${Math.max(...front.map(p => p[2]))}`);
    for (const k of [0, 1]) {
      const values = front.map(p => p[k]), middle = (Math.min(...values) + Math.max(...values)) / 2;
      assert.ok(Math.abs(middle - [x, -y][k]) < 0.05, `centre at ${y}: ${middle}`);
    }
  }
  assert.deepEqual(PANELS.power.holes.filter(h => h.kind === 'led').map(h => [h.x, h.y]), [[LED.x, LED.y]]);
  assert.deepEqual(PANELS.power.holes.filter(h => h.kind === 'button').map(h => [h.x, h.y, h.recessed]), [[RETRY.x, RETRY.y, true]]);
});

test('the USB Power callouts name the LED and the retry button, and claim nothing about the LED', () => {
  assert.deepEqual(power.callouts.map(({ id, name, layer }) => [id, name, layer]), [['led', 'LED', 'board'], ['retry', 'Retry', 'board']]);
  power.callouts.forEach(({ near, far }, i) => {
    const { x, y, radius } = [LED, RETRY][i];
    const at = far.map((v, k) => near[k] + (near[k] - v) * 0.15);   // a little further along the arrow
    assert.ok(Math.hypot(at[0] - x, at[1] - y) < radius, near.join());
    assert.ok(near[2] > 0, 'in front of the panel');
  });
  assert.equal(power.callouts[0].detail, undefined);
  assert.equal(power.banks, undefined);
});
