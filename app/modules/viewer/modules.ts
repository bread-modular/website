// What the viewer shows of each module. The layers are the nodes of its .glb
// (export-assets.mjs) in panel millimetres: x right, y up, z out of the panel.

export type ViewerSlug = 'usb-power-15w' | 'multi-mix' | 'mcc';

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
    layers: { knobs: [0, 0, 50], nuts: [0, 0, 30], panel: [0, 0, 12], carrier: [0, 0, -34] },
    labels: [
      { layer: 'panel', name: 'Front panel', detail: '6 HP' },
      { layer: 'carrier', name: 'Main board', detail: 'ATtiny1616' },
    ],
    labelRoom: 52,
    assembled: { azimuth: 0.56, polar: 1.34 },
    exploded: { azimuth: 0.9, polar: 1.26 },
  },
};
