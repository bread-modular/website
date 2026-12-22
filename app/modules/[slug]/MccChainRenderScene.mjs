// Three MCCs patched into a Multi Mix, as a 3D scene. MccChainRender.mjs opens this
// file in a browser. The light, the camera and the leads are as in the Multi Mix
// workflows (SignalFlowRenderScene.mjs).
//
// Everything is placed in "picture millimetres": x right, y down. The camera looks
// slightly down on fronts that stand upright, without perspective.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// Upper left corners of the modules. Tall is for phones: there the Multi Mix is
// under the MCCs and fades out below its MIDI IN jack.
const VIEWS = {
  wide: { width: 226, height: 126, bleed: 12, fade: 10, mcc: [[0, 0], [40, 0], [80, 0]], mix: [124, 0] },
  tall: { width: 118, height: 225, bleed: 8, fade: 7, fadeBottom: 24, mcc: [[1, 0], [41, 0], [81, 0]], mix: [9.7, 143] },
};

// Jacks, knobs and LEDs, millimetres on the panels (lib/euro/panels.json)
const MIDI_IN = [8, 17], MIDI_OUT = [22.5, 17], MIX_MIDI_IN = [94.85, 67.9];
const KNOBS = [37, 58.25, 79.5, 100.75], LEDS = [16.5, 21.5, 26.5];
// How far the knobs of each MCC are turned from where they are in the model
const TURNS = [[0.5, -0.9, 0.2, 1.1], [-0.7, 0.4, 1.3, -0.3], [1.2, 0.1, -0.8, 0.6]];

const TILT = THREE.MathUtils.degToRad(12);
const COS = Math.cos(TILT), SIN = Math.sin(TILT);
const WALL = -15;
const up = (y, z = 0) => (-y + z * SIN) / COS;
const seen = v => [v.x, -(v.y * COS - v.z * SIN)];

const make = (color, roughness, metalness = 0, more = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, ...more });
const M = {
  steel: make(0xb9bbbf, 0.24, 1),
  print: make(0x151516, 0.78),
  midi: make(0x8a5cf0, 0.42, 0, { clearcoat: 0.35, clearcoatRoughness: 0.4 }),
  lit: new THREE.MeshBasicMaterial({ color: 0xff3a22 }),
};

const mesh = (geometry, material, x = 0, y = 0, z = 0) => {
  const made = new THREE.Mesh(geometry, material);
  made.position.set(x, y, z);
  return made;
};
const turned = (points, material, x, y) => {
  const made = mesh(new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), 48), material, x, y);
  made.rotation.x = Math.PI / 2;
  return made;
};

// ---- The modules ----

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load = async name => (await loader.loadAsync(`/public/module-viewer/${name}.glb`)).scene;

// Turns each knob on its own shaft: they are one mesh in the model
function turnKnobs(layer, turns) {
  layer.updateMatrix();
  layer.traverse(object => {
    if (!object.isMesh) return;
    object.updateWorldMatrix(true, false);
    const place = object.matrixWorld, back = place.clone().invert();
    const geometry = object.geometry = object.geometry.clone();
    const { position, normal } = geometry.attributes;
    const p = new THREE.Vector3(), n = new THREE.Vector3(), axis = new THREE.Vector3(0, 0, 1);
    const points = new Float32Array(position.count * 3), normals = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(place);
      n.fromBufferAttribute(normal, i);
      const knob = KNOBS.findIndex(y => Math.abs(p.y + y) < 7.5);
      if (knob >= 0) {
        p.x -= 8; p.y += KNOBS[knob];
        p.applyAxisAngle(axis, turns[knob]);
        p.x += 8; p.y -= KNOBS[knob];
        n.applyAxisAngle(axis, turns[knob]);
      }
      p.applyMatrix4(back).toArray(points, i * 3);
      n.toArray(normals, i * 3);
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  });
}

// An MCC with its plain black printed panel, and the LED of its bank lit
function mcc(model, i) {
  const root = model.clone(true);
  const plain = root.getObjectByName('blank') ?? root.getObjectByName('panel');
  if (plain.name === 'blank') root.getObjectByName('panel').removeFromParent();
  plain.traverse(object => { if (object.isMesh) object.material = M.print; });
  turnKnobs(root.getObjectByName('knobs'), TURNS[i]);
  const led = mesh(new THREE.SphereGeometry(1.5, 24, 12), M.lit, LEDS[i], -114, 0);
  const glow = mesh(new THREE.CircleGeometry(4.2, 40), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 at; void main() { at = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 at; void main() { float f = max(0., 1. - length(at)); gl_FragColor = vec4(1., .05, .02, f * f * .55); }',
  }), LEDS[i], -114, 0.9);
  led.userData.flat = glow.userData.flat = true;
  root.add(led, glow);
  return root;
}

