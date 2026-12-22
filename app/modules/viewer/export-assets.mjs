// Writes the models in public/module-viewer from the KiCad boards of the hardware
// repo: board outlines and holes, copper / solder mask / silkscreen textures
// and the 3D models of the fitted parts. Units are mm; the origin is the upper
// left corner of the panel front, x right, y up, z out of the panel.
//
//   npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4
//   node app/modules/viewer/export-assets.mjs <path to the hardware repo> [output directory] [slug ...]
//
// Needs kicad-cli 10 with the KiCad 3D library, and resvg. The hardware repo is
// only read. The file names come from lib/euro/module-assets.ts: give a changed
// model a new version there, with its pictures. Parts are CC-BY-SA-4.0 (with the KiCad design exception) or GPL-3
// models of the KiCad library, see public/module-viewer/ATTRIBUTION.md.

import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import * as THREE from 'three';
import { moduleModel } from '../../../lib/euro/module-assets.ts';

const [repo, outDir = 'public/module-viewer', ...only] = process.argv.slice(2);
if (!repo) {
  console.error('Usage: node export-assets.mjs <path to the hardware repo> [output directory] [slug ...]');
  process.exit(1);
}
const work = mkdtempSync(join(tmpdir(), 'module-viewer-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const PCB_T = 1.6;

// Parts whose footprints have no 3D model: the same package from the KiCad
// library where it exists, otherwise a body of (nearly) the same size.
const QFN20 = 'Package_DFN_QFN.3dshapes/Texas_RGW0020A_VQFN-20-1EP_5x5mm_P0.65mm_EP3.15x3.15mm.step';
const STAND_INS = {
  'usb-power': {
    U12: [QFN20], U13: [QFN20],
    U14: ['Package_DFN_QFN.3dshapes/WQFN-16-1EP_3x3mm_P0.5mm_EP1.68x1.68mm.step'],
    L1: ['Inductor_SMD.3dshapes/L_Sunlord_MWSA1205S-220.step'],
    L4: ['Inductor_SMD.3dshapes/L_Sunlord_MWSA1004S.step'],
    L5: ['Inductor_SMD.3dshapes/L_Sunlord_MWSA1004S.step'],
    J1: ['Connector_USB.3dshapes/USB_C_Receptacle_GCT_USB4105-xx-A_16P_TopMnt_Horizontal.step', 3.67],
  },
  'multi-mix': {
    SW1: ['Button_Switch_SMD.3dshapes/SW_SPST_B3U-1000P.step'],
    SW2: ['Button_Switch_SMD.3dshapes/SW_SPST_B3U-1000P.step'],
  },
};

// Shown although the board files mark them as not fitted: the LED has its place
// and its hole in the panel, and the KiCad model is right for both
const SHOWN = { 'usb-power': ['D10'] };

const matrix = (...rows) => new THREE.Matrix4().set(...rows, 0, 0, 0, 1);
// From the KiCad export (x = sheet x, y = up from the back copper, z = sheet y)
const facing = (sheetX, sheetY, back) => matrix(1, 0, 0, -sheetX, 0, 0, -1, sheetY, 0, 1, 0, back);

const PRODUCTS = {
  'usb-power-15w': {
    folder: 'usb-power',
    boards: [
      { layer: 'panel', file: 'panels/front-pcb/usb-power-panel', px: 22, mask: 'black', copper: 'silver', place: facing(50, 30, -PCB_T) },
      // Stands on edge behind the panel, its parts side to the right
      { layer: 'board', file: 'hardware/usb-power', px: 20, mask: 'green', copper: 'silver', place: matrix(0, 1, 0, 2.5, -1, 0, 0, 35.75, 0, 0, 1, -104.275) },
    ],
    extras: usbPowerExtras,
  },
  'multi-mix': {
    folder: 'multi-mix',
    boards: [
      { layer: 'panel', file: 'panels/front-pcb/multi-mix-panel', px: 16, mask: 'black', copper: 'silver', place: facing(100, 50, -PCB_T) },
      // One pair of pin strips joins the two boards: the carrier has it
      { layer: 'mcu', file: 'hardware/multi-mix-mcu', px: 24, mask: 'green', copper: 'silver', place: facing(100, 50, -11.6 + 2.5), skip: ['J112', 'J113'] },
      { layer: 'carrier', file: 'hardware/multi-mix', px: 16, mask: 'green', copper: 'silver', place: facing(100, 50, -11.6 - PCB_T) },
    ],
    extras: multiMixExtras,
  },
  'mcc': {
    folder: 'mcc',
    boards: [   // its panel is a print, see mccExtras
      { layer: 'carrier', file: 'hardware/mcc', px: 24, mask: 'green', copper: 'silver', place: facing(100, 50, -11.6 - PCB_T) },
    ],
    extras: mccExtras,
  },
};
const unknown = only.filter(slug => !PRODUCTS[slug]);
if (unknown.length) {
  console.error(`Unknown module: ${unknown.join(', ')}. Choose from ${Object.keys(PRODUCTS).join(', ')}`);
  process.exit(1);
}

const MASK = { green: { base: [9, 62, 38], copper: [20, 92, 56] }, black: { base: [17, 17, 18], copper: [24, 24, 25] } };
const COPPER = { silver: [206, 208, 210] };
const SILK = [238, 238, 232];

// ---- KiCad ----

const kicad = (...args) => execFileSync('kicad-cli', ['pcb', 'export', ...args], { stdio: 'pipe' });

function prepareBoard(folder, text) {
  const models = STAND_INS[folder] ?? {};
  return text.split(/^(?=\t\(footprint )/m).map(source => {
    const ref = source.match(/"Reference" "([^"]+)"/)?.[1];
    const model = models[ref];
    const part = SHOWN[folder]?.includes(ref) ? source.replace(/^(\t\t\(attr [^)]*?) dnp\b/m, '$1') : source;
    if (!model || part.includes('(model ')) return part;
    const end = part.indexOf('\n\t)');
    return `${part.slice(0, end)}\n\t\t(model "\${KICAD10_3DMODEL_DIR}/${model[0]}" (offset (xyz 0 ${model[1] ?? 0} 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0)))${part.slice(end)}`;
  }).join('');
}

// ---- Geometry: triangle soup per material class, colours on the vertices ----

class Bucket {
  position = []; normal = []; color = []; index = [];
  add(position, normal, index, color, transform) {
    const base = this.position.length / 3;
    const v = new THREE.Vector3();
    const normals = new THREE.Matrix3().getNormalMatrix(transform);
    for (let i = 0; i < position.length; i += 3) {
      this.position.push(...v.fromArray(position, i).applyMatrix4(transform));
      this.normal.push(...v.fromArray(normal, i).applyMatrix3(normals).normalize());
      this.color.push(...color);
    }
    for (const i of index) this.index.push(base + i);
  }
}
const newLayer = () => ({ metal: new Bucket(), plastic: new Bucket() });

const PLASTIC = { black: [0.012, 0.012, 0.013], white: [0.58, 0.565, 0.52], button: [0.72, 0.71, 0.68], steelBlack: [0.02, 0.02, 0.023] };
const STEEL = [0.62, 0.63, 0.65];
const LED_RED = [0.42, 0.012, 0.01];
const LENS_RED = [0.55, 0.016, 0.013];   // behind a hole it gets less light
const PRINT_BLACK = [0.012, 0.012, 0.013];

// The STEP colours come without a finish: tell metal and plastic apart
function classify([r, g, b]) {
  if (r > 0.4 && g < 0.1) return ['plastic', LED_RED];
  if (r > 0.5 && b < 0.3) return ['metal', [0.83, 0.6, 0.24]];                              // gold plated pins
  if (r > 0.5) return ['metal', r > 0.7 ? [0.8, 0.8, 0.78] : r > 0.62 ? [0.7, 0.7, 0.68] : [0.55, 0.56, 0.57]];
  if (r > 0.4) return ['plastic', [0.5, 0.48, 0.42]];                                        // pin 1 marks
  if (r > 0.1 && b < 0.05) return ['plastic', [0.2, 0.095, 0.05]];                           // ceramic capacitors
  if (r > 0.2) return ['metal', [0.45, 0.46, 0.47]];
  if (r > 0.1) return ['plastic', [0.03, 0.03, 0.033]];                                      // jack bodies
  return ['plastic', [0.014, 0.014, 0.0145]];
}

function simplify(position, normal, index, error) {
  // Join the vertices the STEP faces share, then drop the detail nobody can see
  const seen = new Map(), remap = [], p = [], n = [];
  for (let i = 0; i < position.length / 3; i++) {
    const key = [...position.slice(i * 3, i * 3 + 3).map(v => Math.round(v * 1000)), ...normal.slice(i * 3, i * 3 + 3).map(v => Math.round(v * 40))].join();
    if (!seen.has(key)) {
      seen.set(key, p.length / 3);
      p.push(...position.slice(i * 3, i * 3 + 3));
      n.push(...normal.slice(i * 3, i * 3 + 3));
    }
    remap.push(seen.get(key));
  }
  const welded = new Uint32Array(index.map(i => remap[i]));
  const [out] = MeshoptSimplifier.simplifyWithAttributes(welded, new Float32Array(p), 3, new Float32Array(n), 3, [0.03, 0.03, 0.03], null, 0, error, ['ErrorAbsolute', 'Prune']);
  return [p, n, out];
}

async function addParts(layer, file, place, skip = [], lenses = []) {
  const doc = await io.read(file);
  const mm = new THREE.Matrix4().makeScale(1000, 1000, 1000);
  doc.getRoot().listScenes()[0].traverse(node => {
    const mesh = node.getMesh();
    const ref = node.getParentNode()?.getName() ?? '';
    if (!mesh || skip.includes(ref)) return;
    // Resistors, capacitors and the insides of the connectors need no rounded corners
    const error = /^(R|C|FB|J)\d/.test(ref) ? 0.12 : 0.04;
    const byColor = new Map();
    for (const primitive of mesh.listPrimitives()) {
      if (primitive.getMode() !== 4) continue;
      const color = primitive.getMaterial()?.getBaseColorFactor() ?? [0.6, 0.6, 0.6];
      const key = color.join();
      const group = byColor.get(key) ?? { color, position: [], normal: [], index: [] };
      byColor.set(key, group);
      const base = group.position.length / 3;
      group.position.push(...Array.from(primitive.getAttribute('POSITION').getArray(), v => v * 1000));
      group.normal.push(...primitive.getAttribute('NORMAL').getArray());
      for (const i of primitive.getIndices().getArray()) group.index.push(base + i);
    }
    const world = new THREE.Matrix4().multiplyMatrices(place, mm).multiply(new THREE.Matrix4().fromArray(node.getWorldMatrix())).multiply(mm.clone().invert());
    for (const { color, position, normal, index } of byColor.values()) {
      let [finish, tint] = classify(color);
      if (lenses.includes(ref) && finish === 'plastic') tint = LENS_RED;
      layer[finish].add(...simplify(position, normal, index, error), tint, world);
    }
  });
}

function addGeometry(bucket, geometry, color, transform) {
  const index = geometry.index?.array ?? geometry.attributes.position.array.map((_, i) => i).slice(0, geometry.attributes.position.count);
  bucket.add(geometry.attributes.position.array, geometry.attributes.normal.array, index, color, transform);
}

const at = (x, y, z, turn = 0) => new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, -y, z).multiply(new THREE.Matrix4().makeRotationY(turn));

// Solid of revolution; repeat a point for a sharp edge
function lathe(points, segments) {
  const parts = [];
  let run = [];
  points.forEach(([r, y], i) => {
    if (i && points[i - 1][0] === r && points[i - 1][1] === y) { parts.push(run); run = []; }
    run.push(new THREE.Vector2(r, y));
  });
  parts.push(run);
  return parts.filter(p => p.length > 1).map(p => new THREE.LatheGeometry(p, segments));
}

function addLathe(bucket, points, color, transform, segments = 32) {
  for (const geometry of lathe(points, segments)) addGeometry(bucket, geometry, color, transform);
}

// M3 button head screw, head up
const addScrew = (layer, transform) => {
  addLathe(layer.metal, [[0, -6], [1.5, -6], [1.5, -6], [1.5, 0], [1.5, 0], [2.85, 0], [2.85, 0], [2.7, 0.75], [2.1, 1.35], [1.25, 1.65], [1.25, 1.65], [1.15, 0.5], [1.15, 0.5], [0, 0.5]], PLASTIC.steelBlack, transform, 28);
};

function readStl(file, error, crease = 0.5) {
  const data = readFileSync(file);
  const count = data.readUInt32LE(80);
  const position = new Float32Array(count * 9);
  for (let i = 0; i < count; i++) for (let k = 0; k < 9; k++) position[i * 9 + k] = data.readFloatLE(84 + i * 50 + 12 + k * 4);
  // Simplify the closed shell first, then find the edges again
  const seen = new Map(), points = [], index = [];
  for (let i = 0; i < position.length; i += 3) {
    const key = [position[i], position[i + 1], position[i + 2]].map(v => Math.round(v * 1000)).join();
    if (!seen.has(key)) { seen.set(key, points.length / 3); points.push(position[i], position[i + 1], position[i + 2]); }
    index.push(seen.get(key));
  }
  const [out] = MeshoptSimplifier.simplify(new Uint32Array(index), new Float32Array(points), 3, 0, error, ['ErrorAbsolute']);
  const p = Array.from(out, i => new THREE.Vector3().fromArray(points, i * 3));
  const face = [], around = new Map();
  for (let t = 0; t < p.length; t += 3) {
    const n = new THREE.Vector3().subVectors(p[t + 1], p[t]).cross(new THREE.Vector3().subVectors(p[t + 2], p[t]));
    face.push(n);
    for (let k = 0; k < 3; k++) around.set(out[t + k], [...(around.get(out[t + k]) ?? []), n]);
  }
  const normal = [];
  p.forEach((_, i) => {
    const own = face[Math.floor(i / 3)], sum = new THREE.Vector3();
    for (const n of around.get(out[i])) if (n.lengthSq() && own.angleTo(n) < crease) sum.add(n);
    normal.push(...sum.normalize());
  });
  return simplify(p.flatMap(v => [...v]), normal, p.map((_, i) => i), 0);
}

// The retry button, E-Switch TL3340AF160QG: a black body in a steel cover, with a
// white round actuator that ends behind the panel. It has no model anywhere, so
// this is its drawing (P021301), at the place docs/assembly-geometry.json gives
function addRetryButton(layer, { switch: part, carrier_X_mm: [, face] }) {
  const y = part.peg_row_YZ_mm[0], [front, rear] = part.body_Z_mm;
  const box = (bucket, color, [x0, x1], [y0, y1], [z0, z1]) => addGeometry(
    bucket, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), color,
    new THREE.Matrix4().makeTranslation(face + (x0 + x1) / 2, -(y + (y0 + y1) / 2), -(z0 + z1) / 2),
  );
  const height = part.body_height_mm, half = part.body_width_Y_mm / 2;
  box(layer.plastic, PLASTIC.black, [0.05, height - 0.04], [-2, 2], [front + 0.2, rear]);
  box(layer.metal, STEEL, [0.05, height], [-2, 2], [front, front + 0.2]);
  for (const side of [-1, 1]) {
    const flap = side < 0 ? [-half, -half + 0.2] : [half - 0.2, half];
    box(layer.metal, STEEL, [0.05, height - 0.75], side < 0 ? [-half, -2] : [2, half], [front, front + 0.2]);
    box(layer.metal, STEEL, [0, height - 0.75], flap, [front, front + 1.5]);
  }
  for (const [offset, width] of [[-1.18, 0.65], [0, 0.5], [1.18, 0.65]]) {
    box(layer.metal, STEEL, [0, 0.15], [offset - width / 2, offset + width / 2], [rear - 0.4, rear + 0.35]);
  }
  const radius = part.actuator_diameter_mm / 2, length = front - part.actuator_tip_Z_mm;
  addLathe(layer.plastic, [[radius, -0.1], [radius, length - 0.12], [radius, length - 0.12], [radius - 0.12, length], [radius - 0.12, length], [0, length]],
    PLASTIC.button, at(face + part.actuator_axis_height_mm, y, -front), 32);
}

