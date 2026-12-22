// The patch setups of the Multi Mix workflows as 3D scenes. SignalFlowRender.mjs
// opens this file in a browser to make the pictures and the geometry over them.
//
// Everything is placed in "picture millimetres": x right, y down, from the upper
// left corner of the picture. The camera looks slightly down on fronts that
// stand upright, without perspective, so z (towards the viewer) moves things down.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const SIZE = { width: 196, height: 224 };
export const BLEED = 14;       // room around that for the shadows, which fade out there
const TILT = THREE.MathUtils.degToRad(12);
const COS = Math.cos(TILT), SIN = Math.sin(TILT);
const WALL = -15;

// World y of a point that has to show at picture height y, when it is z off the front
const up = (y, z = 0) => (-y + z * SIN) / COS;
const seen = v => [v.x, -(v.y * COS - v.z * SIN)];

// ---- Materials ----

const AUDIO = 0xe85408, MIDI = 0x8a5cf0;
const make = (color, roughness, metalness = 0, more = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, ...more });
const M = {
  aluminium: make(0xc6c8cb, 0.36, 0.85),
  steel: make(0xb9bbbf, 0.24, 1),
  black: make(0x0b0b0c, 0.5),
  bezel: make(0x050506, 0.95, 0, { specularIntensity: 0.1 }),
  hole: make(0x020202, 0.9),
  charcoal: make(0x1d1e21, 0.55),
  key: make(0x141517, 0.6),
  knob: make(0x36383d, 0.5),
  rubber: make(0x161618, 0.72),
  cream: make(0xd2cdc0, 0.5),
  face: make(0xb9bcc0, 0.45, 0.4),
  white: make(0xf1efe8, 0.42),
  grey: make(0x6d7076, 0.5),
  screen: make(0x08090a, 0.25),
  usb: make(0x25272c, 0.5),
  audio: make(AUDIO, 0.42, 0, { clearcoat: 0.35, clearcoatRoughness: 0.4 }),
  midi: make(MIDI, 0.42, 0, { clearcoat: 0.35, clearcoatRoughness: 0.4 }),
  accent: make(AUDIO, 0.45),
};

// ---- Shapes ----

const mesh = (geometry, material, x = 0, y = 0, z = 0) => {
  const made = new THREE.Mesh(geometry, material);
  made.position.set(x, y, z);
  return made;
};
// Boxes and lathes stand on z = 0 and point at the viewer
const box = (w, h, d, r, material, x, y, z = 0) => mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(r, d / 2.01, w / 2.01, h / 2.01)), material, x, y, z + d / 2);
const turned = (points, material, x, y, z = 0, segments = 48) => {
  const made = mesh(new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), segments), material, x, y, z);
  made.rotation.x = Math.PI / 2;
  return made;
};
const disc = (r, z0, z1, material, x, y, edge = 0.3) =>
  turned([[0, z0], [r, z0], [r, z1 - edge], [r - edge, z1], [0, z1]], material, x, y);

function fluted(r, z0, z1, material, x, y) {
  const count = Math.round(r * 3.2), shape = new THREE.Shape();
  for (let i = 0; i <= count * 8; i++) {
    const a = (i / (count * 8)) * Math.PI * 2;
    const at = r - 0.35 * (0.5 + 0.5 * Math.cos(a * count)) ** 2;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * at, Math.sin(a) * at);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0 - 0.7, bevelSize: 0.5, bevelThickness: 0.7, bevelOffset: -0.5, bevelSegments: 4, steps: 1 });
  return mesh(geometry, material, x, y, z0);
}

function nut(x, y, z = 0) {
  const group = new THREE.Group();
  group.add(turned([[3, z], [4, z], [4, z + 1.6], [3.7, z + 2], [3, z + 2]], M.steel, x, y));
  group.add(turned([[1.8, z], [3, z], [3, z + 2.8], [1.8, z + 2.9], [1.8, z]], M.steel, x, y));
  group.add(turned([[0, z + 0.6], [1.9, z + 0.6]], M.hole, x, y));
  return group;
}

function screw(x, y, z) {
  const group = new THREE.Group();
  group.add(turned([[0, z + 1.5], [1.3, z + 1.4], [2.2, z + 0.8], [2.5, z]], M.steel, x, y));
  const slot = box(2.2, 0.55, 0.5, 0.1, M.hole, x, y, z + 1.15);
  slot.rotation.z = x * 1.7 + y;
  group.add(slot);
  return group;
}

function print(text, x, y, z, size, color = '#26272a', weight = 600) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const ink = canvas.getContext('2d');
  ink.font = `${weight} 84px Inter, Arial, sans-serif`;
  ink.fillStyle = color;
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.letterSpacing = '4px';
  ink.fillText(text, 256, 66);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const label = mesh(new THREE.PlaneGeometry(size * 6.1, size * 1.52), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6 }), x, y, z);
  label.userData.flat = true;
  return label;
}

// A knob with its pointer
function knob(r, x, y, z, at, { body = M.knob, mark = M.white, height = 11 } = {}) {
  const group = new THREE.Group();
  group.position.set(x, y, 0);
  group.add(fluted(r, z, z + height, body, 0, 0));
  const pointer = box(r * 0.17, r * 0.5, 0.4, 0.15, mark, 0, r * 0.52, z + height - 0.25);
  const turn = new THREE.Group();
  turn.add(pointer);
  turn.rotation.z = THREE.MathUtils.degToRad(135 - 270 * at);
  group.add(turn);
  return group;
}

// ---- Leads ----

