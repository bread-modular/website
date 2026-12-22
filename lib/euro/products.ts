// The Eurorack modules on /modules. Facts come from the hardware repo
// (big-modular, modules/<source>). How each one is bought is server
// configuration: lib/euro/checkout.ts.

export type ProductSlug = 'usb-power-15w' | 'multi-mix';

const REPO = 'https://github.com/bread-modular/big-modular';

export interface ProductFile {
  file: string;        // in public/downloads/<slug>/
  bytes: number;
  sha256: string;
}

export interface ProductDownload extends ProductFile {
  name: string;
  description: string;
}

export interface Product {
  slug: ProductSlug;
  name: string;
  hp: number;
  tagline: string;
  description: string;         // for search engines and cards
  highlights: { title: string; text: string }[];
  specs: { label: string; value: string }[];
  // What a buyer should know before ordering
  status: string;
  source: string;
  firmware?: string;           // where its firmware lives, always the latest
  downloads: ProductDownload[];
  parts: { name: string; files: ProductFile[] }[];   // single CAD files of the printed parts
  downloadNote: string;
}

export const PRODUCTS: Product[] = [
  {
    slug: 'usb-power-15w',
    name: 'USB Power 15W',
    hp: 2,
    tagline: 'Power your rack from USB-C.',
    description: 'A 2 HP Eurorack power supply that runs from a 9 V USB-C PD charger: +12 V, -12 V and +5 V on a keyed 16-pin header.',
    highlights: [
      { title: 'All three rails', text: '+12 V, -12 V and +5 V from one USB-C cable.' },
      { title: 'Low-noise ±12 V', text: 'Linear regulators clean up both 12 V rails.' },
      { title: 'Protected input', text: 'An electronic fuse, with a retry button on the panel.' },
    ],
    specs: [
      { label: 'Width', value: '2 HP' },
      { label: 'Depth', value: '35.4 mm behind the panel, without the cable' },
      { label: 'Input', value: 'USB-C PD charger with a 9 V output' },
      { label: 'Outputs', value: '+12 V, -12 V, +5 V' },
      { label: 'Connector', value: 'Keyed 16-pin Eurorack header' },
      { label: 'Current per rail', value: 'Not rated yet, load tests are open' },
      { label: 'Firmware', value: 'None needed' },
    ],
    status: 'It needs a USB-C PD charger that offers 9 V: plain 5 V chargers do not work. Never connect it to a rack that has another power supply. 15W is the name, not a tested rating, so tell us which modules you want to power.',
    source: `${REPO}/tree/main/modules/usb-power`,
    downloads: [
      {
        file: 'usb-power-kicad.zip', name: 'KiCad source',
        description: 'Board, schematics, front panel and libraries, for KiCad 10.',
        bytes: 576695, sha256: 'fa39b299442068bf18905e8c9a23588258ecf113cad6edc4af8ccb148e09d600',
      },
      {
        file: 'usb-power-fab.zip', name: 'Gerbers and BOM',
        description: 'Gerbers and drills for the board and the panel, parts list and positions.',
        bytes: 176063, sha256: 'ff9afc39844fb1bccfa3a9364f5065b465fc42de9dcc746af7663b01d1165f73',
      },
      {
        file: 'usb-power-schematic.pdf', name: 'Schematic',
        description: '8 pages.',
        bytes: 618859, sha256: '5bfafc8589172e9dbbed5427c22ff84d0b182a46916fbf126e50b5e11aef4296',
      },
      {
        file: 'usb-power-panel-cad.zip', name: 'Panel and bracket CAD',
        description: 'Everything to print or change them: FreeCAD, STEP and STL.',
        bytes: 108607, sha256: '6d3cf219fa5b78abe4833f94038ce83a0d12bdab5c37eca67e583c537b67ed9e',
      },
    ],
    parts: [
      {
        name: 'Front panel',
        files: [
          { file: 'usb-power-front-panel.stl', bytes: 179684, sha256: '371385a7eb9188dbdee858e436ff748e98c8812f996abf8467096715a6ebc5c3' },
          { file: 'usb-power-front-panel.step', bytes: 25910, sha256: '2932b02eb500fa056d96dbbf458310a9efeb042c44657a9b4f5e26488d9177c6' },
          { file: 'usb-power-front-panel.FCStd', bytes: 20250, sha256: '66d8c4956a1940a8ef215e634fb43eb79fd21af8634ee15dd4bff0b36d24c807' },
        ],
      },
      {
        name: 'Bracket (print two)',
        files: [
          { file: 'usb-power-bracket.stl', bytes: 83384, sha256: '54db35cda62ebce8f174a81e5c731602706d0fca0548922355e3617b2a35360b' },
          { file: 'usb-power-bracket.step', bytes: 13403, sha256: 'b30be4a41398a6759ac3fc653bb3f0fa4bc1e94489d5b26d60c4a38bf1bb9b53' },
          { file: 'usb-power-bracket.FCStd', bytes: 15736, sha256: '44e107c9dcb0609e509d5ce8e95e43f056da96980f3c73e4b39d51fe13832c4a' },
        ],
      },
    ],
    downloadNote: 'No board supplier has accepted the manufacturing files yet. Review them before you order boards. Licences are inside each zip.',
  },
  {
    slug: 'multi-mix',
    name: 'Multi Mix',
    hp: 20,
    tagline: 'Mix on stage. Record every track.',
    description: 'A 20 HP Eurorack mixer with four channels, two effect sends and returns, a 6 in / 4 out USB audio interface and knobs that send MIDI.',
    highlights: [
      { title: 'Four channels, two effects', text: 'VOL, SEND A and SEND B on every channel, plus two returns.' },
      { title: 'USB audio interface', text: 'Six tracks to your computer, four channels back.' },
      { title: 'Knobs are MIDI controls', text: 'Map them once and your DAW faders follow.' },
    ],
    specs: [
      { label: 'Width', value: '20 HP' },
      { label: 'Inputs', value: '4 mono, RETURN A, RETURN B (AC-coupled, for audio)' },
      { label: 'Outputs', value: 'MAIN, SEND A, SEND B, USB 1, USB 2 (mono)' },
      { label: 'Controls', value: '15 knobs' },
      { label: 'USB audio', value: '6 in / 4 out, 48 kHz, 24-bit' },
      { label: 'MIDI', value: '14 knobs send CCs over USB, MIDI IN jack' },
      { label: 'Power', value: '±12 V, about 300 mA at +12 V (estimate)' },
    ],
    status: 'This is a prototype: the mixer, USB audio and knob MIDI run on our first board. The MIDI IN jack is not tested with a MIDI source yet.',
    source: `${REPO}/tree/main/modules/multi-mix`,
    firmware: `${REPO}/tree/main/modules/multi-mix/firmware`,
    downloads: [
      {
        file: 'multi-mix-kicad.zip', name: 'KiCad source',
        description: 'Main board, MCU board, front panel and libraries, for KiCad 10.',
        bytes: 2660408, sha256: '890afe4d7a3d7fa32b5fef1909c15608dddd785cad4d9265eb7c06c0c47466cb',
      },
      {
        file: 'multi-mix-fab.zip', name: 'Gerbers and BOM',
        description: 'Gerbers and drills for both boards and the panel, parts lists and positions.',
        bytes: 863778, sha256: '7f1a69a39663843c45f9cc50ecaa85247025b15751d9e44dbea226d0cb3062a8',
      },
      {
        file: 'multi-mix-schematic.pdf', name: 'Main board schematic',
        description: '1 page.',
        bytes: 711380, sha256: '92d4ff1d33e66a7a2bbfdc6ca7429481c3deff45b37eb6b26dc605a6a5a69e18',
      },
      {
        file: 'multi-mix-mcu-schematic.pdf', name: 'MCU board schematic',
        description: '1 page.',
        bytes: 191259, sha256: '728b2fcb7b1d17812c6f41c9c544cd4ae5d2b0ffa2601e27e4f2349a1b151fea',
      },
      {
        file: 'multi-mix-panel-cad.zip', name: 'Panel CAD',
        description: 'Everything to print or change it: FreeCAD, STEP and STL.',
        bytes: 200583, sha256: '478e0eb583d7f57d1d1897a350745b8f3d107557f271b547d3c91f885c99c1fd',
      },
    ],
    parts: [
      {
        name: 'Front panel',
        files: [
          { file: 'multi-mix-front-panel.stl', bytes: 890084, sha256: 'fe7f373df01c8f8a883da51fe52233254fdde1b75b92215306c40daa733e1cce' },
          { file: 'multi-mix-front-panel.step', bytes: 63115, sha256: 'e87d9af036a17b2ed3318f892ab79a4e71327738488d74662b77dd84df7d2101' },
          { file: 'multi-mix-front-panel.FCStd', bytes: 9452, sha256: 'a6124dc55ea50ad49a5f84b5912215c4add70af0e5c2f3bd14ff6d4397a75b36' },
        ],
      },
    ],
    downloadNote: 'The manufacturing files are a prototype set that no board supplier has accepted yet. Review them before you order boards. Licences are inside each zip.',
  },
];

export function getProduct(slug: string): Product | undefined {
  return PRODUCTS.find(product => product.slug === slug);
}

export const productPath = (product: Product) => `/modules/${product.slug}`;
export const downloadUrl = (product: Product, file: string) => `/downloads/${product.slug}/${file}`;

// Pictures rendered from the 3D models, next to the viewer's own files
export const posterUrl = (product: Product) => `/module-viewer/posters/${product.slug}.webp`;
export const socialImage = (product: Product) => ({
  url: `/module-viewer/posters/${product.slug}-og.jpg`,
  width: 1200,
  height: 630,
  alt: `The Bread Modular ${product.name} Eurorack module`,
  type: 'image/jpeg',
});