function usbPowerExtras(layers, folder) {
  addRetryButton(layers.board, JSON.parse(readFileSync(join(folder, 'docs/assembly-geometry.json'), 'utf8')));
  const brackets = layers.brackets = newLayer(), screws = layers.screws = newLayer();
  const [position, normal, index] = readStl(join(folder, 'panels/bracket/usb-power-bracket.stl'), 0.02);
  for (const y of [22, 106.5]) {
    // The print lies on its side: x along the foot, y up the web, z across
    brackets.plastic.add(position, normal, index, [0.02, 0.02, 0.022], matrix(1, 0, 0, 0.1, 0, 0, 1, -y - 5, 0, -1, 0, -1.6));
    addScrew(screws, at(6.4, y, 0));
    // The countersunk screw through the web, and its nut on the parts side
    const side = new THREE.Matrix4().makeRotationZ(-Math.PI / 2);
    addLathe(brackets.metal, [[1.5, 0], [1.5, 6]], PLASTIC.steelBlack, side.clone().setPosition(0.3, -y, -15), 20);
    addLathe(brackets.metal, [[0, 0], [2.5, 0], [2.5, 0], [1.5, 0.9]], PLASTIC.steelBlack, side.clone().setPosition(0.15, -y, -15), 24);
    addLathe(layers.board.metal, [[1.5, 2.4], [3.1, 2.4], [3.1, 2.4], [3.1, 0]].reverse(), STEEL, side.clone().setPosition(4.1, -y, -15), 6);
  }
}

