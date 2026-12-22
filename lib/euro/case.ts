// 3D printed Eurorack case: options, print files and the rules that turn a
// configuration into a print list. Shared by the configurator, the JSON API
// and the Markdown page, so people and agents get the same answer.

export const STL_BASE = '/case/stl';

export type LayoutId = 'single' | 'docked' | 'double' | 'angled' | 'double-tier' | 'quad' | 'studio';
export type StandId = 'bolt' | 'quick';
export type CoverId = 'solid' | 'grill' | 'honeycomb' | 'diamonds' | 'louvres' | 'perforated';
export type ColorId = 'black' | 'graphite' | 'white' | 'orange' | 'blue' | 'green';

export interface CaseConfig {
  layout: LayoutId;
  stand: StandId;   // side stand of a tilted layout; 'bolt' where there is nothing to choose
  front: CoverId;
  back: CoverId;
  cable: boolean;
  dock: boolean;    // Single only: the two dock covers that join it to another Single
  color: ColorId;
}

// What the 3D preview can show or highlight on its own: printed parts by role,
// the hardware, the modules, and the Single a dock kit joins this one to, which is
// not part of the print list.
export type CaseTag =
  | 'side' | 'middle' | 'rail' | 'cover' | 'dock-receiver' | 'dock-slider' | 'bottom' | 'stand' | 'cleat' | 'thumbscrew' | 'brace' | 'cable-cover' | 'cable-comb'
  | 'spacer-top' | 'spacer-end' | 'spacer-bottom' | 'spacer-stand'
  | 'screw-rail' | 'screw-bottom' | 'screw-stand'
  | 'bus' | 'modules' | 'other-case';

// How the 3D preview lays the parts out: the built case, the printed parts on
// print beds, parts on the table before they are joined, or the hardware to order.
export type CaseArrange = 'built' | 'beds' | 'table' | 'hardware';

// Where the preview has the second row of a case that comes apart (docked, or on
// the quick-release stand): away from its place, or sliding into it.
export type CaseSecondRow = 'apart' | 'join';

export interface CaseLayout {
  id: LayoutId;
  name: string;
  tagline: string;
  description: string;
  cases: number;
  hp: number;
  rows: number;         // rail rows: a row is one or two cases wide
  tilted: boolean;      // has a row that leans back on the side stand
  stands: StandId[];    // side stands it can take, the default first
  prototype?: boolean;  // checked in CAD only, not test-printed yet
  braces: number;       // top braces it needs: one over every middle frame, wherever two cases sit side by side
  covers: number;       // front covers, and as many back covers: the two rows of a fused set have none between them, docked cases have the dock there
  cableHolders: number; // cable holders it can take on the bolt-on stand (0 = not available)
  dockKit?: boolean;    // can take the dock covers that join it to a case someone already has
}

export const CASE_LAYOUTS: CaseLayout[] = [
  {
    id: 'single', name: 'Single', tagline: '1 case · 42 HP',
    description: 'One 42 HP skiff. Two side panels, two rails, a bottom plate and two slide-in covers.',
    cases: 1, hp: 42, rows: 1, tilted: false, stands: [], braces: 0, covers: 1, cableHolders: 0, dockKit: true,
  },
  {
    id: 'docked', name: 'Docked', tagline: '2 cases · 84 HP',
    description: 'Two complete Single cases flat on the desk, one behind the other. Two dock covers slide into each other and hold them 8 mm apart. Lift the rear case to separate them.',
    cases: 2, hp: 84, rows: 2, tilted: false, stands: [], prototype: true, braces: 0, covers: 1, cableHolders: 0,
  },
  {
    id: 'double', name: 'Double', tagline: '2 cases · 84 HP',
    description: 'Two cases side by side. One shared middle frame replaces the two inner side panels.',
    cases: 2, hp: 84, rows: 1, tilted: false, stands: [], braces: 1, covers: 2, cableHolders: 0,
  },
  {
    id: 'angled', name: 'Two tier', tagline: '2 cases · 84 HP',
    description: 'One case flat and one leaning back behind it on two side stands: screwed on at 60 degrees, or quick release at 70 degrees.',
    cases: 2, hp: 84, rows: 2, tilted: true, stands: ['bolt', 'quick'], braces: 0, covers: 2, cableHolders: 1,
  },
  {
    id: 'double-tier', name: 'Double two tier', tagline: '4 cases · 168 HP',
    description: 'Two Double cases: one flat on the desk and one leaning back behind it on two side stands. Screwed on at 60 degrees, or quick release at 70 degrees.',
    cases: 4, hp: 168, rows: 2, tilted: true, stands: ['bolt', 'quick'], braces: 2, covers: 4, cableHolders: 2,
  },
  {
    id: 'quad', name: 'Quad', tagline: '4 cases · 168 HP',
    description: 'Four cases, two by two in one plane. The side panels and the middle frame are fused end to end, and the inside is open from the front row to the rear row.',
    cases: 4, hp: 168, rows: 2, tilted: false, stands: [], braces: 2, covers: 2, cableHolders: 0,
  },
  {
    id: 'studio', name: 'Studio', tagline: '6 cases · 252 HP',
    description: 'A double row flat on the desk with a quad set leaning back behind it on two side stands: screwed on at 60 degrees, or quick release at 70 degrees.',
    cases: 6, hp: 252, rows: 3, tilted: true, stands: ['bolt', 'quick'], braces: 3, covers: 4, cableHolders: 2,
  },
];