class Lead extends THREE.Curve {
  constructor(points) {
    super();
    this.path = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  }
  getPoint(t, target) { return this.path.getPoint(t, target); }
}

const plugTop = 16.5;
// Points of a lead on its way: picture x, y and how far it is off the panel
const via = (x, y, z) => new THREE.Vector3(x, up(y, z), z);

function plug(x, worldY, z, material) {
  const group = new THREE.Group();
  group.add(turned([[0, z + 2.9], [2.5, z + 2.9], [2.5, z + 3.8], [0, z + 3.8]], M.steel, x, worldY));
  group.add(turned([[0, z + 3.7], [3, z + 3.7], [3.15, z + 4.1], [3.15, z + 5], [2.95, z + 5.3], [3.05, z + 11], [2.6, z + 11.8], [2, z + 12.1], [1.75, z + plugTop], [0, z + plugTop]], material, x, worldY));
  for (let i = 0; i < 3; i++) group.add(turned([[1.7, z + 12.9 + i * 1.1], [2.1, z + 13 + i * 1.1], [2.1, z + 13.4 + i * 1.1], [1.7, z + 13.6 + i * 1.1]], material, x, worldY));
  return group;
}

const tube = (curve, r, material) => mesh(new THREE.TubeGeometry(curve, 220, r, 20), material);

// ---- The two real modules, from the models of the 3D viewer ----

const COLUMNS = [17.9, 39.7, 61.5, 83.3];
const MIX_JACKS = {
  sendA: [6.6, 16.6], sendB: [18.1, 16.6], returnA: [35.5, 16.6], returnB: [49.5, 16.6], main: [63.5, 16.6],
  in1: [17.9, 47], in2: [39.7, 47], in3: [61.5, 47], in4: [83.3, 47], midi: [94.85, 67.9], usb1: [94.85, 82.1], usb2: [94.85, 96.3],
};
const MIX_KNOBS = {
  returnA: [35.5, 30], returnB: [49.5, 30], main: [63.5, 30],
  ...Object.fromEntries(COLUMNS.flatMap((x, i) => [[`a${i}`, [x, 65.5]], [`b${i}`, [x, 84]], [`vol${i}`, [x, 106]]])),
};
const USB_PORT = [84.1, 21.75];
const KNOB_TOP = 14.7;

// Where the lines printed on the panel run, millimetres on the panel
const down = (x, from, to) => [[x, from], [x, to]];
const DRY = [
  [[22, 47], [27.8, 47], [27.8, 106], [22, 106]], [[35.6, 47], [29.9, 47], [29.9, 106], [35.6, 106]],
  [[65.6, 47], [71.4, 47], [71.4, 106], [65.6, 106]], [[79.2, 47], [73.5, 47], [73.5, 106], [79.2, 106]],
  ...COLUMNS.map(x => down(x, 110.5, 117.6)),
  [[17.9, 117.6], [89.5, 117.6], [89.5, 30], [68.5, 30]], down(63.5, 25.4, 21),
];
const RETURN_BUS = [down(35.5, 34.6, 36.1), down(49.5, 34.6, 36.1), [[35.5, 36.1], [63.5, 36.1], [63.5, 34.6]]];
const TRACES = {
  dry: DRY,
  sendA: [
    [[15, 103], [10.6, 98.7], [10.6, 65.5], [13, 65.5]], [[42.8, 103], [49.4, 96.4], [49.4, 65.5], [44.6, 65.5]],
    [[58.4, 103], [51.8, 96.4], [51.8, 65.5], [56.6, 65.5]], [[80.2, 103], [75.8, 98.7], [75.8, 65.5], [78.4, 65.5]],
    ...COLUMNS.map(x => down(x, 70, 73.1)), [[83.3, 73.1], [6.6, 73.1], [6.6, 27]],
  ],
  sendB: [
    ...COLUMNS.map(x => down(x, 101, 88.5)), ...COLUMNS.map(x => down(x, 79.5, 76.3)),
    [[83.3, 76.3], [8.8, 76.3], [8.8, 32], [18.1, 32], [18.1, 27]],
  ],
  returnA: [[[31, 16.6], [29.4, 16.6], [29.4, 30], [31, 30]], down(35.5, 34.6, 36.1), [[35.5, 36.1], [63.5, 36.1], [63.5, 34.6]]],
  returnB: [[[45, 16.6], [42.5, 16.6], [42.5, 30], [45, 30]], down(49.5, 34.6, 36.1), [[49.5, 36.1], [63.5, 36.1], [63.5, 34.6]]],
  returns: [...DRY, ...RETURN_BUS],
};

function ribbon(points, width) {
  const group = new THREE.Group();
  points.slice(1).forEach(([x1, y1], i) => {
    const [x0, y0] = points[i];
    const line = mesh(new THREE.PlaneGeometry(Math.hypot(x1 - x0, y1 - y0) + width, width), null, (x0 + x1) / 2, -(y0 + y1) / 2, 0.08);
    line.rotation.z = Math.atan2(-(y1 - y0), x1 - x0);
    group.add(line);
  });
  return group;
}

const models = {};
export async function load(base) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const [name, file] of [['multi-mix', 'multi-mix'], ['mcc', 'mcc-v2']]) models[name] = (await loader.loadAsync(`${base}/${file}.glb`)).scene;   // lib/euro/module-assets.ts
  await document.fonts.load('600 84px Inter');
}

function realModule(name) {
  const model = models[name].clone(true);
  model.getObjectByName('knobs')?.removeFromParent();   // turned below, so the drawing can turn the pointers
  return model;
}