const readGeometry = folder => JSON.parse(readFileSync(join(folder, 'docs/geometry.json'), 'utf8'));

function addNuts(layer, jacks, z = 0) {
  for (const { XY: [x, y] } of jacks) {
    addLathe(layer.metal, [[3.05, 0], [3.95, 0], [3.95, 0], [4, 0.25], [4, 1.7], [3.75, 2], [3.75, 2], [3.05, 2], [3.05, 2], [3.05, 0]], STEEL, at(x, y, z), 36);
  }
}

// Our printed knobs and the end of the pointer inlay in each, mm off the centre
const KNOBS = { wide: 5.95, slim: 4.55, slimmer: 3.85 };
const readKnob = width => readStl(join(repo, 'mechanical/knobs', width, `knob-${width}-h4.stl`), 0.05);

function addKnob(layer, stl, reach, [x, y], i, white) {
  const place = new THREE.Matrix4().makeRotationZ(Math.sin(i * 2.4) * 1.5).setPosition(x, -y, 1.2);
  // Printed top down: turn it over, which puts the pointer pocket at the upper side
  const over = new THREE.Matrix4().makeRotationX(Math.PI).setPosition(0, 0, 13.5);
  layer.plastic.add(...stl, white ? PLASTIC.white : [0.022, 0.022, 0.024], place.clone().multiply(over));
  const inlay = new THREE.ExtrudeGeometry(new THREE.Shape().absarc(0, 1.55, 0.78, Math.PI, 0).absarc(0, reach - 0.6, 0.78, 0, Math.PI), { depth: 0.55, bevelEnabled: false, curveSegments: 8 });
  addGeometry(layer.plastic, inlay, white ? PLASTIC.black : PLASTIC.white, place.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 12.95)));
}

