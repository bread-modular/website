// 3D scene of one module: the real boards and parts (public/module-viewer, see
// export-assets.mjs), put together or pulled apart along the way they mount.
// Draws only while something moves.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { createStage } from '@/app/components/euro/three/stage';
import { createCallouts, type Callouts } from './callouts';
import type { ViewerModule } from './modules';

export interface ViewerView {
  exploded: boolean;
  back: boolean;
}

export interface ModuleScene {
  setView(view: ViewerView): void;   // moves the camera to its place for that view
  rotate(azimuth: number, polar: number): void;
  zoom(factor: number): void;
  setBlank(blank: boolean): void;    // which of the two panels is on
  setCallouts(on: boolean): void;
  setBank(bank: number): void;       // lights its LED
  dispose(): void;
}

interface Options {
  signal: AbortSignal;
  labels: (HTMLElement | null)[];   // one per module.labels, placed over the canvas
  callouts: (HTMLElement | null)[]; // the same for module.callouts
  calloutRoot: HTMLElement | null;  // around them, gets data-compact where there is little room
  blank: boolean;
  calloutsOn: boolean;
  bank: number;
  onBank(): void;                   // the visitor pressed the arrow at the bank button
  onTouched(): void;                // the visitor moved the camera
  onLost(): void;                   // the WebGL context is gone
}

const LIFT = 9;             // the module floats this far over the floor, mm
const MOVE_TIME = 1.15;     // seconds from one view to the next
const INTRO_TIME = 1.7;
const INTRO_TURN = 0.6;
const BAR = 68;             // px at the bottom that the controls cover
const TOP_BAR = 52;         // px at the top that the choice of the panel covers
const LABEL = { width: 132, height: 46 };   // px one label takes
const MARGIN = 22;          // px kept free on the other sides
const FADE_TIME = 0.35;     // seconds for the callouts to come and go

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

