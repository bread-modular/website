// The signal flow of the Multi Mix, as its firmware mixes it (big-modular,
// modules/multi-mix/firmware/multi-mix/src/mixer.h):
//
//   SEND A = sum(IN n x VOL n x SEND A n)          SEND B alike
//   OUT    = MAIN x (sum(IN n x VOL n) + RTN A x RETURN A + RTN B x RETURN B)
//
// OUT is the jack marked MAIN on the panel, VOL the knobs marked M.
//
// The computer gets IN 1-4 and RTN A / B before the knobs; USB 1 / USB 2 play
// straight from the computer. The returns do not feed the sends.

export type KnobId = 'vol' | 'sendA' | 'sendB' | 'returnA' | 'returnB' | 'main';
export type Knobs = Record<KnobId, number>;   // 0..1, fully left to fully right

export const START_KNOBS: Knobs = { vol: 0.8, sendA: 0.5, sendB: 0, returnA: 0.7, returnB: 0, main: 0.8 };

// Default pot law: the gain follows the knob, 1 at fully right
export function levels(knobs: Knobs) {
  const channel = knobs.vol;
  const sendA = channel * knobs.sendA;
  const wet = sendA * knobs.returnA;   // through an effect that keeps the level
  return { channel, sendA, wet, dryOut: channel * knobs.main, wetOut: wet * knobs.main, out: (channel + wet) * knobs.main };
}

export type EdgeId =
  | 'in-vol' | 'vol-mix' | 'mix-main' | 'main-out'
  | 'vol-sendA' | 'sendA-jack' | 'vol-sendB' | 'sendB-jack'
  | 'fx' | 'rtnA-returnA' | 'returnA-mix' | 'rtnB-returnB' | 'returnB-mix'
  | 'in-usb' | 'rtnA-usb' | 'rtnB-usb' | 'usb-returnA' | 'usb-returnB' | 'usb-usb1' | 'usb-usb2' | 'midi-usb';

export type ViewId = 'mix' | 'effects' | 'record' | 'play' | 'midi';

export interface FlowView {
  id: ViewId;
  label: string;
  title: string;
  text: string;
  knobs: KnobId[];   // the ones that change this path
  // How much signal each lit path carries, 0..1
  paths: (knobs: Knobs) => Partial<Record<EdgeId, number>>;
}

export const FLOW_VIEWS: FlowView[] = [
  {
    id: 'mix',
    label: 'Mix',
    title: 'Four inputs, one mix',
    text: 'VOL sets each channel: the white knobs, marked M on the panel. MAIN sets the level of the whole mix.',
    knobs: ['vol', 'main'],
    paths: k => ({ 'in-vol': 1, 'vol-mix': k.vol, 'mix-main': k.vol, 'main-out': k.vol * k.main }),
  },
  {
    id: 'effects',
    label: 'Effects',
    title: 'Two sends, two returns',
    text: 'Sends come after VOL, so an effect fades with its channel. Returns go to MAIN OUT and never back into the sends. SEND B works the same way.',
    knobs: ['vol', 'sendA', 'returnA', 'main'],
    paths: k => {
      const l = levels(k);
      return {
        'in-vol': 1, 'vol-mix': l.channel, 'vol-sendA': l.channel, 'sendA-jack': l.sendA, fx: l.sendA,
        'rtnA-returnA': l.sendA, 'returnA-mix': l.wet, 'mix-main': Math.min(1, l.channel + l.wet), 'main-out': Math.min(1, l.out),
      };
    },
  },
  {
    id: 'record',
    label: 'Record',
    title: 'Six separate tracks over USB',
    text: 'The four inputs and both returns reach your computer before any knob. Mix live and your recording stays clean. The MAIN mix itself is not one of the tracks.',
    knobs: [],
    paths: () => ({ 'in-usb': 1, 'rtnA-usb': 1, 'rtnB-usb': 1 }),
  },
  {
    id: 'play',
    label: 'Play back',
    title: 'Four channels from your computer',
    text: 'Two channels go straight to the USB 1 and USB 2 jacks. The other two can feed RETURN A and RETURN B: switch that on in the settings page, the return jacks are the default.',
    knobs: [],
    // the feeds to the returns are drawn thin: they are off until you switch them on
    paths: () => ({ 'usb-usb1': 1, 'usb-usb2': 1, 'usb-returnA': 0.05, 'usb-returnB': 0.05 }),
  },
  {
    id: 'midi',
    label: 'MIDI',
    title: 'Knobs that also control your DAW',
    text: 'Fourteen knobs send MIDI CCs over USB. Turn MAIN to send all of them again, so your DAW catches up. The MIDI IN jack is passed on to USB too, but is not tested with a MIDI source yet.',
    knobs: [],
    paths: () => ({ 'midi-usb': 1 }),
  },
];

export const KNOB_CCS: { knob: string; cc: string }[] = [
  { knob: 'VOL 1 to 4', cc: 'CC 7, channels 1 to 4' },
  { knob: 'SEND A 1 to 4', cc: 'CC 91, channels 1 to 4' },
  { knob: 'SEND B 1 to 4', cc: 'CC 93, channels 1 to 4' },
  { knob: 'RETURN A, B', cc: 'CC 91, CC 93, channel 5' },
];