function multiMixExtras(layers, folder) {
  const { pots, jacks } = readGeometry(folder);
  const nuts = layers.nuts = newLayer();
  addNuts(nuts, jacks);
  for (const [x, y] of [[28.8, 114], [72.4, 114], [84.1, 13.75]]) addScrew(nuts, at(x, y, 0));

  // The model of the vertical USB-C socket is a plain block: give it its mouth
  const slot = (w, h) => {
    const r = h / 2, l = w / 2 - r;
    return new THREE.ShapeGeometry(new THREE.Shape().absarc(-l, 0, r, Math.PI / 2, Math.PI * 1.5).absarc(l, 0, r, -Math.PI / 2, Math.PI / 2), 10);
  };
  addGeometry(layers.mcu.plastic, slot(8.34, 2.56), [0.004, 0.004, 0.004], new THREE.Matrix4().makeTranslation(84.1, -21, 1.32));
  addGeometry(layers.mcu.plastic, slot(6.7, 0.7), [0.03, 0.03, 0.032], new THREE.Matrix4().makeTranslation(84.1, -21, 1.34));

  // The wide knob on the channel volumes, white as in the case preview
  const knobs = layers.knobs = newLayer();
  const wide = readKnob('wide'), small = readKnob('slimmer');
  pots.forEach(({ role, shaft_XY }, i) => {
    const big = role.includes('VOL');
    addKnob(knobs, big ? wide : small, big ? KNOBS.wide : KNOBS.slimmer, shaft_XY, i, big);
  });
}