export interface CaseStand {
  id: StandId;
  name: string;
  tilt: number;         // degrees the upper row leans back
  gap: number;          // mm of clear space between the lower row and the one above it
  description: string;
}

export const CASE_STANDS: CaseStand[] = [
  {
    id: 'bolt', name: 'Screw-on', tilt: 60, gap: 19,
    description: 'Two plates fixed with 16 screws. For a case that stays on the desk.',
  },
  {
    id: 'quick', name: 'Quick release', tilt: 70, gap: 51,
    description: 'Plates slide on and lock by hand. Comes apart without tools, for a case you take with you.',
  },
];

export const CASE_COVERS: { id: CoverId; name: string }[] = [
  { id: 'solid', name: 'Solid' },
  { id: 'grill', name: 'Grill' },
  { id: 'honeycomb', name: 'Honeycomb' },
  { id: 'diamonds', name: 'Diamonds' },
  { id: 'louvres', name: 'Louvres' },
  { id: 'perforated', name: 'Perforated' },
];

// Preview colours only: the files are the same whatever filament you print.
export const CASE_COLORS: { id: ColorId; name: string; hex: string }[] = [
  { id: 'black', name: 'Black', hex: '#1b1b1d' },
  { id: 'graphite', name: 'Graphite', hex: '#5b5f66' },
  { id: 'white', name: 'White', hex: '#eceae4' },
  { id: 'orange', name: 'Orange', hex: '#e8702a' },
  { id: 'blue', name: 'Blue', hex: '#2f6fde' },
  { id: 'green', name: 'Green', hex: '#3f8f5b' },
];

export const DEFAULT_CASE_CONFIG: CaseConfig = {
  layout: 'single',
  stand: 'bolt',
  front: 'honeycomb',
  back: 'solid',
  cable: false,
  dock: false,
  color: 'black',
};

interface PartFile {
  name: string;
  bytes: number;
}

const PARTS = {
  'side-panel-left': { name: 'Side panel, left', bytes: 177084 },
  'side-panel-right': { name: 'Side panel, right', bytes: 163484 },
  'rail': { name: 'Rail', bytes: 577984 },
  'bottom-plate': { name: 'Bottom plate', bytes: 415884 },
  'cover-solid': { name: 'Cover, solid', bytes: 1484 },
  'cover-grill': { name: 'Cover, grill', bytes: 852884 },
  'cover-honeycomb': { name: 'Cover, honeycomb', bytes: 144284 },
  'cover-diamonds': { name: 'Cover, diamonds', bytes: 118484 },
  'cover-louvres': { name: 'Cover, louvres', bytes: 33484 },
  'cover-perforated': { name: 'Cover, perforated', bytes: 3633684 },
  'middle-frame': { name: 'Middle frame', bytes: 109984 },
  'fused-side-left': { name: 'Fused side panel, left', bytes: 354284 },
  'fused-side-right': { name: 'Fused side panel, right', bytes: 326284 },
  'fused-middle': { name: 'Fused middle frame', bytes: 192584 },
  'joiner-left': { name: 'Stand plate, left', bytes: 585784 },
  'joiner-right': { name: 'Stand plate, right', bytes: 585784 },
  'top-brace-6hp': { name: 'Top brace', bytes: 2883084 },
  'cable-holder-cover': { name: 'Cable holder cover', bytes: 17484 },
  'cable-holder-comb-60': { name: 'Cable holder comb', bytes: 251884 },
  'dock-receiver-cover': { name: 'Dock cover, receiver', bytes: 91484 },
  'dock-slider-cover': { name: 'Dock cover, slider', bytes: 55684 },
  'quick-stand-left': { name: 'Quick-release plate, left', bytes: 707384 },
  'quick-stand-right': { name: 'Quick-release plate, right', bytes: 707384 },
  'quick-cleat': { name: 'Cleat', bytes: 256984 },
  'quick-thumbscrew': { name: 'Thumbscrew', bytes: 524384 },
  // Small test pieces to print before the real parts
  'dock-fit-receiver': { name: 'Dock fit test, receiver', bytes: 46084 },
  'dock-fit-slider': { name: 'Dock fit test, slider', bytes: 28184 },
  'quick-fit-cleat': { name: 'Stand fit test, cleat', bytes: 50184 },
  'quick-fit-channel': { name: 'Stand fit test, channel', bytes: 291184 },
} satisfies Record<string, PartFile>;