function multiMix(scene, x, y) {
  const root = new THREE.Group();
  root.position.set(x, up(y), 0);
  root.add(realModule('multi-mix'));
  const knobs = {};
  for (const [id, [kx, ky]] of Object.entries(MIX_KNOBS)) {
    const wide = id.startsWith('vol');
    root.add(fluted(wide ? 8 : 5, 1.2, KNOB_TOP, wide ? M.white : M.knob, kx, -ky));
    const [px, py] = seen(new THREE.Vector3(x + kx, up(y) - ky, KNOB_TOP));
    knobs[id] = [px, py, wide ? 8 : 5];
  }
  scene.add(root);
  const world = ([px, py], z = 0) => new THREE.Vector3(x + px, up(y) - py, z);
  return {
    root, knobs, world,
    jacks: Object.fromEntries(Object.entries(MIX_JACKS).map(([id, at]) => [id, seen(world(at, 2))])),
  };
}

function mcc(scene, x, y) {
  const root = new THREE.Group();
  root.position.set(x, up(y), 0);
  root.add(realModule('mcc'));
  const knobs = [37, 58.25, 79.5, 100.75].map(ky => {
    root.add(fluted(6, 1.2, KNOB_TOP, M.knob, 8, -ky));
    return [...seen(new THREE.Vector3(x + 8, up(y) - ky, KNOB_TOP)), 6];
  });
  root.add(disc(3.4, 0.6, 4.4, M.white, 8, -114, 0.5));
  scene.add(root);
  return { knobs, out: new THREE.Vector3(x + 22.5, up(y) - 17, 0) };
}

// ---- Gear around it ----

// The front of a small module: body, face, screws and one jack
function unit(scene, x, y, w, h, face = M.cream) {
  const root = new THREE.Group();
  root.position.set(x, up(y), 0);
  root.add(box(w, h, 11, 1.4, M.charcoal, w / 2, -h / 2, -11.6));
  root.add(box(w, h, 2.2, 0.8, face, w / 2, -h / 2, -2));
  scene.add(root);
  const z = 0.2;
  return {
    root, z, w, h,
    add: (...parts) => root.add(...parts),
    jack(px, py) {
      root.add(nut(px, -py, z));
      return new THREE.Vector3(x + px, up(y) - py, z);
    },
    at: (px, py, off = z) => seen(new THREE.Vector3(x + px, up(y) - py, off)),
  };
}

const SOURCE = { w: 37, h: 24 };
function sources(scene, x, y, pitch) {
  const made = [0, 1, 2, 3].map(i => unit(scene, x, y + i * pitch, SOURCE.w, SOURCE.h));
  const out = made.map(u => u.jack(31.2, 18.6));
  const [drums, bass, chords, lead] = made;
  const z = 0.2;

  // Drums: eight pads, three of them lit
  for (let i = 0; i < 8; i++) {
    const lit = [0, 5, 6].includes(i);
    drums.add(box(5.3, 7.6, 2.4, 0.8, lit ? M.accent : M.charcoal, 5.4 + (i % 4) * 6.2, -(7.3 + Math.floor(i / 4) * 9.6), z));
  }
  drums.add(knob(2.7, 31.2, -7, z, 0.7, { height: 7 }));

  // Bass: a large cutoff knob, two small ones and a row of steps
  bass.add(knob(5.6, 9, -9.2, z, 0.38, { height: 9 }), knob(2.9, 20.2, -6.6, z, 0.6, { height: 7 }), knob(2.9, 31.2, -6.6, z, 0.25, { height: 7 }));
  for (let i = 0; i < 8; i++) bass.add(box(2.1, 4, 1.4, 0.4, [0, 3, 6].includes(i) ? M.accent : M.grey, 4 + i * 2.95, -20.4, z));
  bass.add(box(7.4, 1, 0.5, 0.2, M.grey, 20.2, -12.6, z));

  // Chords: an octave of keys
  for (let i = 0; i < 7; i++) chords.add(box(3.25, 14.6, 2.4, 0.4, M.white, 4.3 + i * 3.45, -15.4, z));
  for (const i of [0, 1, 3, 4, 5]) chords.add(box(2, 8.6, 4, 0.4, M.black, 6.03 + i * 3.45, -12.4, z));
  chords.add(box(24, 1, 0.8, 0.2, M.charcoal, 14.65, -7.3, z), box(14, 2.6, 0.6, 0.3, M.screen, 9.6, -4.2, z), knob(2.7, 31.2, -7, z, 0.5, { height: 7 }));

  // Lead: a bank of sliders and a wheel
  for (let i = 0; i < 5; i++) {
    lead.add(box(1.1, 17.4, 0.3, 0.1, M.hole, 4.4 + i * 4, -12.8, z));
    lead.add(box(3, 2.4, 3.6, 0.5, i === 1 ? M.accent : M.charcoal, 4.4 + i * 4, -[8, 12.5, 7, 15.5, 11][i], z));
  }
  lead.add(knob(3.4, 31.2, -7.6, z, 0.65, { height: 8 }));
  for (const u of made) u.add(screw(2, -2, z - 0.1), screw(u.w - 2, -2, z - 0.1), screw(2, -(u.h - 2), z - 0.1), screw(u.w - 2, -(u.h - 2), z - 0.1));
  return { out, label: made.map(u => u.at(u.w / 2, u.h)), boxes: made.map(u => [...u.at(0, 0), ...u.at(u.w, u.h)]) };
}