function mccExtras(layers, folder) {
  const { pots, jacks, leds, button, stack_Z_mm: stack } = readGeometry(folder);
  const { carrier } = layers;

  // The panel is the 3D print, blank and 2 mm thick. It sits on the jacks like a
  // board would, so its front stands 0.4 mm further out. The file lies on its
  // back, y up from the lower left corner
  layers.panel = { print: new Bucket() };
  layers.panel.print.add(...readStl(join(folder, 'panels/front-cad/mcc-front-panel.stl'), 0.01), PRINT_BLACK, new THREE.Matrix4().makeTranslation(0, -128.5, -PCB_T));
  addNuts(layers.nuts = newLayer(), jacks, 2 - PCB_T);
  const knobs = layers.knobs = newLayer();
  const slim = readKnob('slim');
  pots.forEach(({ shaft_XY }, i) => addKnob(knobs, slim, KNOBS.slim, shaft_XY, i, false));

  // The printed cap of the button: the plunger stays on the switch, the head goes on from the front
  const cap = part => readStl(join(repo, 'mechanical/button-cap/print', `${part}.stl`), 0.02);
  const [x, y] = button.XY;
  carrier.plastic.add(...cap('button-plunger'), PLASTIC.white, new THREE.Matrix4().makeTranslation(x, -y, 4.5 - 11.6));
  knobs.plastic.add(...cap('button-head-wide'), PLASTIC.white, new THREE.Matrix4().makeRotationX(Math.PI).setPosition(x, -y, 4.4));

  // The LEDs stand off the board, their domes flush with the panel, which leaves
  // the legs of the model too short: give them their full length
  const top = stack.led_body_bottom + 0.2, bottom = -PCB_T - 0.9;
  for (const { XY: [ledX, ledY] } of leds) {
    for (const side of [-1.27, 1.27]) {
      addGeometry(carrier.metal, new THREE.BoxGeometry(0.5, 0.5, top - bottom), STEEL, new THREE.Matrix4().makeTranslation(ledX, -ledY + side, (top + bottom) / 2 - 11.6));
    }
  }
}

