// What the viewer shows of each module. The layers are the nodes of its .glb
// (export-assets.mjs) in panel millimetres: x right, y up, z out of the panel.

export type ViewerSlug = 'usb-power-15w' | 'multi-mix' | 'mcc';

// An arrow at a control, with a label. near and far are its ends in panel
// millimetres, but y down as on the drawings; it moves with its layer.
export interface Callout {
  id: string;
  name: string;
  detail?: string;
  knob?: number;                 // 0 is the first: its detail is the CC it sends in the chosen bank
  layer: string;
  near: [x: number, y: number, z: number];
  far: [x: number, y: number, z: number];
  outward?: boolean;             // points away from the control: a signal comes out
}

export interface ViewerModule {
  name: string;
  model: string;
  poster: string;
  explodedPoster: string;
  description: string;           // for screen readers
  inside: string;                // the same for the exploded view
  width: number;
  height: number;
  layers: Record<string, [x: number, y: number, z: number]>;   // where each layer goes when pulled apart
  labels: { layer: string; name: string; detail: string; x?: number; z?: number; lift?: number }[];   // x, z: where on the layer (else its middle); lift: px higher than usual, seen from the front
  labelRoom: number;             // px over the exploded module for the labels, where they fit
  assembled: { azimuth: number; polar: number };
  exploded: { azimuth: number; polar: number };
  // A second panel that comes with the module, shown first. It is thicker, which lifts the layers on it (mm)
  blank?: { layer: string; replaces: string; lift: Record<string, number>; poster: string; explodedPoster: string; description: string; inside: string };
  callouts?: Callout[];
  // The button with the callout 'bank' steps through these; every knob sends the next CC after first
  banks?: { name: string; first: number; led: [x: number, y: number, z: number] }[];
  bankLayer?: string;            // where the LEDs are
}

const files = (slug: ViewerSlug) => ({
  model: `/module-viewer/${slug}.glb`,
  poster: `/module-viewer/posters/${slug}.webp`,
  explodedPoster: `/module-viewer/posters/${slug}-exploded.webp`,
});

export const VIEWER_MODULES: Record<ViewerSlug, ViewerModule> = {
  'usb-power-15w': {
    ...files('usb-power-15w'),
    name: 'USB Power 15W',
    description: 'USB Power 15W, a 2 HP Eurorack power supply: a narrow black panel with a silver dot pattern, a USB-C socket and one circuit board on edge behind it',
    inside: 'Pulled apart: the front panel, two printed brackets, and the populated power board with its USB-C socket, converters, inductors and 16-pin power header',
    width: 9.8,
    height: 128.5,
    layers: { screws: [0, 0, 44], panel: [0, 0, 26], brackets: [-26, 0, 0], board: [0, 0, -16] },
    labels: [
      { layer: 'panel', name: 'Front panel', detail: '2 HP' },
      { layer: 'board', name: 'Power board', detail: '+12 V, −12 V, +5 V' },
    ],
    labelRoom: 40,
    assembled: { azimuth: 0.72, polar: 1.36 },
    exploded: { azimuth: 0.98, polar: 1.3 },
  },
  'multi-mix': {
    ...files('multi-mix'),
    name: 'Multi Mix',
    description: 'Multi Mix, a 20 HP Eurorack mixer: a black panel with silver and white signal-flow lines, 12 jacks, 15 knobs and a USB-C socket',
    inside: 'Pulled apart: knobs and nuts, the front panel, the processor board with the USB-C socket, and the mixer board with the jacks and pots on its front and the audio parts on its back',
    width: 101.3,
    height: 128.5,
    layers: { knobs: [0, 0, 58], nuts: [0, 0, 34], panel: [0, 0, 14], mcu: [0, 0, -36], carrier: [0, 0, -96] },
    labels: [
      { layer: 'panel', name: 'Front panel', detail: '20 HP' },
      { layer: 'mcu', name: 'Processor board', detail: 'CH32V307', lift: 38 },
      { layer: 'carrier', name: 'Mixer board', detail: 'PCM3168A codec', x: 88, z: -12 },
    ],
    labelRoom: 62,
    assembled: { azimuth: 0.48, polar: 1.32 },
    exploded: { azimuth: 0.86, polar: 1.22 },
  },
  'mcc': {
    ...files('mcc'),
    name: 'MCC',
    description: 'MCC, a 6 HP Eurorack CV to MIDI CC module: a black panel with white lettering, MIDI in and out jacks, four knobs with a CV jack beside each, a bank button and three red LEDs',
    inside: 'Pulled apart: knobs, button cap and jack nuts, the front panel, and one circuit board with the jacks, pots, button and LEDs on its front and the ATtiny1616 processor, op-amps and power header on its back',
    width: 30,
    height: 128.5,
    layers: { knobs: [0, 0, 50], nuts: [0, 0, 30], panel: [0, 0, 12], blank: [0, 0, 12], carrier: [0, 0, -34] },
    labels: [
      { layer: 'panel', name: 'Labelled panel', detail: '6 HP' },
      { layer: 'blank', name: 'Blank panel', detail: '3D printed' },
      { layer: 'carrier', name: 'Main board', detail: 'ATtiny1616', x: 22 },
    ],
    labelRoom: 84,
    assembled: { azimuth: 0.56, polar: 1.34 },
    exploded: { azimuth: 0.9, polar: 1.26 },
    blank: {
      layer: 'blank',
      replaces: 'panel',
      lift: { nuts: 0.4 },
      poster: '/module-viewer/posters/mcc-blank.webp',
      explodedPoster: '/module-viewer/posters/mcc-blank-exploded.webp',
      description: 'MCC, a 6 HP Eurorack CV to MIDI CC module, with its blank 3D-printed panel: a plain light plate without lettering, MIDI in and out jacks, four knobs with a CV jack beside each, a bank button and three red LEDs',
      inside: 'Pulled apart: knobs, button cap and jack nuts, the blank 3D-printed panel with its holes, and one circuit board with the jacks, pots, button and LEDs on its front and the ATtiny1616 processor, op-amps and power header on its back',
    },
    callouts: [
      { id: 'midi-in', name: 'MIDI IN', detail: 'Mono jack', layer: 'nuts', near: [4.6, 17, 3.4], far: [-15, 17, 10] },
      { id: 'midi-out', name: 'MIDI OUT', detail: 'Mono jack', layer: 'carrier', near: [26, 17, 3.4], far: [46, 17, 3.4], outward: true },
      ...[37, 58.25, 79.5, 100.75].map((y, knob): Callout => (
        { id: `knob-${knob + 1}`, name: `Knob ${knob + 1}`, knob, layer: 'knobs', near: [0.8, y, 15], far: [-15, y, 15] }
      )),
      { id: 'bank', name: 'Bank button', layer: 'knobs', near: [3.4, 114.4, 5], far: [-15, 117.5, 15] },
    ],
    // As in the stock firmware (modules/mcc/firmware/mcc/mcc.ino)
    banks: [
      { name: 'A', first: 20, led: [16.5, 114, 0] },
      { name: 'B', first: 27, led: [21.5, 114, 0] },
      { name: 'C', first: 85, led: [26.5, 114, 0] },
    ],
    bankLayer: 'carrier',
  },
};