// ---- Leads ----

const PLUG = 16.5;
const via = (x, y, z) => new THREE.Vector3(x, up(y, z), z);
const out = (jack, bend = 3) => [jack.clone().setZ(PLUG - 0.6), jack.clone().setZ(PLUG + bend)];

function plug({ x, y }) {
  const group = new THREE.Group();
  group.add(turned([[0, 2.9], [2.5, 2.9], [2.5, 3.8], [0, 3.8]], M.steel, x, y));
  group.add(turned([[0, 3.7], [3, 3.7], [3.15, 4.1], [3.15, 5], [2.95, 5.3], [3.05, 11], [2.6, 11.8], [2, 12.1], [1.75, PLUG], [0, PLUG]], M.midi, x, y));
  for (let i = 0; i < 3; i++) group.add(turned([[1.7, 12.9 + i * 1.1], [2.1, 13 + i * 1.1], [2.1, 13.4 + i * 1.1], [1.7, 13.6 + i * 1.1]], M.midi, x, y));
  return group;
}

// Where the arrows go on a lead, clear of its plugs: x, y and its direction in degrees
function arrows(curve, step) {
  const from = 15, room = curve.getLength() - 2 * from, count = Math.max(1, Math.round(room / step));
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = (from + (room * i) / count) / curve.getLength();
    const [x, y] = seen(curve.getPointAt(t)), [a, b] = seen(curve.getPointAt(t + 0.004)), [c, d] = seen(curve.getPointAt(t - 0.004));
    return [x, y, (Math.atan2(b - d, a - c) * 180) / Math.PI].map(n => Math.round(n * 100) / 100);
  });
}

// ---- The setup ----

async function build(name) {
  const view = VIEWS[name], scene = new THREE.Scene();
  const [small, large] = await Promise.all([load('mcc-v2'), load('multi-mix')]);
  const place = (root, [x, y]) => {
    root.position.set(x, up(y), 0);
    scene.add(root);
    return { jack: ([jx, jy]) => new THREE.Vector3(x + jx, up(y) - jy, 0), box: (w, h = 128.5) => [...seen(new THREE.Vector3(x, up(y), 0)), ...seen(new THREE.Vector3(x + w, up(y) - h, 0))] };
  };
  const units = view.mcc.map((at, i) => place(mcc(small, i), at));
  const mix = place(large, view.mix);

  const signal = units.map((unit, i) => {
    const from = unit.jack(MIDI_OUT), to = i < 2 ? units[i + 1].jack(MIDI_IN) : mix.jack(MIX_MIDI_IN);
    const [x0, y0] = seen(from), [x1, y1] = seen(to);
    let middle;
    if (i < 2) middle = [[x0 + 2.8, y0 + 7.6, 17], [x0 + 8, y0 + 10.6, 14], [x1 - 8, y1 + 10.6, 14], [x1 - 2.8, y1 + 7.6, 17]];
    // Between the IN jacks and the first row of knobs, which leaves both free
    else if (name === 'wide') middle = [[x0 + 7, y0 + 11, 16], [x0 + 14, y0 + 31, 11], [x0 + 24, 54.4, 9], [x0 + 45, 56.6, 8], [x1 - 20, 56.8, 8], [x1 - 10, 58.4, 9], [x1 - 6.4, 63.4, 13]];
    // Down beside the third MCC
    else middle = [[x0 + 8.4, y0 + 7, 15], [x0 + 12.4, y0 + 24, 6], [x0 + 12.6, y0 + 70, 2], [x0 + 12.6, y1 - 56, 3], [x0 + 12.6, y1 - 14, 9], [x1 + 7.6, y1 + 5, 15]];
    const curve = new THREE.CatmullRomCurve3([...out(from), ...middle.map(p => via(...p)), ...out(to).reverse()], false, 'centripetal');
    scene.add(plug(from), plug(to), mesh(new THREE.TubeGeometry(curve, 260, 1.15, 20), M.midi));
    return arrows(curve, i < 2 ? 6.5 : 18);
  });

  const wall = mesh(new THREE.PlaneGeometry(900, 900), new THREE.ShadowMaterial({ opacity: 0.25 }), 100, -100, WALL);
  wall.userData.wall = true;
  scene.add(wall);
  scene.traverse(object => {
    if (!object.isMesh) return;
    object.receiveShadow = true;
    object.castShadow = !object.userData.wall && !object.userData.flat;
  });
  const round = list => list.map(n => Math.round(n * 100) / 100);
  return {
    view, scene, geometry: {
      width: view.width, height: view.height, bleed: view.bleed,
      mcc: units.map(unit => round(unit.box(30))), mix: round(mix.box(101.3)), arrows: signal,
    },
  };
}