// ---- Board: outline with its holes, textured from the board layers ----

async function plot(board, layer, size) {
  const svg = join(work, 'plot.svg'), png = join(work, 'plot.png');
  kicad('svg', '--mode-single', '--black-and-white', '--page-size-mode', '2', '--exclude-drawing-sheet', '-l', layer, '-o', svg, board);
  execFileSync('resvg', ['-w', String(size[0]), '-h', String(size[1]), '--background', 'white', svg, png], { stdio: 'pipe' });
  const ink = await sharp(png).resize(...size, { fit: 'fill' }).greyscale().raw().toBuffer();
  return Float32Array.from(ink, v => 1 - v / 255);
}

async function boardTextures(board, side, { px, mask, copper }, [width, height]) {
  const size = [Math.round(width * px), Math.round(height * px)];
  const cu = await plot(board, `${side}.Cu`, size), open = await plot(board, `${side}.Mask`, size), silk = await plot(board, `${side}.SilkS`, size);
  const color = Buffer.alloc(cu.length * 3), finish = Buffer.alloc(cu.length * 3);
  const mix = (a, b, t) => a + (b - a) * t;
  for (let i = 0; i < cu.length; i++) {
    const bare = cu[i] * open[i], ink = silk[i] * (1 - open[i]);
    for (let c = 0; c < 3; c++) {
      color[i * 3 + c] = mix(mix(mix(MASK[mask].base[c], MASK[mask].copper[c], cu[i]), COPPER[copper][c], bare), SILK[c], ink);
    }
    // glTF: roughness in green, metalness in blue
    finish[i * 3] = 255;
    finish[i * 3 + 1] = 255 * mix(mix(mask === 'black' ? 0.62 : 0.42, 0.3, bare), 0.75, ink);
    finish[i * 3 + 2] = 255 * bare * 0.9;   // a little matt, or it only mirrors the dark
  }
  const raw = { raw: { width: size[0], height: size[1], channels: 3 } };
  return [
    await sharp(color, raw).webp({ quality: 86, smartSubsample: true, effort: 6 }).toBuffer(),
    await sharp(finish, raw).resize(Math.round(size[0] / 2)).webp({ quality: 70, smartSubsample: true, effort: 6 }).toBuffer(),
  ];
}

