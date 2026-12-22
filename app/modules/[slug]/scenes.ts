// The four ways to use the Multi Mix, in words. SignalFlowScenes.tsx draws them.
// Facts from the firmware (big-modular, modules/multi-mix/firmware/README.md):
// the computer gets IN 1-4 before every knob; the sends are after VOL; USB outputs
// 1/2 go straight to the USB jacks, 3/4 into RETURN A/B when their source is USB.
// The knobs only send CCs (VOL 7, SEND A 91, SEND B 93): the DAW has to map them.

export type SceneId = 'local' | 'record' | 'sends' | 'daw';
export type Kind = 'audio' | 'midi';

export interface Scene {
  id: SceneId;
  name: string;
  lead: string;
  alt: string;
  steps: { kind: Kind; text: string; link?: { href: string; label: string } }[];
  note?: string;
}

export const SCENES: Scene[] = [
  {
    id: 'local',
    name: 'Local Mix',
    lead: 'Two effects, one mix, no computer.',
    alt: 'Four modules go into IN 1 to 4. SEND A feeds a delay and SEND B a reverb, which come back on RETURN A and RETURN B. The mix leaves at MAIN for the speakers.',
    steps: [
      { kind: 'audio', text: 'Four modules mix to MAIN.' },
      { kind: 'audio', text: 'SEND A feeds a delay, SEND B a reverb.' },
      { kind: 'audio', text: 'Both come back on RETURN A and B.' },
    ],
  },
  {
    id: 'record',
    name: 'Multitrack Record',
    lead: 'Mix live. Change it later.',
    alt: 'IN 1 to 4 go over USB to four separate tracks on the computer, taken before the knobs. The positions of the knobs are recorded alongside them as MIDI CCs.',
    steps: [
      { kind: 'audio', text: 'The computer records each input on its own track, at full level, before VOL.' },
      { kind: 'midi', text: 'Knob positions record alongside the tracks, as MIDI CCs.' },
    ],
    note: 'RETURN A and B record too, as inputs 5 and 6.',
  },
  {
    id: 'sends',
    name: 'USB Sends',
    lead: 'Plug-ins instead of effect modules.',
    alt: 'IN 1 to 4 go over USB to effects in the DAW. The knobs and an MCC module, through the MIDI IN jack, send MIDI CCs that you map to the DAW’s sends and effects. DAW outputs 3 and 4 come back as RETURN A and B, and MAIN plays them with the dry channels.',
    steps: [
      { kind: 'audio', text: 'All four inputs reach the DAW.' },
      { kind: 'midi', text: 'Map the SEND knobs to your DAW’s sends.' },
      { kind: 'midi', text: 'adds more knobs to map, through MIDI IN.', link: { href: '/modules/mcc', label: 'MCC' } },
      { kind: 'audio', text: 'DAW outputs 3/4 return to the mix.' },
    ],
    note: 'In the firmware UI, set both returns to USB.',
  },
  {
    id: 'daw',
    name: 'Full DAW Mix',
    lead: 'The DAW does all the mixing.',
    alt: 'IN 1 to 4 go over USB to the DAW, and the VOL knobs send MIDI CCs that you map to its faders. DAW outputs 1 and 2 come back over USB to the USB 1 and USB 2 jacks, and on to the PA.',
    steps: [
      { kind: 'audio', text: 'All four inputs reach the DAW.' },
      { kind: 'midi', text: 'Map the VOL CCs to its faders.' },
      { kind: 'audio', text: 'DAW outputs 1/2 leave at the USB 1 and USB 2 jacks, for the PA.' },
    ],
    note: 'Send your DAW’s main output to 1/2.',
  },
];