// An effect with its own face, IN and OUT
function effect(scene, x, y, kind) {
  const w = 52, h = 50;
  const u = unit(scene, x, y, w, h, M.face), z = u.z;
  const place = [[2.6, 2.6], [w - 2.6, 2.6], [2.6, h - 2.6], [w - 2.6, h - 2.6]];
  u.add(...place.map(([px, py]) => screw(px, -py, z - 0.1)));
  u.add(box(w - 12, 14, 0.8, 0.8, M.screen, w / 2, -10.6, z));
  if (kind === 'delay') {
    for (let i = 0; i < 3; i++) u.add(knob(4.2, 11 + i * 15, -25.6, z, [0.4, 0.62, 0.5][i], { height: 9 }));
  } else {
    u.add(knob(6, 16, -26, z, 0.68, { height: 10 }));
    for (let i = 0; i < 2; i++) u.add(knob(3.4, 31 + i * 10.5, -25, z, [0.35, 0.6][i], { height: 8 }));
  }
  u.add(print('IN', 9.5, -(h - 14), z + 0.1, 1.9), print('OUT', w - 9.5, -(h - 14), z + 0.1, 1.9));
  u.add(disc(1.1, z, z + 1, M.hole, w / 2, -(h - 8.4)));
  return { input: u.jack(9.5, h - 8.4), output: u.jack(w - 9.5, h - 8.4), screen: [...u.at(6.5, 4.2, 1), ...u.at(w - 6.5, 17, 1)], led: u.at(w / 2, h - 8.4, 1.4), box: [...u.at(0, 0), ...u.at(w, h)] };
}

// The same two effects, narrow and with their jacks on top, for beside the Multi Mix
function slimEffect(scene, x, y, kind) {
  const w = 35, h = 50;
  const u = unit(scene, x, y, w, h, M.face), z = u.z;
  for (const [px, py] of [[2.6, 2.6], [w - 2.6, 2.6], [2.6, h - 2.6], [w - 2.6, h - 2.6]]) u.add(screw(px, -py, z - 0.1));
  u.add(print('OUT', 8.5, -15.6, z + 0.1, 1.9), print('IN', w - 8.5, -15.6, z + 0.1, 1.9));
  u.add(box(w - 6, 13, 0.8, 0.8, M.screen, w / 2, -25.4, z));
  if (kind === 'delay') {
    for (let i = 0; i < 3; i++) u.add(knob(3.7, 7.5 + i * 10, -39.4, z, [0.4, 0.62, 0.5][i], { height: 9 }));
  } else {
    u.add(knob(5, 9.5, -39.4, z, 0.68, { height: 10 }));
    for (let i = 0; i < 2; i++) u.add(knob(3, 20 + i * 8.2, -39.4, z, [0.35, 0.6][i], { height: 8 }));
  }
  u.add(disc(1.1, z, z + 1, M.hole, w / 2, -8.4));
  return { input: u.jack(w - 8.5, 8.4), output: u.jack(8.5, 8.4), screen: [...u.at(3.5, 19.4, 1), ...u.at(w - 3.5, 31.4, 1)], led: u.at(w / 2, 8.4, 1.4), box: [...u.at(0, 0), ...u.at(w, h)] };
}

function cone(group, r, x, y, z) {
  group.add(turned([[r + 1.5, z], [r + 1.4, z + 0.9], [r + 0.3, z + 1], [r, z + 0.4]], M.steel, x, y, 0, 64));
  group.add(turned([[r, z + 0.3], [r * 0.93, z + 1.4], [r * 0.84, z + 0.2]], M.rubber, x, y, 0, 64));
  group.add(turned([[r * 0.84, z + 0.3], [r * 0.34, z - 3.2], [r * 0.3, z - 3]], M.charcoal, x, y, 0, 64));
  group.add(turned([[r * 0.33, z - 3], [r * 0.24, z - 1.9], [0, z - 1.5]], M.rubber, x, y, 0, 64));
}

// The front of a loudspeaker has real holes for its drivers
function baffle(w, h, r, holes, depth, material) {
  const shape = new THREE.Shape();
  shape.moveTo(r, 0).lineTo(w - r, 0).quadraticCurveTo(w, 0, w, -r).lineTo(w, -(h - r)).quadraticCurveTo(w, -h, w - r, -h).lineTo(r, -h).quadraticCurveTo(0, -h, 0, -(h - r)).lineTo(0, -r).quadraticCurveTo(0, 0, r, 0);
  for (const [x, y, radius] of holes) shape.holes.push(new THREE.Path().absarc(x, -y, radius, 0, Math.PI * 2));
  return mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelSize: 0.6, bevelThickness: 0.6, bevelOffset: -0.6, bevelSegments: 4, curveSegments: 48 }), material);
}

function monitor(scene, x, y) {
  const w = 34, h = 53, root = new THREE.Group();
  root.position.set(x, up(y), 0);
  const front = baffle(w, h, 3, [[w / 2, 34, 12.4], [w / 2, 12, 5.6]], 4, M.charcoal);
  root.add(front, box(w, h, 12, 2, M.charcoal, w / 2, -h / 2, -12.4));
  cone(root, 11.6, w / 2, -34, 4.4);
  root.add(turned([[5.8, 4.7], [3.4, 2.4], [2.6, 2.2]], M.black, w / 2, -12, 0, 64), turned([[2.7, 2.2], [1.8, 3.1], [0, 3.5]], M.steel, w / 2, -12, 0, 48));
  root.add(box(7, 0.8, 0.4, 0.2, M.hole, w / 2, -49.5, 4.4));
  scene.add(root);
  const at = (px, py, z) => seen(new THREE.Vector3(x + px, up(y) - py, z));
  return { cone: [...at(w / 2, 34, 4), 9.6], led: at(w - 4.5, 49, 4.8), behind: new THREE.Vector3(x + 4, up(y) - 40, -8), box: [...at(0, 0, 4), ...at(w, h, 4)] };
}