async function boardFaces(file, place) {
  const doc = await io.read(file);
  const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
  const primitives = doc.getRoot().listMeshes()[0].listPrimitives().filter(p => p.getMode() === 4);
  for (const primitive of primitives) {
    const position = primitive.getAttribute('POSITION');
    for (let i = 0; i < position.getCount(); i++) {
      const [x, , z] = position.getElement(i, []);
      min[0] = Math.min(min[0], x * 1000); max[0] = Math.max(max[0], x * 1000);
      min[1] = Math.min(min[1], z * 1000); max[1] = Math.max(max[1], z * 1000);
    }
  }
  const faces = { F: { position: [], normal: [], uv: [], index: [] }, B: { position: [], normal: [], uv: [], index: [] }, edge: { position: [], normal: [], uv: [], index: [] } };
  const normals = new THREE.Matrix3().getNormalMatrix(place), v = new THREE.Vector3();
  for (const primitive of primitives) {
    const position = primitive.getAttribute('POSITION'), normal = primitive.getAttribute('NORMAL');
    const up = normal.getElement(0, [])[1];
    const face = faces[up > 0.9 ? 'F' : up < -0.9 ? 'B' : 'edge'];
    const base = face.position.length / 3;
    for (let i = 0; i < position.getCount(); i++) {
      const [x, y, z] = position.getElement(i, []).map(c => c * 1000);
      face.position.push(...v.set(x, y > 0.7 ? PCB_T : 0, z).applyMatrix4(place));
      face.normal.push(...v.fromArray(normal.getElement(i, [])).applyMatrix3(normals).normalize());
      face.uv.push((x - min[0]) / (max[0] - min[0]), (z - min[1]) / (max[1] - min[1]));
    }
    for (const i of primitive.getIndices().getArray()) face.index.push(base + i);
  }
  return { faces, size: [max[0] - min[0], max[1] - min[1]] };
}

// ---- Put it together ----

