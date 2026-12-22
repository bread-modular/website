// Arrows that name the controls of a module: real 3D arrows, so they turn and
// zoom with it, each with a label (an element over the canvas) at its far end.
// They are notes, not parts: one flat colour and no shadow.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Callout } from './modules';

const COLOR = 0xc98a12;
const SHAFT = 0.5;          // radius, mm
const HEAD = { radius: 1.7, length: 4.6 };
const EDGE = 8;             // px between a label and the edge of the picture
const GAP = 5;              // px between an arrow and its label
const HIT = 14;             // px around an arrow that still count as on it

export interface CalloutEnd {
  point: THREE.Vector3;     // far end of the arrow with the module put together, in the world
  layer: string;
  side: number;             // -1: the label is on the left of it, 1: on the right
  room: number;             // px the label needs there
}

interface Frame {
  camera: THREE.Camera;
  width: number;
  height: number;
  top: number;              // px at the top and the bottom that the controls cover
  bottom: number;
  opacity: number;
  covered(point: THREE.Vector3, layer: string): boolean;
}

export function createCallouts(callouts: Callout[], elements: (HTMLElement | null)[], layerOf: (name: string) => THREE.Object3D) {
  const up = new THREE.Vector3(0, 1, 0);
  const items = callouts.map((callout, i) => {
    const near = new THREE.Vector3(callout.near[0], -callout.near[1], callout.near[2]);
    const far = new THREE.Vector3(callout.far[0], -callout.far[1], callout.far[2]);
    const [from, to] = callout.outward ? [near, far] : [far, near];
    const length = from.distanceTo(to);
    const shaft = new THREE.CylinderGeometry(SHAFT, SHAFT, length - HEAD.length, 16).translate(0, (length - HEAD.length) / 2, 0);
    const head = new THREE.ConeGeometry(HEAD.radius, HEAD.length, 24).translate(0, length - HEAD.length / 2, 0);
    const material = new THREE.MeshStandardMaterial({ color: COLOR, emissive: COLOR, emissiveIntensity: 0.45, roughness: 0.7, transparent: true });
    const arrow = new THREE.Mesh(mergeGeometries([shaft, head]), material);
    shaft.dispose();
    head.dispose();
    arrow.position.copy(from);
    arrow.quaternion.setFromUnitVectors(up, to.clone().sub(from).normalize());
    const layer = layerOf(callout.layer);
    layer.add(arrow);
    return { callout, element: elements[i], layer, near, far, arrow, material, side: Math.sign(far.x - near.x), width: 0, height: 0, a: new THREE.Vector2(), b: new THREE.Vector2(), shown: 0 };
  });
  const point = new THREE.Vector3();
  const toCamera = new THREE.Vector3();
  const normal = new THREE.Vector3();

  function measure() {
    for (const item of items) {
      item.width = item.element?.offsetWidth ?? 0;
      item.height = item.element?.offsetHeight ?? 0;
    }
  }

  return {
    measure,

    // Thin lines get lost on a small picture
    thicken(pixelsPerMm: number) {
      const scale = Math.max(1, 2.4 / (2 * SHAFT * pixelsPerMm));
      for (const { arrow } of items) arrow.scale.set(scale, 1, scale);
    },

    ends(): CalloutEnd[] {
      return items.map(({ callout, layer, far, side, width }) => ({
        point: layer.parent!.localToWorld(far.clone()), layer: callout.layer, side, room: width + GAP + EDGE,
      }));
    },

    place({ camera, width, height, top, bottom, opacity, covered }: Frame) {
      const placed: { x: number; y: number; width: number; height: number }[] = [];
      for (const item of items) {
        const { element, layer, near, far, arrow, material, side } = item;
        layer.localToWorld(point.copy(near));
        // Gone when its control is seen from the side or from behind
        toCamera.copy(camera.position).sub(point).normalize();
        normal.set(0, 0, 1).transformDirection(layer.matrixWorld);
        let shown = opacity * THREE.MathUtils.smoothstep(toCamera.dot(normal), 0.12, 0.35);
        if (shown && covered(point, item.callout.layer)) shown = 0;
        point.project(camera);
        item.a.set(((point.x + 1) / 2) * width, ((1 - point.y) / 2) * height);
        layer.localToWorld(point.copy(far)).project(camera);
        item.b.set(((point.x + 1) / 2) * width, ((1 - point.y) / 2) * height);
        material.opacity = shown;
        arrow.visible = shown > 0.01;

        // Zoomed in, a label stays in the picture as long as its control does
        const inside = item.a.x > 0 && item.a.x < width && item.a.y > 0 && item.a.y < height - bottom;
        const x = THREE.MathUtils.clamp(side < 0 ? item.b.x - GAP - item.width : item.b.x + GAP, EDGE, Math.max(EDGE, width - EDGE - item.width));
        const own = THREE.MathUtils.clamp(item.b.y - item.height / 2, top + EDGE, Math.max(top + EDGE, height - bottom - item.height));
        // Small pictures bring the rows close: move down a little, or give way
        let y = own;
        for (const other of placed) {
          if (x < other.x + other.width && other.x < x + item.width && y < other.y + other.height && other.y < y + item.height) y = other.y + other.height;
        }
        if (!inside || y - own > item.height * 0.8) shown = 0;
        item.shown = shown;
        if (shown) placed.push({ x, y, width: item.width, height: item.height });
        if (!element) continue;
        element.style.opacity = String(shown);
        element.style.visibility = shown > 0.01 ? 'visible' : 'hidden';   // also takes a button out of the tab order
        element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
    },

    // The callout whose arrow is at a place on the canvas
    hit(x: number, y: number): string | null {
      for (const { callout, a, b, shown } of items) {
        if (shown < 0.5) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = THREE.MathUtils.clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        if (Math.hypot(x - a.x - t * dx, y - a.y - t * dy) < HIT) return callout.id;
      }
      return null;
    },
  };
}

export type Callouts = ReturnType<typeof createCallouts>;