function cabinet(scene, x, y, size = 1) {
  const w = 34, h = 45, root = new THREE.Group();
  root.position.set(x, up(y), 0);
  root.scale.setScalar(size);
  root.add(baffle(w, h, 2, [[w / 2, 30, 12.6]], 4, M.charcoal), box(w, h, 12, 2, M.charcoal, w / 2, -h / 2, -12.4));
  cone(root, 11.8, w / 2, -30, 4.4);
  for (let i = 0; i < 8; i++) root.add(turned([[0, 5], [0.7, 4.9], [0.9, 4.5]], M.steel, w / 2 + Math.cos(i * Math.PI / 4 + 0.4) * 12.7, -30 + Math.sin(i * Math.PI / 4 + 0.4) * 12.7, 0, 16));
  // The horn: a flare in four steps down to its throat
  root.add(box(25, 11.4, 1, 1.4, M.black, w / 2, -9.2, 4.2));
  for (const [i, tone] of [0x303237, 0x222428, 0x141518].entries()) root.add(box(22.6 - i * 5, 9 - i * 2.3, 0.4, 0.8, make(tone, 0.45), w / 2, -9.2, 5.05 + i * 0.12));
  root.add(box(5.4, 2, 0.5, 0.5, M.hole, w / 2, -9.2, 5.4));
  for (const [px, py] of [[2.4, 2.4], [w - 2.4, 2.4], [2.4, h - 2.4], [w - 2.4, h - 2.4]]) root.add(box(6, 6, 6, 1.6, M.grey, px, -py, -0.6));
  scene.add(root);
  const at = (px, py, z) => seen(new THREE.Vector3(x + px * size, up(y) - py * size, z * size));
  return { cone: [...at(w / 2, 30, 4), 9.8 * size], behind: new THREE.Vector3(x + 5, up(y) - 26 * size, -9 * size), box: [...at(0, 0, 4), ...at(w, h, 4)] };
}

// A notebook whose screen faces the camera. (x, y) is the upper left corner of the lid.
function laptop(scene, x, y, w) {
  const h = w * 0.63, z = 9, depth = 54;
  const root = new THREE.Group();
  const lid = new THREE.Group();
  lid.position.set(x + w / 2, up(y + h, z), z);
  lid.rotation.x = -TILT;
  lid.add(box(w, h, 2.4, 2.4, M.aluminium, 0, h / 2, -1.6), box(w - 1, h - 1, 0.6, 2, M.bezel, 0, h / 2, 0.6));
  root.add(lid);
  const top = lid.position.y - 0.6, thick = 5;
  const deck = new THREE.Group();
  deck.position.set(x + w / 2, top, z + 1);
  const slab = new THREE.Mesh(new RoundedBoxGeometry(w + 3, thick, depth, 5, 2), M.aluminium);
  slab.position.set(0, -thick / 2, depth / 2);
  deck.add(slab, box(w * 0.7, 1.4, 3, 0.6, M.charcoal, 0, 0.1, -1.6));
  const columns = 13, rows = 4, across = (w * 0.86) / columns, along = 7.4;
  const key = new RoundedBoxGeometry(across * 0.86, 0.3, along * 0.72, 2, 0.14);
  const wide = new RoundedBoxGeometry(across * 6.86, 0.3, along * 0.72, 2, 0.14);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      if (r === rows - 1 && c > 2 && c < 10) continue;
      const cap = new THREE.Mesh(key, M.key);
      cap.position.set((c - (columns - 1) / 2) * across, 0.05, 6 + r * along);
      deck.add(cap);
    }
  }
  const space = new THREE.Mesh(wide, M.key);
  space.position.set(0, 0.05, 6 + (rows - 1) * along);
  const pad = new THREE.Mesh(new RoundedBoxGeometry(w * 0.3, 0.3, 14, 3, 0.14), M.face);
  pad.position.set(0, 0.08, 42);
  deck.add(space, pad);
  root.add(deck);
  scene.add(root);
  const inset = 2.6;
  const corner = (px, py) => seen(lid.localToWorld(new THREE.Vector3(px, py, 1.2)));
  root.updateMatrixWorld(true);
  return {
    screen: [...corner(-w / 2 + inset, h - inset), ...corner(w / 2 - inset, inset + 0.6)],
    port: new THREE.Vector3(x + w + 1.5, top - thick / 2, z + 13),
    box: [x, y, x + w, seen(new THREE.Vector3(0, top - thick, z + 1 + depth))[1]],
  };
}