for (const [slug, product] of Object.entries(PRODUCTS)) {
  if (only.length && !only.includes(slug)) continue;
  const source = join(repo, 'modules', product.folder);
  const folder = join(work, product.folder);
  for (const dir of ['hardware', 'panels', 'docs']) cpSync(join(source, dir), join(folder, dir), { recursive: true });

  const out = new Document();
  const buffer = out.createBuffer(), scene = out.createScene(slug);
  out.createExtension(EXTTextureWebP).setRequired(true);
  const accessor = (array, type) => out.createAccessor().setArray(array).setType(type).setBuffer(buffer);
  const primitive = (data, material) => {
    const p = out.createPrimitive().setMaterial(material).setIndices(accessor(new Uint32Array(data.index), 'SCALAR'))
      .setAttribute('POSITION', accessor(new Float32Array(data.position), 'VEC3'))
      .setAttribute('NORMAL', accessor(new Float32Array(data.normal), 'VEC3'));
    if (data.uv) p.setAttribute('TEXCOORD_0', accessor(new Float32Array(data.uv), 'VEC2'));
    if (data.color) p.setAttribute('COLOR_0', accessor(Uint8Array.from(data.color, c => Math.round(c * 255)), 'VEC3').setNormalized(true));
    return p;
  };
  const finishes = {
    metal: out.createMaterial('metal').setMetallicFactor(1).setRoughnessFactor(0.34),
    plastic: out.createMaterial('plastic').setMetallicFactor(0).setRoughnessFactor(0.52),
  };
  const layers = {}, meshes = {};
  const layerMesh = name => meshes[name] ??= (() => {
    const mesh = out.createMesh(name);
    scene.addChild(out.createNode(name).setMesh(mesh));
    return mesh;
  })();

  for (const board of product.boards) {
    const file = join(folder, `${board.file}.kicad_pcb`);
    writeFileSync(file, prepareBoard(product.folder, readFileSync(file, 'utf8')));
    const body = join(work, 'body.glb'), parts = join(work, 'parts.glb');
    kicad('glb', '-f', '--board-only', '--user-origin', '0x0mm', '-o', body, file);
    const { faces, size } = await boardFaces(body, board.place);
    const mesh = layerMesh(board.layer);
    for (const side of ['F', 'B']) {
      const [color, finish] = await boardTextures(file, side, board, size);
      const texture = (name, image) => out.createTexture(`${board.layer}-${side}-${name}`).setImage(image).setMimeType('image/webp');
      mesh.addPrimitive(primitive(faces[side], out.createMaterial(`${board.layer}-${side}`)
        .setBaseColorTexture(texture('color', color)).setMetallicRoughnessTexture(texture('finish', finish)).setMetallicFactor(1).setRoughnessFactor(1)));
    }
    mesh.addPrimitive(primitive(faces.edge, out.createMaterial(`${board.layer}-edge`)
      .setBaseColorFactor(board.mask === 'black' ? [0.02, 0.02, 0.02, 1] : [0.3, 0.31, 0.16, 1]).setMetallicFactor(0).setRoughnessFactor(0.8)));

    if (board.layer !== 'panel') {
      kicad('glb', '-f', '--no-dnp', '--no-board-body', '--user-origin', '0x0mm', '-o', parts, file);
      layers[board.layer] = newLayer();
      await addParts(layers[board.layer], parts, board.place, board.skip, SHOWN[product.folder]);
    }
  }
  product.extras(layers, folder);
  if (layers.panel?.print) finishes.print = out.createMaterial('print').setMetallicFactor(0).setRoughnessFactor(0.82);

  let triangles = 0;
  for (const [name, layer] of Object.entries(layers)) {
    for (const [finish, bucket] of Object.entries(layer)) {
      if (!bucket.index.length) continue;
      triangles += bucket.index.length / 3;
      layerMesh(name).addPrimitive(primitive(bucket, finishes[finish]));
    }
  }
  await out.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeNormal: 8, quantizeTexcoord: 14 }));
  mkdirSync(outDir, { recursive: true });
  const glb = await io.writeBinary(out);
  const name = basename(moduleModel(slug));
  writeFileSync(join(outDir, name), glb);
  console.log(`${name}  ${Math.round(glb.length / 1024)} KB, ${Math.round(triangles)} part triangles, layers: ${Object.keys(meshes).join(', ')}`);
}