export async function createModuleScene(container: HTMLElement, module: ViewerModule, options: Options): Promise<ModuleScene> {
  const response = await fetch(module.model, { signal: options.signal });
  if (!response.ok) throw new Error(`${module.model}: ${response.status}`);
  const data = await response.arrayBuffer();

  const stage = createStage(container, 200);
  const { renderer, scene, camera, sun } = stage;
  const canvas = renderer.domElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const textures = new Set<THREE.Texture>();
  const controls = new OrbitControls(camera, canvas);
  let frame = 0;
  let disposed = false;
  const observers: { disconnect(): void }[] = [];

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    observers.forEach(observer => observer.disconnect());
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('wheel', wheel, true);
    canvas.removeEventListener('pointerdown', pointerDown, true);
    canvas.removeEventListener('pointermove', pointerMove);
    canvas.removeEventListener('click', click);
    controls.dispose();
    scene.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    });
    textures.forEach(texture => texture.dispose());
    sun.shadow.dispose();
    stage.dispose();
  }

  function lost() {
    options.onLost();
  }
  // The wheel scrolls the page; with Ctrl or Cmd (a trackpad pinch) it zooms
  function wheel(event: WheelEvent) {
    controls.enableZoom = event.ctrlKey || event.metaKey;
  }
  const pressed = new THREE.Vector2();
  function pointerDown(event: PointerEvent) {
    controls.enableZoom = true;
    pressed.set(event.clientX, event.clientY);
  }
  const onBankArrow = (event: MouseEvent) => {
    const { left, top } = canvas.getBoundingClientRect();
    return callouts?.hit(event.clientX - left, event.clientY - top) === 'bank';
  };
  function pointerMove(event: PointerEvent) {
    if (event.pointerType === 'mouse' && !event.buttons) canvas.style.cursor = onBankArrow(event) ? 'pointer' : '';
  }
  // Not at the end of a drag
  function click(event: MouseEvent) {
    if (pressed.distanceTo({ x: event.clientX, y: event.clientY }) < 5 && onBankArrow(event)) options.onBank();
  }
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('wheel', wheel, { capture: true, passive: true });
  canvas.addEventListener('pointerdown', pointerDown, true);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('click', click);

  const root = new THREE.Group();
  const layers: { name: string; object: THREE.Object3D; offset: THREE.Vector3; box: THREE.Box3 }[] = [];
  const layerOf = (name: string) => layers.find(layer => layer.name === name)!;
  let callouts: Callouts | null = null;
  let light: THREE.Object3D | null = null;   // on the LED of the chosen bank
  try {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '');
    options.signal.throwIfAborted();
    const anisotropy = renderer.capabilities.getMaxAnisotropy();
    root.add(gltf.scene);
    root.position.set(-module.width / 2, module.height + LIFT, 0);
    scene.add(root);
    root.updateMatrixWorld(true);
    for (const [name, offset] of Object.entries(module.layers)) {
      const object = gltf.scene.getObjectByName(name);
      if (!object) throw new Error(`${module.model}: no ${name}`);
      object.traverse(child => {
        if (!(child instanceof THREE.Mesh)) return;
        child.castShadow = child.receiveShadow = true;
        const material = child.material as THREE.MeshStandardMaterial;
        for (const texture of [material.map, material.metalnessMap, material.roughnessMap]) {
          if (!texture) continue;
          texture.anisotropy = anisotropy;
          textures.add(texture);
        }
      });
      // Quantised meshes carry their own transform: move a group around them
      const box = new THREE.Box3().setFromObject(object);
      const group = new THREE.Group();
      object.parent!.add(group);
      group.add(object);
      layers.push({ name, object: group, offset: new THREE.Vector3(...offset), box });
    }
  } catch (error) {
    dispose();
    throw error;
  }

  if (module.callouts) callouts = createCallouts(module.callouts, options.callouts, name => layerOf(name).object);
  if (module.banks && module.bankLayer) {
    light = createLight();
    layerOf(module.bankLayer).object.add(light);
  }

  // The panels are black: light them from the front, and let the metal shine
  scene.environmentIntensity = 0.85;
  sun.position.set(-170, 620, 330);
  const front = new THREE.DirectionalLight(0xffffff, 1.1);
  front.position.set(180, 160, 420);
  const rear = new THREE.DirectionalLight(0xffffff, 1.5);
  rear.position.set(120, 260, -420);
  scene.add(front, rear);
  renderer.shadowMap.autoUpdate = false;

  controls.enableDamping = !reduced.matches;
  controls.dampingFactor = 0.12;
  controls.enablePan = false;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = 1.75;
  canvas.style.touchAction = 'pan-y';   // swipe up and down still scrolls the page

  // ---- Views ----

  const target = new THREE.Vector3();
  const pose = { azimuth: 0, polar: 0, distance: 1 };
  const centre = new THREE.Vector3();
  let view: ViewerView = { exploded: false, back: false };
  let spread = 0;        // 0 together, 1 apart
  let camMove: { t: number; time: number; from: typeof pose & { target: THREE.Vector3 } } | null = null;
  let spreadMove: { t: number; from: number } | null = null;
  let touched = false;
  let blank = options.blank;
  let calloutsOn = options.calloutsOn;
  let calloutFade = 0;
  const spherical = new THREE.Spherical();
  const offset = new THREE.Vector3();

  function applySpread() {
    for (const layer of layers) {
      layer.object.position.copy(layer.offset).multiplyScalar(ease(spread));
      if (blank) layer.object.position.z += module.blank?.lift[layer.name] ?? 0;
    }
    shiftPicture();
    renderer.shadowMap.needsUpdate = true;
  }

  // Small screens have no room for the labels
  const labelRoom = () => (container.clientWidth < 520 ? 0 : module.labelRoom);

  // Nor for the picture between the controls at the top
  const topRoom = () => (module.blank && container.clientWidth < 520 ? 34 : 0);

  // The controls cover the lower edge and the labels need room at the top: move
  // the middle of the picture between them
  function shiftPicture() {
    const width = container.clientWidth || 1, height = container.clientHeight || 1;
    camera.setViewOffset(width, height, 0, (BAR - MARGIN - topRoom() - ease(spread) * labelRoom()) / 2, width, height);
  }

  function applyBlank() {
    if (!module.blank) return;
    layerOf(module.blank.layer).object.visible = blank;
    layerOf(module.blank.replaces).object.visible = !blank;
  }

  function applyBank(bank: number) {
    const led = module.banks?.[bank]?.led;
    if (led) light?.position.set(led[0], -led[1], led[2]);
  }

  // Where the camera goes for a view: the closest place that shows every layer
  function frameView() {
    const { azimuth, polar } = view.exploded ? module.exploded : module.assembled;
    pose.azimuth = view.back ? Math.PI - azimuth : azimuth;
    pose.polar = polar;
    const width = container.clientWidth || 1, height = container.clientHeight || 1;
    const vertical = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const across = vertical * (width / height) * Math.max(0.3, 1 - (2 * MARGIN) / width);
    const down = vertical * Math.max(0.3, 1 - (BAR + MARGIN + topRoom() + (view.exploded ? labelRoom() : 0)) / height);
    const back = new THREE.Vector3().setFromSphericalCoords(1, pose.polar, pose.azimuth);
    const right = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, back).normalize();
    const up = new THREE.Vector3().crossVectors(back, right);
    const corners = layers.flatMap(({ box, offset: apart }) => Array.from({ length: 8 }, (_, i) => new THREE.Vector3(
      i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z,
    ).addScaledVector(apart, view.exploded ? 1 : 0)));
    new THREE.Box3().setFromPoints(corners).getCenter(centre);
    // The arrows, with the width of their labels beyond them
    const ends = callouts && calloutsOn && !view.back ? callouts.ends() : [];
    for (const { point, layer } of ends) if (view.exploded) point.add(layerOf(layer).offset);
    const passes = ends.length ? 10 : 4;
    for (let pass = 0; pass < passes; pass++) {
      let left = 0, rightmost = 0, low = 0, high = 0;
      pose.distance = 0;
      for (const corner of corners) {
        offset.copy(corner).sub(centre);
        const depth = offset.dot(back);
        pose.distance = Math.max(pose.distance, depth + Math.abs(offset.dot(right)) / across, depth + Math.abs(offset.dot(up)) / down);
      }
      for (const { point, side, room } of ends) {
        offset.copy(point).sub(centre);
        const x = offset.dot(right) * side;
        if (x > 0) pose.distance = Math.max(pose.distance, offset.dot(back) + x / (vertical * (width / height) * Math.max(0.2, 1 - (2 * room) / width)));
      }
      if (pass === passes - 1) break;
      // Centre what is seen, not the box around it
      for (const corner of corners) {
        offset.copy(corner).sub(centre);
        const scale = pose.distance / (pose.distance - offset.dot(back));
        const x = offset.dot(right) * scale, y = offset.dot(up) * scale;
        left = Math.min(left, x); rightmost = Math.max(rightmost, x);
        low = Math.min(low, y); high = Math.max(high, y);
      }
      const mmPerPixel = (2 * vertical * pose.distance) / height;
      for (const { point, side, room } of ends) {
        offset.copy(point).sub(centre);
        const x = (offset.dot(right) * pose.distance) / (pose.distance - offset.dot(back)) + side * room * mmPerPixel;
        left = Math.min(left, x); rightmost = Math.max(rightmost, x);
      }
      centre.addScaledVector(right, (left + rightmost) / 2).addScaledVector(up, (low + high) / 2);
    }
    target.copy(centre);
    callouts?.thicken(height / (2 * vertical * pose.distance));
    controls.minDistance = pose.distance * 0.3;
    controls.maxDistance = pose.distance * 1.8;
  }

  function place(at: typeof pose, look: THREE.Vector3) {
    controls.target.copy(look);
    camera.position.setFromSphericalCoords(at.distance, at.polar, at.azimuth).add(look);
  }

  function moveCamera(time: number) {
    if (reduced.matches) {
      camMove = null;
      place(pose, target);
    } else {
      spherical.setFromVector3(offset.copy(camera.position).sub(controls.target));
      // The short way round
      const turn = THREE.MathUtils.euclideanModulo(spherical.theta - pose.azimuth + Math.PI, Math.PI * 2) - Math.PI;
      camMove = { t: 0, time, from: { azimuth: pose.azimuth + turn, polar: spherical.phi, distance: spherical.radius, target: controls.target.clone() } };
    }
    invalidate();
  }

  // ---- Labels of the layers, in the exploded view ----

  const anchor = new THREE.Vector3();
  function placeLabels() {
    const width = container.clientWidth, height = container.clientHeight;
    const shown = labelRoom() ? THREE.MathUtils.smoothstep(spread, 0.6, 1) : 0;
    const placed: { x: number; y: number }[] = [];
    module.labels.forEach((label, i) => {
      const element = options.labels[i];
      const layer = layers[Object.keys(module.layers).indexOf(label.layer)];
      if (!element || !layer) return;
      const on = shown && layer.object.visible;
      element.style.opacity = String(on ? shown : 0);
      if (!on) return;
      anchor.set((layer.box.min.x + layer.box.max.x) / 2, layer.box.max.y, (layer.box.min.z + layer.box.max.z) / 2).add(layer.object.position);
      if (label.x !== undefined) anchor.x = label.x + root.position.x;
      if (label.z !== undefined) anchor.z = label.z + layer.object.position.z;
      anchor.project(camera);
      const x = ((anchor.x + 1) / 2) * width, y = ((1 - anchor.y) / 2) * height;
      // Lift a label over the ones it would cover
      let lift = view.back ? 0 : label.lift ?? 0;
      for (const other of placed) {
        if (Math.abs(other.x - x) < LABEL.width && Math.abs(other.y - (y - lift)) < LABEL.height) lift = y - other.y + LABEL.height;
      }
      placed.push({ x, y: y - lift });
      element.style.transform = `translate(${x}px, ${y}px)`;
      element.style.setProperty('--lift', `${lift}px`);
    });
  }

  // Behind the panel, as the jacks on the board are in the exploded view
  const sight = new THREE.Ray();
  const slab = new THREE.Box3();
  function covered(point: THREE.Vector3, layer: string) {
    if (!module.blank || layer !== 'carrier' || spread < 0.05) return false;
    const { box, object } = layerOf(blank ? module.blank.layer : module.blank.replaces);
    slab.copy(box).translate(object.position);
    sight.set(point, offset.copy(camera.position).sub(point).normalize());
    return sight.intersectsBox(slab);
  }

  function placeCallouts() {
    if (!callouts) return;
    camera.updateMatrixWorld();
    root.updateMatrixWorld();
    callouts.place({ camera, width: container.clientWidth, height: container.clientHeight, top: module.blank ? TOP_BAR : 0, bottom: BAR - 4, opacity: calloutFade, covered });
  }

  // ---- Drawing ----

  let last = 0;
  let visible = true;

  function invalidate() {
    if (frame || disposed || !visible) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    frame = 0;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (spreadMove) {
      spreadMove.t = Math.min(1, spreadMove.t + dt / MOVE_TIME);
      spread = THREE.MathUtils.lerp(spreadMove.from, view.exploded ? 1 : 0, spreadMove.t);
      if (spreadMove.t === 1) spreadMove = null;
      applySpread();
    }
    if (camMove) {
      camMove.t = Math.min(1, camMove.t + dt / camMove.time);
      const k = ease(camMove.t), { from } = camMove;
      place({
        azimuth: THREE.MathUtils.lerp(from.azimuth, pose.azimuth, k),
        polar: THREE.MathUtils.lerp(from.polar, pose.polar, k),
        distance: THREE.MathUtils.lerp(from.distance, pose.distance, k),
      }, offset.copy(from.target).lerp(target, k).clone());
      if (camMove.t === 1) camMove = null;
    }
    const fading = Boolean(callouts) && calloutFade !== Number(calloutsOn);
    if (fading) {
      const step = reduced.matches ? 1 : dt / FADE_TIME;
      calloutFade = THREE.MathUtils.clamp(calloutFade + (calloutsOn ? step : -step), 0, 1);
    }
    const drifting = controls.update();
    placeCallouts();
    renderer.render(scene, camera);
    placeLabels();
    if (spreadMove || camMove || drifting || fading) {
      if (!disposed && visible && !frame) frame = requestAnimationFrame(tick);
    }
  }

  function touch() {
    camMove = null;
    if (!touched) {
      touched = true;
      options.onTouched();
    }
    invalidate();
  }
  controls.addEventListener('start', touch);
  controls.addEventListener('change', invalidate);

  function resize() {
    const width = container.clientWidth, height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    shiftPicture();
    options.calloutRoot?.toggleAttribute('data-compact', width < 520 || height < 600);
    callouts?.measure();
  }

  function setView(next: ViewerView) {
    if (next.exploded !== view.exploded) {
      if (reduced.matches) {
        spread = next.exploded ? 1 : 0;
        view = next;
        applySpread();
      } else {
        spreadMove = { t: 0, from: spread };
      }
    }
    view = next;
    touched = false;
    frameView();
    moveCamera(MOVE_TIME);
  }

  resize();
  applyBlank();
  applyBank(options.bank);
  frameView();
  applySpread();
  if (reduced.matches) {
    place(pose, target);
  } else {
    place({ ...pose, azimuth: pose.azimuth + (pose.azimuth < 0 ? -INTRO_TURN : INTRO_TURN), distance: pose.distance * 1.12 }, target);
    moveCamera(INTRO_TIME);
  }

  const resizeObserver = new ResizeObserver(() => {
    resize();
    // Keep the camera where the visitor put it, but follow the new shape otherwise
    frameView();
    if (!touched && !camMove) place(pose, target);
    invalidate();
  });
  resizeObserver.observe(container);
  const intersectionObserver = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    invalidate();
  });
  intersectionObserver.observe(container);
  observers.push(resizeObserver, intersectionObserver);

  // Everything is on the GPU before the picture gives way to the scene
  renderer.compile(scene, camera);
  textures.forEach(texture => renderer.initTexture(texture));
  controls.update();
  renderer.shadowMap.needsUpdate = true;
  placeCallouts();
  renderer.render(scene, camera);
  invalidate();

  return {
    setView,
    rotate(azimuth, polar) {
      touch();
      spherical.setFromVector3(offset.copy(camera.position).sub(controls.target));
      spherical.theta += azimuth;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi + polar, controls.minPolarAngle, controls.maxPolarAngle);
      camera.position.setFromSpherical(spherical).add(controls.target);
      invalidate();
    },
    zoom(factor) {
      touch();
      offset.copy(camera.position).sub(controls.target);
      offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance));
      camera.position.copy(controls.target).add(offset);
      invalidate();
    },
    setBlank(next) {
      if (blank === next) return;
      blank = next;
      applyBlank();
      applySpread();
      invalidate();
    },
    setCallouts(on) {
      if (calloutsOn === on) return;
      calloutsOn = on;
      frameView();
      if (!touched) moveCamera(MOVE_TIME / 2);
      invalidate();
    },
    setBank(bank) {
      applyBank(bank);
      callouts?.measure();
      invalidate();
    },
    dispose,
  };
}

// A lit 3 mm LED: its dome, and a glow on the panel around it
function createLight() {
  const light = new THREE.Group();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.56, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).translate(0, 0, -1.5),
    new THREE.MeshBasicMaterial({ color: 0xff6a55, toneMapped: false }),
  );
  const disc = new THREE.CircleGeometry(3.4, 32);
  const colors = new Float32Array(disc.attributes.position.count * 4).fill(1);
  for (let i = 0; i < colors.length; i += 4) colors.set([1, 0.12, 0.06, i ? 0 : 0.85], i);
  disc.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  const glow = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }));
  glow.position.z = 0.5;
  light.add(dome, glow);
  return light;
}