// ---- Drawing: the mean of many pictures, each with its light somewhere else ----

export async function render(name, width, samples) {
  const { view, scene, geometry } = await build(name);
  const { bleed } = view, across = view.width + 2 * bleed, tall = view.height + 2 * bleed;
  const height = Math.round((width * tall) / across);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0, 0);
  renderer.autoClear = false;
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.36;

  const camera = new THREE.OrthographicCamera(-bleed, view.width + bleed, bleed, -view.height - bleed, -400, 600);
  camera.rotation.x = -TILT;
  camera.updateMatrixWorld();

  const options = { type: THREE.FloatType, format: THREE.RGBAFormat };
  const single = new THREE.WebGLRenderTarget(width, height, { ...options, type: THREE.HalfFloatType, samples: 4 });
  const sum = new THREE.WebGLRenderTarget(width, height, options);
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = (map, scale, fragment) => new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, scale: { value: scale } },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D map; uniform float scale; varying vec2 at; ${fragment}`,
    depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  })));
  const adding = quad(single.texture, 1 / samples, 'void main() { gl_FragColor = texture2D(map, at) * scale; }');
  // Khronos neutral tone mapping, as in the 3D viewer
  const develop = quad(sum.texture, 1, `
    vec3 neutral(vec3 c) {
      float x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04; c -= o;
      float p = max(c.r, max(c.g, c.b)), s = .76; if (p < s) return c;
      float d = 1. - s, n = 1. - d * d / (p + d - s); c *= n / p;
      return mix(c, vec3(n), 1. - 1. / (.15 * (p - n) + 1.));
    }
    void main() {
      vec4 t = texture2D(map, at);
      vec3 c = neutral(t.rgb / max(t.a, 1e-4));
      c = mix(1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, 12.92 * c, step(c, vec3(.0031308)));
      vec2 edge = min(at, 1. - at) * vec2(${across}., ${tall}.);
      gl_FragColor = vec4(c * t.a, t.a) * smoothstep(0., ${view.fade}., min(edge.x, edge.y)) * smoothstep(0., ${view.fadeBottom ?? 1}., at.y * ${tall}.);
    }`);

  const light = intensity => {
    const made = new THREE.DirectionalLight(0xffffff, intensity);
    made.castShadow = true;
    made.shadow.mapSize.set(2048, 2048);
    Object.assign(made.shadow.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 10, far: 1400 });
    made.shadow.bias = -0.0004;
    made.shadow.normalBias = 0.12;
    made.target.position.set(view.width / 2, -view.height / 2, 0);
    scene.add(made, made.target);
    return made;
  };
  const key = light(1.75), dome = light(1.2);
  const halton = (i, b) => { let f = 1, r = 0; for (let n = i; n > 0; n = Math.floor(n / b)) { f /= b; r += f * (n % b); } return r; };

  renderer.setRenderTarget(sum);
  renderer.clear();
  for (let i = 1; i <= samples; i++) {
    // A large softbox up on the left, and light from everywhere in front
    const r = Math.sqrt(halton(i, 5)) * 0.93, turn = halton(i, 7) * Math.PI * 2;
    key.position.copy(key.target.position).add(new THREE.Vector3(-210 + (halton(i, 2) - 0.5) * 190, 330 + (halton(i, 3) - 0.5) * 190, 430));
    dome.position.copy(dome.target.position).add(new THREE.Vector3(Math.cos(turn) * r, Math.sin(turn) * r, Math.sqrt(1 - r * r)).multiplyScalar(600));
    camera.setViewOffset(width, height, halton(i, 11) - 0.5, halton(i, 13) - 0.5, width, height);
    renderer.setRenderTarget(single);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(sum);
    renderer.render(adding, flat);
  }
  renderer.setRenderTarget(null);
  renderer.clear();
  renderer.render(develop, flat);
  const image = renderer.domElement.toDataURL('image/png');
  renderer.dispose();
  return { image, geometry };
}