export type PartId = keyof typeof PARTS;

export interface BomLine {
  id: PartId;
  name: string;
  qty: number;
  file: string;   // file name, e.g. rail.stl
  url: string;    // path on this site
  bytes: number;
  note?: string;
}

export function getCaseLayout(id: LayoutId): CaseLayout {
  return CASE_LAYOUTS.find(l => l.id === id) ?? CASE_LAYOUTS[0];
}

// The side stand of a case, or null when it lies flat
export function getCaseStand(config: CaseConfig): CaseStand | null {
  const layout = getCaseLayout(config.layout);
  if (!layout.stands.length) return null;
  const id = layout.stands.includes(config.stand) ? config.stand : layout.stands[0];
  return CASE_STANDS.find(stand => stand.id === id)!;
}

// Cable holders a case can take. The comb is made for a back cover at 60 degrees:
// on the 70 degree stand it would sit at the wrong angle.
export function cableHoldersFor(config: CaseConfig): number {
  return getCaseStand(config)?.id === 'bolt' ? getCaseLayout(config.layout).cableHolders : 0;
}

// The Single with the dock covers for another Single
export function hasDockKit(config: CaseConfig): boolean {
  return config.dock && !!getCaseLayout(config.layout).dockKit;
}

// Two cases that slide into each other: both in the print list, or this one and one from before
export function hasDock(config: CaseConfig): boolean {
  return config.layout === 'docked' || hasDockKit(config);
}