// The one USB lead: from the port on the side of the notebook to the socket of the Multi Mix
function usbLead(scene, from, mix, bend, dip = 21) {
  const to = mix.world(USB_PORT, 0);
  const side = new THREE.Group();
  side.position.copy(from);
  side.rotation.y = Math.PI / 2;
  side.scale.setScalar(1.1);
  side.add(box(4.4, 1.6, 2, 0.7, M.steel, 0, 0, -0.6), box(6.6, 4, 10, 1.7, M.aluminium, 0, 0, 1.2));
  side.add(turned([[0, 11], [2.5, 11], [2.05, 16], [0, 16]], M.usb));
  scene.add(side);
  scene.add(box(8.3, 2.5, 3, 1.2, M.steel, to.x, to.y, 0), box(12, 6.4, 11.5, 2.4, M.aluminium, to.x, to.y, 2));
  scene.add(turned([[0, 13.2], [2.7, 13.2], [2.05, 18.5], [0, 18.5]], M.usb, to.x, to.y));
  const start = from.clone().add(new THREE.Vector3(16.5, 0, 0)), end = to.clone().setZ(17.5);
  // One sweep: out of the side, round, and into the socket from the right
  const [x0, y0] = seen(start), [x1, y1] = seen(end.clone().setZ(24));
  const sweep = new THREE.CubicBezierCurve(new THREE.Vector2(x0, y0), new THREE.Vector2(x0 + bend[0], y0 - 0.5), new THREE.Vector2(x1 + bend[1], y1 + bend[2]), new THREE.Vector2(x1 + 5, y1 + 1.6));
  const curve = new Lead([start.clone().setX(start.x - 1), ...Array.from({ length: 10 }, (_, i) => sweep.getPoint(i / 9)).map(({ x, y }, i) => via(x, y, 24 - dip * Math.sin((i / 9) * Math.PI))), end.clone().setZ(22.5), end]);
  scene.add(tube(curve, 2.1, M.usb));
  return curve;
}

// ---- The four setups ----

const lead = (scene, kind, points) => {
  const curve = new Lead(points);
  scene.add(tube(curve, 1.15, M[kind]));
  return curve;
};

// Straight out of a plug, before it bends
const out = (jack, bend = 3) => [jack.clone().setZ(jack.z + plugTop - 0.6), jack.clone().setZ(jack.z + plugTop + bend)];
const into = (jack, bend) => out(jack, bend).reverse();

function patchSources(scene, mix, gear) {
  return gear.out.map((from, i) => {
    const to = mix.world(MIX_JACKS[`in${i + 1}`], 0);
    scene.add(plug(from.x, from.y, from.z, M.audio), plug(to.x, to.y, to.z, M.audio));
    const [x0, y0] = seen(from), [x1, y1] = seen(to);
    const row = y1 + 5.4 + i * 2.5;      // in a neat bundle between the IN jacks and the A knobs
    const left = mix.root.position.x;
    const points = out(from, 2.4);
    // Up or down the gap beside the panel, then over its edge
    if (i === 0) points.push(via(x0 + 7.2, y0 + 8, 15), via(left - 3.4, row - 9, 12), via(left + 2.5, row - 1, 10));
    if (i === 1) points.push(via(x0 + 6, y0 + 4.6, 16), via(left - 2, row + 0.8, 11));
    if (i === 2) points.push(via(x0 + 6.4, y0 - 1.5, 16), via(left - 5, row + 13, 12), via(left - 1.2, row + 1.6, 10));
    if (i === 3) points.push(via(x0 + 7, y0 - 2, 16), via(left - 2.6, row + 40, 12), via(left - 2.6, row + 12, 11), via(left + 1, row + 1.4, 10));
    points.push(via(left + 8, row, 8));
    if (i > 0) points.push(via((left + 8 + x1 - 8) / 2, row + 0.2, 8));
    points.push(via(x1 - 5.5, row - 0.4, 10), ...into(to, 3.2));
    return lead(scene, 'audio', points);
  });
}

