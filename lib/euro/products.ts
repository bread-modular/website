// The Eurorack modules on /modules. Facts come from the hardware repo
// (big-modular, modules/<source>). How each one is bought is server
// configuration: lib/euro/checkout.ts.

import { modulePoster, moduleSocialImage } from './module-assets.ts';

export type ProductSlug = 'usb-power-15w' | 'multi-mix' | 'mcc';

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

export interface DiyPartLink {
  label: string;
  href: string;
}

export interface DiyPart {
  name: string;
  qty: string;
  note?: string;
  links?: DiyPartLink[];
}

export interface Product {
  slug: ProductSlug;
  name: string;
  hp: number;
  tagline: string;
  description: string;         // for search engines and cards
  highlights: { title: string; text: string }[];
  specs: { label: string; value: string }[];
  // What a buyer should know before ordering, if anything
  status?: string;
  source: string;
  firmware?: string;           // where its firmware lives, always the latest
  downloads: ProductDownload[];
  parts: { name: string; files: ProductFile[] }[];   // single CAD files of the printed parts
  downloadNote: string;
  diyParts: DiyPart[];         // through-hole and mechanical parts to source yourself
  diyNote?: string;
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
      { title: 'Linear-regulated ±12 V', text: 'Both 12 V rails have linear regulators.' },
      { title: 'Protected input', text: 'An electronic fuse, with a retry button on the panel.' },
    ],
    specs: [
      { label: 'Width', value: '2 HP' },
      { label: 'Depth', value: '35.4 mm behind the panel, without the cable' },
      { label: 'Input', value: 'USB-C PD charger with a 9 V output' },
      { label: 'Outputs', value: '+12 V, -12 V, +5 V' },
      { label: 'Connector', value: 'Keyed 16-pin Eurorack header' },
      { label: 'Power draw', value: 'Up to 15 W from USB-C, depending on your modules' },
      { label: 'Firmware', value: 'None needed' },
    ],
    status: 'It needs a USB-C PD charger that offers 9 V: plain 5 V chargers do not work. Never connect it to a rack that has another power supply. In our tests it draws up to 15 W from USB-C. The actual draw depends on the modules you connect and can be lower.',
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
    downloadNote: 'Review the manufacturing files before you order boards. Licences are inside each zip.',
    diyParts: [
      {
        name: '2×8 (16-pin) shrouded box header',
        qty: '1',
        note: 'J7, 2.54 mm pitch vertical Eurorack power header.',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-2x8-pin-box-header-2.54mm.html' },
        ],
      },
      {
        name: '3D-printed L-brackets',
        qty: '2',
        note: 'Print two of usb-power-bracket.stl above. The bracket web must measure 2.40 mm or less to clear L1.',
      },
      {
        name: 'M3×8 mm pan or button-head screws',
        qty: '2',
        note: 'Fasten the front panel to the brackets.',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-M3x8-button-head-screw.html' },
        ],
      },
      {
        name: 'M3×8 mm 90° flat-head screws',
        qty: '2',
        note: 'Countersunk screws that fasten the board to the brackets.',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-M3x8-flat-head-countersunk-screw.html' },
        ],
      },
      {
        name: 'M3 plain hex nuts',
        qty: '4',
        note: 'Standard hex nuts (≤ 5.5 mm across flats, ≤ 2.4 mm thick), no washers.',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-M3-hex-nut.html' },
        ],
      },
    ],
    diyNote: 'D10, C62 and C93 stay empty. You also need either the PCB front panel from usb-power-fab.zip or the 3D-printed front panel (keep it at 1.6 mm thickness).',
  },
  {
    slug: 'multi-mix',
    name: 'Multi Mix',
    hp: 20,
    tagline: 'Mix on stage. Record every track.',
    description: 'A 20 HP Eurorack mixer with four channels, two effects sends and returns, a 6×4 USB audio interface and knobs that send MIDI CCs.',
    highlights: [
      { title: 'Standalone mixer', text: 'Mix four channels, with two effects sends and returns.' },
      { title: '6×4 USB audio interface', text: 'Record the four inputs and both effects returns as six separate tracks. Send your DAW’s master mix back on outputs 1/2 and effects on 3/4.' },
      { title: 'MIDI controller', text: 'Record knob positions as MIDI CCs, and capture more CCs through MIDI IN.' },
    ],
    specs: [
      { label: 'Width', value: '20 HP' },
      { label: 'Inputs', value: '4 mono, RETURN A, RETURN B (AC-coupled, for audio)' },
      { label: 'Outputs', value: 'MAIN, SEND A, SEND B, USB 1, USB 2 (mono)' },
      { label: 'Controls', value: '15 knobs' },
      { label: 'USB audio', value: '6 in (IN 1-4, RETURN A and B), 4 out, 48 kHz, 24-bit' },
      { label: 'MIDI', value: '14 knobs send CCs over USB, MIDI IN jack to USB' },
      { label: 'Power', value: '±12 V, about 300 mA at +12 V (estimate)' },
    ],
    source: `${REPO}/tree/main/modules/multi-mix`,
    firmware: `${REPO}/tree/main/modules/multi-mix/firmware`,
    downloads: [
      {
        file: 'multi-mix-kicad.zip', name: 'KiCad source',
        description: 'Main board, MCU board, front panel and libraries, for KiCad 10.',
        bytes: 2660354, sha256: '44c264ab47df3d6954afee54474a3d65f3d1e58dee096ead4f9c9d9a1a09f86a',
      },
      {
        file: 'multi-mix-fab.zip', name: 'Gerbers and BOM',
        description: 'Gerbers and drills for both boards and the panel, parts lists and positions.',
        bytes: 863763, sha256: 'cea897a3090fe2e6b36e21ce17d3b0efa4d35706bf2b739674a1b73c1405de30',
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
    downloadNote: 'Review the manufacturing files before you order boards. Licences are inside each zip.',
    diyParts: [
      {
        name: 'PJ301M-12 3.5 mm mono jacks',
        qty: '12',
        note: 'Vertical PCB-mount Eurorack jacks (Thonkiconn), with nuts.',
        links: [
          { label: 'Thonk UK', href: 'https://www.thonk.co.uk/shop/thonkiconn/' },
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-PJ301M-12.html' },
        ],
      },
      {
        name: 'RV09 50k linear (B50K) potentiometers',
        qty: '15',
        note: 'Vertical PCB-mount pots.',
        links: [
          { label: 'Thonk UK', href: 'https://www.thonk.co.uk/shop/ttpots/' },
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-Rv09.html?osf=direct' },
        ],
      },
      {
        name: 'Knobs for RV09 pots',
        qty: '15',
        note: 'Tall trimmer toppers or compatible RV09 shaft knobs.',
        links: [
          { label: 'Thonk UK', href: 'https://www.thonk.co.uk/shop/tall-trimmer-toppers/' },
        ],
      },
      {
        name: '1×12 (12-pin) 2.54 mm male pin headers',
        qty: '2',
        note: 'J12 and J13, joining the carrier board to the MCU board (cut from 1×40 strips).',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/item/1005003642908658.html' },
        ],
      },
      {
        name: '2×5 (10-pin) 2.54 mm male pin headers',
        qty: '2',
        note: 'J8 (Eurorack power) and J7 (CLK IN), unshrouded, mounted on the back.',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-2x5-pin-header-2.54mm.html' },
        ],
      },
      {
        name: '2×5 (10-pin) shrouded box header',
        qty: '1',
        note: 'J6 (CLK OUT), 2.54 mm pitch, on the back for clock-linking another Multi Mix.',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-2x5-pin-box-header-2.54mm.html' },
        ],
      },
      {
        name: '1×4 (4-pin) 2.54 mm male pin header',
        qty: '1 (optional)',
        note: 'J15 (SWD) on the back; normal firmware flashing works over USB-C without it.',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/item/1005003642908658.html' },
        ],
      },
      {
        name: 'M3×10 mm standoffs and M3 screws',
        qty: '3 standoffs, 6 screws',
        note: 'Female-to-female hex standoffs to fasten the carrier board to the front panel.',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-M3x10-female-standoff.html' },
        ],
      },
    ],
    diyNote: 'Multi Mix has two PCBs inside multi-mix-fab.zip (carrier + MCU board). Solder the MCU board onto J12/J13, fit all jacks and pots to the panel before soldering, and flash the CH32V307 firmware over USB-C while powered from your rack.',
  },
  {
    slug: 'mcc',
    name: 'MCC',
    hp: 6,
    tagline: 'Four knobs and four CVs, as MIDI.',
    description: 'A 6 HP Eurorack MIDI CC controller: four knobs and four CV inputs become MIDI CCs, in three banks. Chain up to three for 12 controls, and patch them into Multi Mix to control your DAW over USB.',
    highlights: [
      { title: 'Knobs plus CV', text: 'Each CV adds to its knob, so an LFO or envelope can move a MIDI control.' },
      { title: 'Three banks', text: 'One button switches all four knobs to the next set of CCs.' },
      { title: 'Up to three together', text: 'Chain three MCCs, each on its own bank, for 12 controls you can map independently.' },
    ],
    specs: [
      { label: 'Width', value: '6 HP' },
      { label: 'Front panel', value: 'Black and blank, 3D printed, included' },
      { label: 'Controls', value: '4 knobs, BANK button, 3 bank LEDs' },
      { label: 'CV inputs', value: '4, from -5.5 V to +5.5 V' },
      { label: 'MIDI jacks', value: 'MIDI IN, MIDI OUT (mono 3.5 mm, 5 V)' },
      { label: 'MIDI CCs', value: '20-23, 27-30 or 85-88, on channel 2' },
      { label: 'Chaining', value: 'Up to 3, for 12 controls. MIDI IN passes notes, CCs and clock to MIDI OUT' },
      { label: 'Power', value: '+12 V, 10-pin Eurorack header' },
    ],
    status: 'The MIDI jacks work with mono patch cables and other Bread Modular Eurorack modules. Gear with TRS or DIN MIDI needs a converter. MCC has no USB: to reach a computer, patch it into Multi Mix. Its power header has no key: the red stripe goes to the -12V mark.',
    source: `${REPO}/tree/main/modules/mcc`,
    firmware: `${REPO}/tree/main/modules/mcc/firmware`,
    downloads: [
      {
        file: 'mcc-kicad.zip', name: 'KiCad source',
        description: 'Board, front panel and libraries, for KiCad 10.',
        bytes: 898171, sha256: 'ee1e44c87f2b842df21d7fdeb7746b5ff896004c21d2c2e78230eba1ba9ef3f6',
      },
      {
        file: 'mcc-fab.zip', name: 'Gerbers and BOM',
        description: 'Gerbers and drills for the board and the panel, parts list and positions.',
        bytes: 152358, sha256: 'b246f80a643500590f8361cd1d0fd2b32706e15f8813ab27304131143963d3b3',
      },
      {
        file: 'mcc-schematic.pdf', name: 'Schematic',
        description: '1 page.',
        bytes: 148365, sha256: '03a9ea4a342503734c67afeb8d1a732714ce641d04040bee838232e7da92941b',
      },
      {
        file: 'mcc-panel-cad.zip', name: 'Blank panel CAD',
        description: 'Everything to print or change the included panel: FreeCAD, STEP and STL.',
        bytes: 93768, sha256: '4042eab8b3e98974cb972f87d140f610cc2ec6428c9ab6fb089cbb5cfcd681d3',
      },
    ],
    parts: [
      {
        name: 'Blank front panel',
        files: [
          { file: 'mcc-front-panel.stl', bytes: 407084, sha256: '88a6bab1db2d60d5059e1be03f1b892457aef5f2a0cc5dcf08de75132cc852a8' },
          { file: 'mcc-front-panel.step', bytes: 30216, sha256: '18def153b7c72643b79764ef946280e9ee27ce3bf8a2a466841ea42427208637' },
          { file: 'mcc-front-panel.FCStd', bytes: 5472, sha256: '1d35a0602f0ea94db9ae27b5784d1e94b1588c8f2c5282f2fabd064041ee1bf3' },
        ],
      },
    ],
    downloadNote: 'If you build it yourself, bridge the solder jumpers JP1 and JP2 on their P side: MIDI does nothing while they are open. Review the manufacturing files before you order boards. Licences are inside each zip.',
    diyParts: [
      {
        name: 'PJ301M-12 3.5 mm mono jacks',
        qty: '6',
        note: 'J1, J2 and J11–J14, vertical PCB-mount jacks (Thonkiconn), with nuts.',
        links: [
          { label: 'Thonk UK', href: 'https://www.thonk.co.uk/shop/thonkiconn/' },
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-PJ301M-12.html' },
        ],
      },
      {
        name: 'RV09 50k linear (B50K) potentiometers',
        qty: '4',
        note: 'RV1–RV4, vertical PCB-mount pots.',
        links: [
          { label: 'Thonk UK', href: 'https://www.thonk.co.uk/shop/ttpots/' },
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-Rv09.html?osf=direct' },
        ],
      },
      {
        name: 'Knobs for RV09 pots',
        qty: '4',
        note: 'Tall trimmer toppers or compatible RV09 shaft knobs.',
        links: [
          { label: 'Thonk UK', href: 'https://www.thonk.co.uk/shop/tall-trimmer-toppers/' },
        ],
      },
      {
        name: '6×6×7 mm tactile push button',
        qty: '1',
        note: 'SW1 (BANK button). Print the button cap from mechanical/button-cap in the repo if using the 3D-printed panel.',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-6x6x7mm-tactile-switch.html' },
        ],
      },
      {
        name: '3 mm LEDs',
        qty: '3',
        note: 'D4–D6, bank A/B/C indicators.',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-3mm-led-diode.html' },
        ],
      },
      {
        name: '2×5 (10-pin) 2.54 mm male pin header',
        qty: '1',
        note: 'J3 (Eurorack power) on the back; unshrouded, red stripe goes to the -12V mark.',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/w/wholesale-2x5-pin-header-2.54mm.html' },
        ],
      },
      {
        name: '1×2 (2-pin) 2.54 mm male pin header',
        qty: '1',
        note: 'J4 (UPDI) on the back for flashing firmware (cut from a 1×40 strip).',
        links: [
          { label: 'AliExpress', href: 'https://www.aliexpress.com/item/1005003642908658.html' },
        ],
      },
    ],
    diyNote: 'Fit the jacks, pots, switch and LEDs into the front panel before soldering. Bridge JP1 and JP2 on their P side on the back, and flash the ATtiny1616 firmware over J4 (UPDI) while powered from your rack.',
  },
];

export function getProduct(slug: string): Product | undefined {
  return PRODUCTS.find(product => product.slug === slug);
}

export const productPath = (product: Product) => `/modules/${product.slug}`;
export const downloadUrl = (product: Product, file: string) => `/downloads/${product.slug}/${file}`;

// Pictures rendered from the 3D models, next to the viewer's own files
export const posterUrl = (product: Product) => modulePoster(product.slug);
export const socialImage = (product: Product) => ({
  url: moduleSocialImage(product.slug),
  width: 1200,
  height: 630,
  alt: `The Bread Modular ${product.name} Eurorack module`,
  type: 'image/jpeg',
});