function pick<T extends string>(value: string | null | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

// Builds a valid configuration from query parameters. Unknown values fall back
// to the defaults, and extras a layout can't take are switched off. The top
// brace is not an option: a layout with cases side by side always has it.
export function parseCaseConfig(params: URLSearchParams): CaseConfig {
  const d = DEFAULT_CASE_CONFIG;
  const config: CaseConfig = {
    layout: pick(params.get('layout'), CASE_LAYOUTS.map(l => l.id), d.layout),
    stand: pick(params.get('stand'), CASE_STANDS.map(s => s.id), d.stand),
    front: pick(params.get('front'), CASE_COVERS.map(c => c.id), d.front),
    back: pick(params.get('back'), CASE_COVERS.map(c => c.id), d.back),
    cable: params.get('cable') === '1',
    dock: params.get('dock') === '1',
    color: pick(params.get('color'), CASE_COLORS.map(c => c.id), d.color),
  };
  return normalizeCaseConfig(config);
}

export function normalizeCaseConfig(config: CaseConfig): CaseConfig {
  return {
    ...config,
    stand: getCaseStand(config)?.id ?? DEFAULT_CASE_CONFIG.stand,
    cable: config.cable && cableHoldersFor(config) > 0,
    dock: hasDockKit(config),
  };
}

export function caseConfigToQuery(config: CaseConfig): string {
  const params = new URLSearchParams({ layout: config.layout, front: config.front, back: config.back });
  if (config.stand !== DEFAULT_CASE_CONFIG.stand) params.set('stand', config.stand);
  if (config.cable) params.set('cable', '1');
  if (config.dock) params.set('dock', '1');
  if (config.color !== DEFAULT_CASE_CONFIG.color) params.set('color', config.color);
  return params.toString();
}

export function getCaseBom(input: CaseConfig): BomLine[] {
  const config = normalizeCaseConfig(input);
  const layout = getCaseLayout(config.layout);
  const qty = new Map<PartId, number>();
  const notes = new Map<PartId, string>();
  const add = (id: PartId, n: number, note?: string) => {
    if (n <= 0) return;
    qty.set(id, (qty.get(id) ?? 0) + n);
    if (note) notes.set(id, note);
  };

  // Panels that hold the rails
  if (config.layout === 'single') {
    add('side-panel-left', 1);
    add('side-panel-right', 1);
  } else if (config.layout === 'double') {
    add('side-panel-left', 1);
    add('side-panel-right', 1);
    add('middle-frame', 1, 'Replaces the two inner side panels');
  } else if (config.layout === 'docked' || config.layout === 'angled') {
    add('side-panel-left', 2);
    add('side-panel-right', 2);
  } else if (config.layout === 'double-tier') {
    add('side-panel-left', 2);
    add('side-panel-right', 2);
    add('middle-frame', 2, 'One per row. Replaces the two inner side panels');
  } else if (config.layout === 'quad') {
    add('fused-side-left', 1, 'Two left side panels in one piece');
    add('fused-side-right', 1, 'Two right side panels in one piece');
    add('fused-middle', 1, 'Two middle frames in one piece');
  } else {
    add('side-panel-left', 1, 'Lower row');
    add('side-panel-right', 1, 'Lower row');
    add('middle-frame', 1, 'Lower row');
    add('fused-side-left', 1, 'Upper set');
    add('fused-side-right', 1, 'Upper set');
    add('fused-middle', 1, 'Upper set');
  }

  add('rail', layout.cases * 2, 'Front and back rail are the same part');
  add('bottom-plate', layout.cases);

  const holders = config.cable ? cableHoldersFor(config) : 0;
  add(`cover-${config.front}`, layout.covers);
  add(`cover-${config.back}`, layout.covers - holders - (config.dock ? 1 : 0));   // the dock receiver closes the back of a Single
  if (config.layout === 'docked') {
    add('dock-receiver-cover', 1, 'Back cover of the front case');
    add('dock-slider-cover', 1, 'Front cover of the rear case');
  } else if (config.dock) {
    add('dock-receiver-cover', 1, 'Replaces the back cover of this case');
    add('dock-slider-cover', 1, 'Replaces the front cover of your other Single');
  }

  if (config.stand === 'quick') {
    add('quick-stand-left', 1);
    add('quick-stand-right', 1);
    add('quick-cleat', 4, config.layout === 'studio'
      ? 'Stay on the cases: two on the lower row, two on the front row of the upper set'
      : 'Stay on the cases, one on every outer side');
    add('quick-thumbscrew', 4, 'Lock the plates to the cleats');
  } else if (layout.tilted) {
    add('joiner-left', 1);
    add('joiner-right', 1);
  }
  add('top-brace-6hp', layout.braces, 'Required. Goes on top of the modules, across the middle frame');
  if (holders) {
    add('cable-holder-cover', holders, 'Replaces the back cover of the top row');
    add('cable-holder-comb-60', holders, 'Clips into the cover, no screws');
  }

  return [...qty.entries()].map(([id, n]) => bomLine(id, n, notes.get(id)));
}

function bomLine(id: PartId, qty: number, note?: string): BomLine {
  return { id, name: PARTS[id].name, qty, file: `${id}.stl`, url: `${STL_BASE}/${id}.stl`, bytes: PARTS[id].bytes, note };
}

// Test pieces to print before the real parts. They are no part of the case.
export function getCaseFitTests(config: CaseConfig): BomLine[] {
  if (hasDock(config)) return [bomLine('dock-fit-receiver', 1), bomLine('dock-fit-slider', 1)];
  if (getCaseStand(config)?.id === 'quick') {
    return [bomLine('quick-fit-cleat', 1), bomLine('quick-fit-channel', 1, 'Test it with one of the four thumbscrews')];
  }
  return [];
}

// What to know before printing a part that is not test-printed yet
export function getPrototypeNote(config: CaseConfig): string | null {
  return hasDock(config)
    ? 'The dock is checked in CAD, but not test-printed or load-rated. Print the two fit tests first. Both cases must stand on the desk: never lift, hang or stack them by the dock.'
    : null;
}

export interface HardwareLine {
  qty: number | null;   // null: as many as you need
  item: string;
  use: string;
  kind: 'spacer' | 'screw' | 'nut' | 'foot' | 'glue';
  label: string;        // short name and what to look for, for the 3D preview
  detail: string;
  length?: number;      // screws: mm under the head
  optional?: boolean;
}

export const RAIL_SOCKETS = 21;   // module screw positions per rail, one every 2 HP

// Bottom plates that stand on the desk: on a tilted layout only the lower row does.
export function groundPlates(layout: CaseLayout): number {
  if (!layout.tilted) return layout.cases;
  return layout.cases / layout.rows;
}

// Screws, spacers and feet for a configuration. The counts follow the case
// generator of the hardware repo: a rail end is only screwed at an outer side
// panel, and every case has four bottom screws.
export function getCaseHardware(input: CaseConfig): HardwareLine[] {
  const config = normalizeCaseConfig(input);
  const layout = getCaseLayout(config.layout);
  const railEnds = layout.rows * 4;
  const bottom = layout.cases * 4;
  const stand = layout.tilted ? 16 : 0;
  const braces = layout.braces;
  const plates = groundPlates(layout);
  const quick = config.stand === 'quick';
  const standUse = quick ? 'for the cleats' : 'for the stand plates';

  const lines: HardwareLine[] = [
    {
      qty: railEnds + bottom + stand,
      item: 'M3 x 10 mm female hex spacer (standoff), 5.5 mm across flats',
      use: [
        `${railEnds} in the rail ends`,
        `${bottom} in the bottom sockets`,
        stand ? `${stand} in the side stand sockets` : '',
      ].filter(Boolean).join(', ') + '.',
      kind: 'spacer', label: 'M3x10 spacer', detail: 'Hex, 5.5 mm wide',
    },
    {
      // One screw size for the whole case keeps the order simple
      qty: railEnds + bottom + stand + braces * 12,
      // The quick-release plates slide past the screw heads, and the cleats have deep holes for them
      item: quick ? 'M3 x 8 mm socket head screw' : 'M3 x 8 mm screw',
      use: [
        `${railEnds} for the rail ends`,
        `${bottom} for the bottom plates`,
        stand ? `${stand} ${standUse}` : '',
        braces ? `up to ${braces * 12} for the top ${braces > 1 ? 'braces' : 'brace'}` : '',
      ].filter(Boolean).join(', ') + '.',
      kind: 'screw', label: 'M3x8 screw', detail: quick ? 'Socket head' : 'Any head', length: 8,
    },
    {
      qty: null,
      item: 'M3 hex standoff with a male thread',
      use: 'In the rail sockets where your modules go. Get enough for your modules.',
      kind: 'spacer', label: 'M3 male standoff', detail: 'For the modules',
    },
    {
      qty: plates * 4 + (stand ? 2 : 0),
      item: '3M adhesive rubber foot, 12 x 12 mm',
      use: `Four under every bottom plate that stands on the desk${stand ? ', and one under the rear of each stand plate' : ''}. All the same thickness.`,
      kind: 'foot', label: '3M rubber foot', detail: '12 x 12 mm, adhesive',
    },
  ];
  if (hasDock(config)) {
    lines.push(
      {
        qty: 1, optional: true, item: 'M3 x 35 mm socket head screw',
        use: 'Optional. A pin through the dock, so that the rear case cannot lift off.',
        kind: 'screw', label: 'M3x35 screw', detail: 'Optional dock pin', length: 35,
      },
      { qty: 1, optional: true, item: 'M3 nut', use: 'Optional. Keeps the dock pin in place.', kind: 'nut', label: 'M3 nut', detail: 'Optional, for the pin' },
    );
  }
  lines.push({ qty: null, item: 'Superglue', use: 'Holds the spacers in their sockets.', kind: 'glue', label: 'Superglue', detail: '' });
  return lines;
}

// What to order: the hardware list, with the same item counted once.
export function getCaseOrder(input: CaseConfig): HardwareLine[] {
  const order: HardwareLine[] = [];
  for (const line of getCaseHardware(input)) {
    const same = order.find(o => o.item === line.item);
    if (same && same.qty !== null && line.qty !== null) same.qty += line.qty;
    else order.push({ ...line });
  }
  return order;
}

export function formatHardware(line: HardwareLine): string {
  return `${line.qty === null ? '' : `${line.qty} x `}${line.item}${line.optional ? ' (optional)' : ''}`;
}

export function getCaseSummary(input: CaseConfig) {
  const config = normalizeCaseConfig(input);
  const layout = getCaseLayout(config.layout);
  const bom = getCaseBom(config);
  return {
    layout,
    files: bom.length,
    prints: bom.reduce((sum, line) => sum + line.qty, 0),
    bytes: bom.reduce((sum, line) => sum + line.bytes, 0),
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const CASE_FACTS = [
  '42 HP of 3U Eurorack per case',
  'Skiff format: 249 x 132.5 mm footprint, 60 mm side panels',
  'Every part fits a 256 x 256 mm print bed',
  'Slide-in front and back covers in six patterns',
];