export function build(view) {
  const scene = new THREE.Scene();
  const local = view === 'local', record = view === 'record', sends = view === 'sends', daw = view === 'daw';
  const X = 49, Y = 90;
  const mix = multiMix(scene, X, Y);
  const gear = sources(scene, 3, Y + 0.5, 32);
  const cables = Object.fromEntries(patchSources(scene, mix, gear).map((curve, i) => [`in${i + 1}`, curve]));
  const extra = {};
  const add = (id, kind, a, b, middle) => {
    for (const jack of [a, b]) if (jack.isVector3 && !jack.hidden) scene.add(plug(jack.x, jack.y, jack.z, M[kind]));
    const end = b.hidden ? [b] : into(b);
    cables[id] = lead(scene, kind, [...out(a), ...middle.map(p => via(...p)), ...end]);
  };
  const hide = at => Object.assign(at, { hidden: true });
  const jack = id => mix.world(MIX_JACKS[id], 0);

  if (local) {
    const delay = effect(scene, 33, 5, 'delay'), reverb = effect(scene, 97, 5, 'reverb');
    const speaker = monitor(scene, 159, 92);
    add('sendA', 'audio', jack('sendA'), delay.input, [[X + 2.5, 96, 24], [X - 5, 78, 20], [41, 62, 22]]);
    add('returnA', 'audio', delay.output, jack('returnA'), [[77, 63, 18], [82, 79, 12], [86.4, 98, 22]]);
    add('sendB', 'audio', jack('sendB'), reverb.input, [[X + 20.5, 96, 27], [84, 80.5, 26], [102, 68, 25]]);
    add('returnB', 'audio', reverb.output, jack('returnB'), [[138, 63.5, 20], [122, 81, 16], [102.4, 97, 24]]);
    add('main', 'audio', jack('main'), hide(speaker.behind), [[122, 118, 20], [140, 121, 12], [153, 124, 2]]);
    Object.assign(extra, { delay, reverb, speaker });
  } else {
    const machine = laptop(scene, 5, 2, 104);
    // Next to the leads that go up to the speakers, or over those of the effects
    cables.usb = usbLead(scene, machine.port, mix, sends ? [28, 28, 4] : [25, 25, 4], record ? 5 : 21);
    extra.laptop = machine;
  }
  if (record) {
    // Four leads side by side along the upper edge of the panel, then down to the effects
    const delay = slimEffect(scene, 160, 104, 'delay'), reverb = slimEffect(scene, 160, 163, 'reverb');
    add('sendA', 'audio', jack('sendA'), delay.input, [[57.5, 97, 18], [66, 88, 11], [85, 87, 7], [115, 87, 7], [146, 87, 7], [170, 90, 10], [183, 98, 18]]);
    add('returnA', 'audio', delay.output, jack('returnA'), [[164.5, 99, 18], [156, 91.6, 9], [144, 89.6, 7], [118, 89.6, 7], [97, 89.8, 11], [87.5, 95, 19]]);
    add('sendB', 'audio', jack('sendB'), reverb.input, [[69, 98, 17], [77, 92.6, 9], [90, 92.2, 7], [118, 92.2, 7], [142, 92.2, 7], [152.5, 97, 6], [156, 110, 4], [156.2, 135, 4], [160, 154, 4], [174, 156.6, 10], [183, 160, 18]]);
    add('returnB', 'audio', reverb.output, jack('returnB'), [[166, 161.5, 18], [157, 160, 9], [152.8, 146, 4], [152.6, 115, 4], [149, 98, 6], [139, 94.8, 7], [122, 94.8, 7], [107, 95, 10], [100.5, 99, 19]]);
    Object.assign(extra, { delay, reverb });
  }
  if (sends) {
    const speaker = monitor(scene, 159, 6);
    add('main', 'audio', jack('main'), hide(speaker.behind), [[121, 119, 19], [138, 123.5, 14], [152, 118, 9], [157, 101, 5], [157, 78, 0], [161, 56, -6]]);
    const box = mcc(scene, 162, Y);
    add('mcc', 'midi', box.out, jack('midi'), [[178, 118, 18], [163, 122, 14], [155, 136, 12], [151, 152, 16]]);
    Object.assign(extra, { speaker, mcc: { knobs: box.knobs } });
  }
  if (daw) {
    const pa = [cabinet(scene, 165, 3, 0.83), cabinet(scene, 165, 43, 0.83)];
    add('usb1', 'audio', jack('usb1'), hide(pa[0].behind), [[150, 170, 14], [155.4, 158, 6], [155.8, 130, 4], [156, 95, 4], [156.4, 60, 2], [159, 36, -3]]);
    add('usb2', 'audio', jack('usb2'), hide(pa[1].behind), [[151, 184.6, 14], [158.4, 172, 6], [159.8, 140, 4], [160, 105, 4], [160.4, 82, 0]]);
    const box = mcc(scene, 165, Y);
    add('mcc', 'midi', box.out, jack('midi'), [[181, 118, 18], [165, 122.5, 16], [156, 135, 15], [151, 152, 17]]);
    Object.assign(extra, { pa, mcc: { knobs: box.knobs } });
  }

  const wall = mesh(new THREE.PlaneGeometry(900, 900), new THREE.ShadowMaterial({ opacity: 0.25 }), 100, -100, WALL);
  wall.userData.wall = true;
  scene.add(wall);
  scene.traverse(object => {
    if (!object.isMesh) return;
    object.receiveShadow = true;
    object.castShadow = !object.userData.wall && !object.userData.flat;
  });

  const lines = Object.fromEntries((local ? ['dry', 'sendA', 'sendB', 'returnA', 'returnB'] : sends ? ['returns'] : record ? ['sendA', 'sendB'] : []).map(name => {
    const group = new THREE.Group();
    for (const points of TRACES[name]) group.add(ribbon(points, 0.85));
    group.visible = false;
    mix.root.add(group);
    return [name, group];
  }));

  return { scene, wall, lines, cables, mix, geometry: { sources: gear, knobs: mix.knobs, jacks: mix.jacks, usb: seen(mix.world(USB_PORT, 8)), ...extra } };
}

// ---- Drawing ----

// A lead as an SVG path: cubic pieces with the direction of the curve at every joint
function svgPath(curve, pieces) {
  const at = i => seen(curve.getPoint(i / pieces));
  const slope = i => {
    const e = 1e-3, t = i / pieces, a = seen(curve.getPoint(Math.max(0, t - e))), b = seen(curve.getPoint(Math.min(1, t + e)));
    const span = (Math.min(1, t + e) - Math.max(0, t - e)) * pieces * 3;
    return [(b[0] - a[0]) / span, (b[1] - a[1]) / span];
  };
  const pieceList = [at(0)];
  for (let i = 0; i < pieces; i++) {
    const [a, b, u, v] = [at(i), at(i + 1), slope(i), slope(i + 1)];
    pieceList.push([a[0] + u[0], a[1] + u[1], b[0] - v[0], b[1] - v[1], b[0], b[1]]);
  }
  return pieceList;
}

const round = value => (Array.isArray(value) ? value.map(round) : value && typeof value === 'object' && !value.isVector3 ? Object.fromEntries(Object.entries(value).filter(([, v]) => !v?.isVector3 && !(Array.isArray(v) && v[0]?.isVector3)).map(([k, v]) => [k, round(v)])) : typeof value === 'number' ? Math.round(value * 100) / 100 : value);

// Every few millimetres along the USB lead: x, y and its direction in degrees
function stops(curve, count) {
  return Array.from({ length: count }, (_, i) => {
    const t = (i + 0.5) / count, [x, y] = seen(curve.getPointAt(t)), [a, b] = seen(curve.getPointAt(t + 0.004)), [c, d] = seen(curve.getPointAt(t - 0.004));
    return [x, y, (Math.atan2(b - d, a - c) * 180) / Math.PI];
  });
}

