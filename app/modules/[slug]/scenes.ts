// The four ways to use the Multi Mix, in words. SignalFlowScenes.tsx draws them.
// Facts from the firmware (big-modular, modules/multi-mix/firmware/README.md):
// the computer gets IN 1-4 before every knob; the sends are after VOL; USB outputs
// 1/2 go straight to the USB jacks, 3/4 into RETURN A/B when their source is USB.
// Inputs 5/6 of the computer are always the RETURN jacks, never its own outputs 3/4;
// the sends and MAIN do not go over USB.
// The knobs only send CCs (VOL 7, SEND A 91, SEND B 93): the DAW has to map them.
// The MCC does too (bank A: CC 20-23, MIDI channel 2), through MIDI IN and the same USB lead.

export type SceneId = 'local' | 'record' | 'sends' | 'daw';
export type Kind = 'audio' | 'midi';

export interface Scene {
  id: SceneId;
  name: string;
  lead: string;
  alt: string;
  steps: { kind: Kind; text: string; link?: { href: string; label: string } }[];
  note?: string;
  mapping?: { control: string; sends: string; to: string }[];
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
    alt: 'IN 1 to 4 go over USB to tracks 1 to 4 on the computer, taken before the knobs. SEND A feeds a delay module and SEND B a reverb module, patched back into the RETURN A and RETURN B jacks, which record as tracks 5 and 6. All six waveforms are on the screen, and under them a MIDI track with the CCs of the knobs.',
    steps: [
      { kind: 'audio', text: 'IN 1–4 record on tracks 1–4, each at full level, before VOL.' },
      { kind: 'audio', text: 'SEND A feeds a delay, SEND B a reverb.' },
      { kind: 'audio', text: 'RETURN A and B record on tracks 5 and 6: the effects alone.' },
      { kind: 'midi', text: 'Knob positions record alongside the tracks, as MIDI CCs.' },
    ],
    note: 'Six audio tracks and the knob moves, over one USB cable.',
  },
  {
    id: 'sends',
    name: 'USB Sends',
    lead: 'Plug-ins instead of effect modules.',
    alt: 'IN 1 to 4 go over USB to four tracks in the DAW, which records them and feeds them to its own delay and reverb. The SEND knobs, and an MCC module through the MIDI IN jack, send MIDI CCs that you map to the DAW’s sends and effects; the CCs of the MCC record on a MIDI track. DAW outputs 3 and 4 come back over the same USB cable as RETURN A and B, and MAIN plays them with the dry channels. They are not recorded again.',
    steps: [
      { kind: 'audio', text: 'All four inputs reach the DAW, and record there.' },
      { kind: 'midi', text: 'Map the SEND knobs to your DAW’s sends.' },
      { kind: 'midi', text: 'adds knobs for the effects, through MIDI IN.', link: { href: '/modules/mcc', label: 'MCC' } },
      { kind: 'audio', text: 'DAW outputs 3/4 return to the mix.' },
    ],
    note: 'In the firmware UI, set both returns to USB.',
  },
  {
    id: 'daw',
    name: 'Full DAW Mix',
    lead: 'The DAW does all the mixing.',
    alt: 'IN 1 to 4 go over USB to the DAW, and the VOL knobs send MIDI CCs that you map to its faders. An MCC module is patched into the MIDI IN jack; its CCs go to the DAW over the same USB cable and move, for example, a filter on each channel. DAW outputs 1 and 2 come back over that cable to the USB 1 and USB 2 jacks, and on to the PA.',
    steps: [
      { kind: 'audio', text: 'All four inputs reach the DAW.' },
      { kind: 'midi', text: 'Map the VOL CCs to its faders.' },
      { kind: 'midi', text: 'adds four knobs, through MIDI IN and the same USB cable.', link: { href: '/modules/mcc', label: 'MCC' } },
      { kind: 'audio', text: 'DAW outputs 1/2 leave at the USB 1 and USB 2 jacks, for the PA.' },
    ],
    note: 'Send your DAW’s main output to 1/2.',
    mapping: [
      { control: 'VOL 1–4', sends: 'CC 7, channels 1–4', to: 'Faders 1–4' },
      { control: 'MCC knobs 1–4', sends: 'CC 20–23, channel 2', to: 'Filter cutoff on tracks 1–4' },
    ],
  },
];