export function createStudio(width, samples) {
  const [across, tall] = [SIZE.width + 2 * BLEED, SIZE.height + 2 * BLEED];
  const height = Math.round((width * tall) / across);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0, 0);
  renderer.autoClear = false;
  document.body.append(renderer.domElement);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;

  const camera = new THREE.OrthographicCamera(-BLEED, SIZE.width + BLEED, BLEED, -SIZE.height - BLEED, -400, 600);
  camera.rotation.x = -TILT;
  camera.updateMatrixWorld();

  const options = { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
  const single = new THREE.WebGLRenderTarget(width, height, { ...options, samples: 4 });
  const sum = new THREE.WebGLRenderTarget(width, height, { ...options, type: THREE.FloatType });
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = fragment => {
    const material = new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, scale: { value: 1 } },
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D map; uniform float scale; varying vec2 at; ${fragment}`,
      depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    });
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
    return { material, scene };
  };
  const adding = quad('void main() { gl_FragColor = texture2D(map, at) * scale; }');
  // Khronos neutral tone mapping, as in the 3D viewer
  const develop = quad(`
    vec3 neutral(vec3 c) {
      float x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04; c -= o;
      float p = max(c.r, max(c.g, c.b)), s = .76; if (p < s) return c;
      float d = 1. - s, n = 1. - d * d / (p + d - s); c *= n / p;
      return mix(c, vec3(n), 1. - 1. / (.15 * (p - n) + 1.));
    }
    void main() {
      vec4 t = texture2D(map, at);
      vec3 c = neutral(t.rgb / max(t.a, 1e-4) * scale);
      c = mix(1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, 12.92 * c, step(c, vec3(.0031308)));
      vec2 edge = min(at, 1. - at) * vec2(${across}., ${tall}.);
      gl_FragColor = vec4(c * t.a, t.a) * smoothstep(0., 12., min(edge.x, edge.y));
    }`);

  const light = (size, range) => {
    const made = new THREE.DirectionalLight(0xffffff, 1);
    made.castShadow = true;
    made.shadow.mapSize.set(size, size);
    Object.assign(made.shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: 10, far: 1400 });
    made.shadow.bias = -0.0004;
    made.shadow.normalBias = 0.12;
    made.target.position.set(SIZE.width / 2, -SIZE.height / 2, 0);
    return made;
  };
  const key = light(2048, 170), dome = light(2048, 170);
  const halton = (i, b) => { let f = 1, r = 0; for (let n = i; n > 0; n = Math.floor(n / b)) { f /= b; r += f * (n % b); } return r; };

  function render(view) {
    const { scene, wall, lines, cables, geometry } = build(view);
    scene.environment = environment;
    scene.environmentIntensity = 0.36;
    scene.add(key, key.target, dome, dome.target);
    key.intensity = 1.75;
    dome.intensity = 1.2;
    renderer.setRenderTarget(sum);
    renderer.clear();
    for (let i = 1; i <= samples; i++) {
      // A large softbox up on the left, and light from everywhere in front
      const [a, b, c, d] = [halton(i, 2), halton(i, 3), halton(i, 5), halton(i, 7)];
      key.position.copy(key.target.position).add(new THREE.Vector3(-210 + (a - 0.5) * 190, 330 + (b - 0.5) * 190, 430));
      const r = Math.sqrt(c) * 0.93, turn = d * Math.PI * 2;
      dome.position.copy(dome.target.position).add(new THREE.Vector3(Math.cos(turn) * r, Math.sin(turn) * r, Math.sqrt(1 - r * r)).multiplyScalar(600));
      camera.setViewOffset(width, height, halton(i, 11) - 0.5, halton(i, 13) - 0.5, width, height);
      renderer.setRenderTarget(single);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(sum);
      adding.material.uniforms.map.value = single.texture;
      adding.material.uniforms.scale.value = 1 / samples;
      renderer.render(adding.scene, quadCamera);
    }
    camera.clearViewOffset();
    const shoot = source => {
      renderer.setRenderTarget(null);
      renderer.clear();
      develop.material.uniforms.map.value = source.texture;
      develop.material.uniforms.scale.value = 1;
      renderer.render(develop.scene, quadCamera);
      return renderer.domElement.toDataURL('image/png');
    };
    const images = { [view]: shoot(sum) };

    // The printed lines that carry the signal, with everything in front of them cut out
    const cover = new THREE.MeshBasicMaterial({ colorWrite: false });
    const glow = new THREE.MeshBasicMaterial({ color: 0xff5a10 });
    wall.visible = false;
    scene.traverse(object => { if (object.isMesh) object.material = cover; });
    for (const [name, group] of Object.entries(lines)) {
      group.visible = true;
      group.traverse(object => { if (object.isMesh) object.material = glow; });
      renderer.setRenderTarget(single);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.clear();
      develop.material.uniforms.map.value = single.texture;
      renderer.render(develop.scene, quadCamera);
      images[`${view}-${name}`] = renderer.domElement.toDataURL('image/png');
      group.visible = false;
    }
    return { images, geometry: round({ ...geometry, ...(cables.usb && { usbStops: stops(cables.usb, Math.round(cables.usb.getLength() / 4.3)) }), leads: Object.fromEntries(Object.entries(cables).map(([id, curve]) => [id, svgPath(curve, 14)])) }) };
  }
  return { render };
}
