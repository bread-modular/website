// Step by step assembly guide for a case configuration. The steps follow the
// build notes of the hardware repo (mechanical/case). Each step also says what
// the 3D preview shows and highlights.

import {
  RAIL_SOCKETS, cableHoldersFor, caseConfigToQuery, groundPlates, formatHardware, getCaseBom, getCaseFitTests, getCaseHardware,
  getCaseLayout, getCaseOrder, getCaseStand, getPrototypeNote, hasDock, normalizeCaseConfig,
  type CaseArrange, type CaseConfig, type CaseSecondRow, type CaseTag, type LayoutId,
} from './case';

export interface CaseStep {
  id: string;
  title: string;
  text: string;
  points?: string[];
  needs: string[];    // parts, hardware and tools used in this step
  show: CaseTag[];    // what the 3D preview shows at this step
  focus: CaseTag[];   // what it highlights
  arrange: CaseArrange;
  second?: CaseSecondRow;   // the second row, where it is not simply in its place
}

const PRINTED: CaseTag[] = ['side', 'middle', 'rail', 'cover', 'dock-receiver', 'dock-slider', 'cable-cover', 'bottom', 'stand', 'cleat', 'thumbscrew', 'brace', 'cable-comb'];
const SPACERS: CaseTag[] = ['spacer-top', 'spacer-end', 'spacer-bottom', 'spacer-stand'];

const HAS_MIDDLE: LayoutId[] = ['double', 'double-tier', 'studio'];
const HAS_FUSED: LayoutId[] = ['quad', 'studio'];

const DOUBLE_ROW = [
  'Fit two rails to the left side panel with two M3 x 8 mm screws.',
  'Slide the middle frame onto the two free rail ends. They go into its closed sockets along their length and need no screws. The lip on the middle frame faces the right case.',
  'Put the other two rails into the right side of the middle frame, then close the row with the right side panel and two more screws.',
  'Do not force the rails to the back of the sockets. A small gap is meant to stay there.',
];

const FUSED_SET = [
  'Put four rails, two per row, into the fused left side panel along their length. Fix them with four M3 x 8 mm screws from outside.',
  'Slide the fused middle frame onto the four free rail ends. No screws there.',
  'Put the other four rails into the middle frame, then add the fused right side panel and its four screws.',
];

function bottomSockets(layout: LayoutId): string {
  switch (layout) {
    case 'single':
    case 'docked':
    case 'angled':
      return 'two in the bottom edge of every side panel';
    case 'double':
    case 'double-tier':
      return 'two in the bottom edge of every side panel and four under every middle frame';
    case 'quad':
      return 'four under each fused side panel and eight under the fused middle frame';
    case 'studio':
      return 'two under each side panel and four under the middle frame of the lower row, four under each fused side panel and eight under the fused middle frame';
  }
}

function railPoints(layout: LayoutId): { text: string; points?: string[] } {
  const single = 'Slide the rail ends into the notches in the top corners of the side panels, from the front and from the back. The hex sockets face up. Front and back rail are the same part. Fix every rail end with an M3 x 8 mm screw through the side panel wall, into the spacer in the rail end.';
  switch (layout) {
    case 'single':
      return { text: single };
    case 'docked':
    case 'angled':
      return { text: `${single} Build both cases this way.` };
    case 'double':
      return { text: 'The two cases share the middle frame, so build the row from left to right.', points: DOUBLE_ROW };
    case 'double-tier':
      return { text: 'The two cases of a row share a middle frame, so build each row from left to right. Do this twice.', points: DOUBLE_ROW };
    case 'quad':
      return { text: 'Both rows share the fused panels, so build the frame from left to right.', points: FUSED_SET };
    case 'studio':
      return {
        text: 'Build the lower row and the upper set as two separate frames, each from left to right.',
        points: [...DOUBLE_ROW.map(p => `Lower row: ${p}`), ...FUSED_SET.map(p => `Upper set: ${p}`)],
      };
  }
}

export function getCaseSteps(input: CaseConfig): CaseStep[] {
  const config = normalizeCaseConfig(input);
  const layout = getCaseLayout(config.layout);
  const bom = getCaseBom(config);
  const hardware = getCaseHardware(config);
  const prints = bom.reduce((sum, line) => sum + line.qty, 0);
  const railEnds = layout.rows * 4;
  const bottom = layout.cases * 4;
  const many = layout.cases > 1;
  const middle = HAS_MIDDLE.includes(layout.id);
  const fused = HAS_FUSED.includes(layout.id);
  const holders = config.cable ? cableHoldersFor(config) : 0;
  const stand = getCaseStand(config);
  const quick = stand?.id === 'quick';
  const studio = layout.id === 'studio';
  const docked = layout.id === 'docked';
  const kit = config.dock;            // a Single with the dock covers for another Single
  const dock = hasDock(config);
  const fitTests = getCaseFitTests(config);
  const screw = quick ? 'M3 x 8 mm socket head screw' : 'M3 x 8 mm screw';
  const tool = quick ? '2.5 mm hex key' : 'Screwdriver';
  const braces = layout.braces;
  const steps: CaseStep[] = [];

  // 1. Print
  const printPoints = ['Side panels print with the outer face down.'];
  if (middle) printPoints.push('The middle frame needs supports under its two down-facing rail sockets and under the channel on its underside. Keep supports out of the up-facing sockets and the hex pockets.');
  if (fused) printPoints.push('The fused panels only fit the bed diagonally, as supplied. Do not let the slicer turn them. The fused middle frame needs normal supports, not tree supports.');
  if (dock) printPoints.push(
    'Print the two dock fit tests first. They must slide into each other freely, without force. They only test the dock rails, not the fit of a whole cover.',
    'The dock covers print flat side down with the dovetails up, without supports. Start with 0.2 mm layers and four walls.',
  );
  if (quick) printPoints.push(
    'Print the two stand fit tests and one thumbscrew first. The cleat must slide smoothly in the channel. The thumbscrew must turn in by hand, hold the cleat without play, and let it go again after about one and a half turns.',
    'The quick-release plates only fit the bed as supplied, with 3.5 mm left at two edges. Centre them, do not turn them and leave out a wide brim.',
    'Plates, cleats and thumbscrews print without supports. A starting point for them is PETG, 0.2 mm layers, 6 walls and 40 to 50 % infill. Print the thumbscrews solid.',
  );
  else if (layout.tilted) printPoints.push('The stand plates only fit the bed diagonally, as supplied. A starting point for them is PETG, 0.2 mm layers, 6 walls and 40 to 50 % infill.');
  if (braces) printPoints.push('The top brace prints with its flat side down, without supports.');
  if (holders) printPoints.push('The cable holder cover prints with its outer face down and the comb with its top face down, both without supports. Use at least four walls for the comb.');
  printPoints.push('The 3D preview lays the parts out on 256 x 256 mm beds to show what there is to print. Your slicer may arrange them differently.');
  steps.push({
    id: 'print',
    title: 'Print the parts',
    text: `Print the ${prints} parts from the print list. Every STL file is already turned the way it should lie on the print bed, so keep that orientation and do not scale the parts. They all fit a 256 x 256 mm bed.`,
    points: printPoints,
    needs: [...bom, ...fitTests].map(line => `${line.qty} x ${line.name}`),
    show: PRINTED,
    focus: [],
    arrange: 'beds',
  });

  // 2. Order the hardware
  const order = getCaseOrder(config);
  const count = (kind: 'spacer' | 'screw' | 'foot', length?: number) => order.find(line => line.kind === kind && line.length === length)?.qty ?? 0;
  const orderPoints = [
    `${count('spacer')} x M3 hex spacer (standoff): 10 mm long, female thread at both ends, 5.5 mm across the flats. Brass ones work well. The printed sockets are made for 5.5 mm, so check the width before you buy.`,
    `${count('screw', 8)} x ${screw}: ${[
      `${railEnds} for the rail ends`,
      `${bottom} for the bottom ${many ? 'plates' : 'plate'}`,
      layout.tilted ? `16 for the ${quick ? 'cleats' : 'stand plates'}` : '',
      braces ? `up to ${braces * 12} for the top ${braces > 1 ? 'braces' : 'brace'}` : '',
    ].filter(Boolean).join(', ')}. ${docked ? 'This one screw size builds both cases' : 'The whole case uses this one screw size'}.`,
  ];
  orderPoints.push(
    quick
      ? 'Take socket head screws, with a head no more than 5.5 mm wide and 3 mm high. They sit in deep holes in the cleats, and the plates have to slide past the ones at the rails.'
      : 'Any screw head is fine.',
    'M3 hex standoffs with a male thread, to fit the modules. Get enough for your modules.',
    `${count('foot')} x 3M adhesive rubber foot, 12 x 12 mm, all the same thickness.`,
  );
  if (dock) orderPoints.push('Optional: 1 x M3 x 35 mm socket head screw and 1 x M3 nut, as a pin that keeps the rear case from lifting off the dock.');
  if (quick) orderPoints.push('The quick-release plates and thumbscrews need no hardware of their own.');
  orderPoints.push(quick ? 'Superglue for the spacers, a 2.5 mm hex key, and a screwdriver for the modules.' : 'Superglue for the spacers, and a screwdriver that fits your screws.');
  steps.push({
    id: 'hardware',
    title: 'Order the hardware',
    text: 'The printed parts are held together by M3 spacers and screws, and everything here is a standard size. Order it while the parts print.',
    points: orderPoints,
    needs: [...order.map(formatHardware), ...(quick ? [tool] : []), 'Screwdriver'],
    show: [],
    focus: [],
    arrange: 'hardware',
  });

  // 3. Spacers
  const spacerPoints = [
    `Rail ends: ${railEnds} spacers, one in every rail end that meets an outer side panel.${middle || fused ? ' The rail ends that go into a middle frame need none.' : ''}`,
    `Bottom sockets: ${bottom} spacers, ${bottomSockets(layout.id)}.`,
    `Rail tops: an M3 standoff with a male thread for every module screw. Each rail has ${RAIL_SOCKETS} sockets, one every 2 HP. Only fill the ones you need.`,
  ];
  if (layout.tilted) {
    const where = layout.id === 'studio'
      ? 'four in each outer side panel of the lower row and four in the front half of each fused side panel'
      : 'four in each outer side panel';
    spacerPoints.push(`${quick ? 'Cleat' : 'Stand plate'} sockets: 16 spacers, ${where}. Push them in from inside the case until they sit against the outer wall. A little glue keeps a loose one in place. Do this now: you cannot reach them once the modules are in.`);
  }
  steps.push({
    id: 'spacers',
    title: 'Glue in the M3 hex spacers',
    text: 'The case is held together by M3 x 10 mm female hex spacers (standoffs) that sit in printed hex sockets. Put a small drop of superglue in a socket, push the spacer in until it sits just below the surface, and let it cure. Keep the glue out of the thread.',
    points: spacerPoints,
    needs: [formatHardware(hardware[0]), 'M3 hex standoffs with a male thread', 'Superglue'],
    show: ['side', 'middle', 'rail', ...SPACERS],
    focus: SPACERS,
    arrange: 'table',
  });

  // The two docked cases are built one by one, so they stand apart until the dock joins them
  const apart: CaseSecondRow | undefined = docked ? 'apart' : undefined;

  // 4. Rails
  const rails = railPoints(layout.id);
  steps.push({
    id: 'rails',
    title: many ? 'Join the rails and the side panels' : 'Screw the rails to the side panels',
    text: rails.text,
    points: rails.points,
    needs: [`${layout.cases * 2} x Rail`, `${railEnds} x ${screw}`, tool],
    show: ['side', 'middle', 'rail', ...SPACERS, 'screw-rail'],
    focus: middle || fused ? ['rail', 'middle', 'screw-rail'] : ['rail', 'screw-rail'],
    arrange: 'built',
    second: apart,
  });

  // 5. Covers. The slider of a dock kit goes in the other case, later.
  const docks: CaseTag[] = docked ? ['dock-receiver', 'dock-slider'] : kit ? ['dock-receiver'] : [];
  const coverPoints: string[] = [];
  if (docked) coverPoints.push(
    'Front case: your front cover in the front, the dock receiver in the back.',
    'Rear case: the dock slider in the front, your back cover in the back.',
    'The dovetails of both dock covers face out, and the notches in their corners face the bottom plate.',
  );
  if (kit) coverPoints.push(
    'This case: your front cover in the front, the dock receiver in the back. The receiver takes the place of the back cover and closes the case, so it also works on its own.',
    'The dovetails of the receiver face out, and the notches in its corners face the bottom plate.',
    'Keep the dock slider for your other Single. It goes in there after the rubber feet, not in this case.',
    'You want this case behind your other one? Then swap the two: the slider goes in the front of this case with your printed cover in the back, and the receiver takes the place of the back cover of your other case.',
  );
  if (holders) coverPoints.push(`On the tilted ${holders > 1 ? 'cases' : 'case'}, the cable holder cover takes the place of the back cover: ribs to the inside, slots towards the bottom plate.`);
  if (fused) coverPoints.push(`${layout.id === 'studio' ? 'The upper set' : 'The set'} has no covers between its two rows: the front row only gets a front cover and the rear row only a back cover. The grooves between the rows stay empty.`);
  steps.push({
    id: 'covers',
    title: 'Slide in the covers',
    text: `Turn ${docked ? 'each frame' : 'the frame'} upside down. Slide a cover into the front and the back groove${layout.id === 'quad' ? ' of the frame' : many ? ' of every case' : ''} from the open bottom, until its top edge sits in the groove under the rail.`,
    points: coverPoints.length ? coverPoints : undefined,
    needs: bom.filter(line => line.id.startsWith('cover-') || line.id === 'dock-receiver-cover' || (docked && line.id === 'dock-slider-cover') || line.id === 'cable-holder-cover').map(line => `${line.qty} x ${line.name}`),
    show: ['side', 'middle', 'rail', ...SPACERS, 'screw-rail', 'cover', ...docks, 'cable-cover'],
    focus: ['cover', ...docks, 'cable-cover'],
    arrange: 'built',
    second: apart,
  });

  // 6. Bottom plate
  steps.push({
    id: 'bottom',
    title: many ? 'Screw on the bottom plates' : 'Screw on the bottom plate',
    text: `With the ${docked ? 'frames' : 'frame'} still upside down, set ${many ? 'a bottom plate on every case' : 'the bottom plate on'}. The side panels drop into its sockets and the cover edges into its grooves. Fix ${many ? 'each plate' : 'it'} with four M3 x 8 mm screws from underneath, into the spacers in the side panels.`,
    points: [
      ...(middle || fused ? ['Two screws of each plate go into the middle frame. Seat a plate on both sides before you tighten it.'] : []),
      'The four holes in the middle of the plate are for the bus board that powers the modules.',
    ],
    needs: [`${layout.cases} x Bottom plate`, `${bottom} x ${screw}`, tool],
    show: ['side', 'middle', 'rail', ...SPACERS, 'screw-rail', 'cover', ...docks, 'cable-cover', 'bottom', 'screw-bottom'],
    focus: ['bottom', 'screw-bottom'],
    arrange: 'built',
    second: apart,
  });

  const built: CaseTag[] = ['side', 'middle', 'rail', ...SPACERS, 'screw-rail', 'cover', ...docks, 'cable-cover', 'bottom', 'screw-bottom'];

  // 7. Rubber feet
  const plates = groundPlates(layout);
  steps.push({
    id: 'feet',
    title: 'Stick on the rubber feet',
    text: `While the case is still upside down, stick four 3M rubber feet under ${plates > 1 ? 'every bottom plate' : 'the bottom plate'}${layout.tilted ? ` of the lower ${layout.id === 'angled' ? 'case' : 'row'}` : ''}, one near each corner. Every bottom plate that stands on the desk needs them.`,
    points: dock ? ['Use the same feet under both cases: the dock only fits when they stand level.', 'Keep the feet inside the edges of the plates, so that nothing sticks out where the cases meet.'] : undefined,
    needs: [`${plates * 4} x 3M adhesive rubber foot, 12 x 12 mm`],
    show: [...built],
    focus: ['bottom'],
    arrange: 'built',
    second: apart,
  });

  // 8. Dock. A dock kit first needs its slider in the case that was there before.
  if (kit) {
    built.push('dock-slider', 'other-case');
    steps.push({
      id: 'slider',
      title: 'Fit the slider in your other Single',
      text: 'This step is about the Single you already have, the see-through case in the preview. Switch off its power and take out its modules. Turn it upside down, take off the bottom plate, slide out the front cover and slide the dock slider into the same groove. Then screw the bottom plate back on.',
      points: [
        'The dovetails of the slider face out, and the notches in its corners face the bottom plate.',
        'This is the only new part in that case. Its back cover, side panels, rails and screws stay as they are.',
        'It has to be a standard 42 HP Single that lies flat on the desk. The dock is not made for a case on a stand, or for the wider layouts.',
        'Keep the old front cover. It goes back in if you use the case on its own again.',
      ],
      needs: ['1 x Dock cover, slider', 'Your other Single', tool],
      show: [...built],
      focus: ['dock-slider'],
      arrange: 'built',
      second: 'apart',
    });
  }
  if (dock) {
    steps.push({
      id: 'dock',
      title: 'Dock the two cases',
      text: `Do this with the empty cases first. Put ${kit ? 'the case with the receiver, this one,' : 'the front case'} on the desk. Hold ${kit ? 'your other case' : 'the rear case'} level behind it, about 35 mm higher, and line up its two dovetails with the open tops of the receiver. Lower it straight down until both cases stand on the desk.`,
      points: [
        'It has to go down without force. If it sticks, lift it off and check the fit test and the feet.',
        'To separate the cases, unplug the cables between them and lift the rear case straight up by 35 mm.',
        'Optional pin: push an M3 x 35 mm screw sideways through one of the two dock rails, and hold it with an M3 nut. Do not tighten it against the plastic. Take it out before you separate the cases.',
        'The dock only keeps the cases together on a desk. Do not lift, hang or stack them by it, also not with the pin in.',
      ],
      needs: ['Optional: 1 x M3 x 35 mm socket head screw, 1 x M3 nut'],
      show: [...built],
      focus: ['dock-receiver', 'dock-slider'],
      arrange: 'built',
      second: 'join',
    });
  }

  // 8. Stand
  if (quick) {
    const row = layout.id === 'angled' ? 'case' : 'row';
    const upper = studio ? 'upper set' : `upper ${row}`;
    steps.push({
      id: 'cleats',
      title: 'Screw the cleats to the cases',
      text: `Four cleats go on the outer side panels, ${studio ? 'one on each outer side of the lower row and of the upper set' : `one on every outer side of both ${row}s`}. You do this once: they stay on when you take the stand off. Hold a cleat flat against the panel and fix it with four M3 x 8 mm socket head screws, into the spacers in the side panel.`,
      points: [
        ...(studio ? ['On the upper set they go on its front row, the half of the fused side panels that has the spacers. The stand sockets of its rear row stay empty.'] : []),
        'The four cleats are the same part, and fit either way round.',
        'Start all four screws loosely, then tighten them evenly by hand. Stop if a spacer spins or the plastic starts to crush.',
      ],
      needs: ['4 x Cleat', '16 x M3 x 8 mm socket head screw', '2.5 mm hex key'],
      show: [...built, 'cleat', 'screw-stand'],
      focus: ['cleat', 'screw-stand'],
      arrange: 'built',
    });
    built.push('cleat', 'screw-stand', 'stand', 'thumbscrew');
    steps.push({
      id: 'stand',
      title: 'Slide on the quick-release stand',
      text: `Do this with empty cases first, and without tools. Put the lower ${row} flat on the desk. Turn the thumbscrews into the plates from outside, but keep their tips out of the channels. Slide both plates from behind onto the lower cleats until they stop, and tighten the two lower thumbscrews by hand. Then slide the ${upper} straight down the two tilted channels until it stops, and tighten the two upper thumbscrews.`,
      points: [
        `The ${studio ? upper : 'upper row'} leans back at 70 degrees and leaves 51 mm ${studio ? 'between it and the lower row' : 'between the rows'}, for hands and cables.`,
        ...(studio ? ['The upper set is four cases in one piece. Lift it on empty and with two people, one at each side: only its front row sits in the channels.'] : []),
        `Try one plate on the lower cleats before you add the ${studio ? upper : 'upper row'}. It must slide past the screw heads of the rails and the edge of the bottom plate.`,
        `Hold the ${studio ? upper : 'upper row'} with both hands until it sits on the stops, then lock both sides. Finger tight is enough.`,
        'Stick a rubber foot under the rear foot of each plate, the same thickness as the ones under the bottom plates.',
        'Check that the stand does not rock, slide or tip before you add modules.',
        ...(studio ? ['At 70 degrees the Studio is taller than on the screw-on stand and tips more easily. Keep it on a stable desk and do not lean on the top row.'] : []),
      ],
      needs: ['1 x Quick-release plate, left', '1 x Quick-release plate, right', '4 x Thumbscrew', '2 x 3M adhesive rubber foot, 12 x 12 mm'],
      show: [...built],
      focus: ['stand', 'thumbscrew'],
      arrange: 'built',
      second: 'join',
    });
  } else if (layout.tilted) {
    const lower = layout.id === 'angled' ? 'case' : 'row';
    const upper = layout.id === 'studio' ? 'upper set' : layout.id === 'angled' ? 'second case' : 'second row';
    const standPoints = [
      'The recesses of a plate face the cases, the screw counterbores face out.',
      'Start all 16 M3 x 8 mm screws loosely, then tighten them evenly by hand. Stop if a plate rocks, a spacer spins or the plastic starts to crush.',
      'Stick a rubber foot under the rear foot of each plate, the same thickness as the ones under the bottom plates.',
      'The stand is made for a desk. Do not carry the joined cases by the plates.',
    ];
    if (layout.id === 'studio') {
      standPoints.splice(1, 0, 'The upper rings of the plates take the front row of the upper set. Its rear row stands above it.');
      standPoints.push('Three rows tip back more easily than two. Keep the stand on a stable desk and do not lean on the top row.');
    }
    steps.push({
      id: 'stand',
      title: 'Bolt on the stand plates',
      text: `Put the lower ${lower} flat on the desk. Hold the ${upper} behind it at 60 degrees and support it: a single plate must not carry it alone. Then place one stand plate on each outer side.`,
      points: standPoints,
      needs: ['1 x Stand plate, left', '1 x Stand plate, right', '16 x M3 x 8 mm screw', '2 x 3M adhesive rubber foot, 12 x 12 mm', 'Screwdriver'],
      show: [...built, 'stand', 'screw-stand'],
      focus: ['stand', 'screw-stand'],
      arrange: 'built',
    });
    built.push('stand', 'screw-stand');
  }

  // 9. Modules
  steps.push({
    id: 'modules',
    title: 'Mount the modules',
    text: `${dock || quick ? '' : 'Turn the case upright. '}The first module of a row sits next to the 1 HP lip of the left side panel. Fix every module with its screws into the standoffs in the rails. The sockets are on a 2 HP grid.${layout.tilted ? ' Add modules and cables a few at a time, and check that the stand does not rock or slide.' : ''}`,
    points: studio && quick ? ['Put the heavy modules in the lower row. The higher up the weight is, the more easily the case tips.'] : undefined,
    needs: ['M3 hex standoffs with a male thread', 'Screwdriver'],
    show: [...built, 'bus', 'modules'],
    focus: [],
    arrange: 'built',
  });
  built.push('bus', 'modules');

  // 10. Top brace
  if (braces) {
    steps.push({
      id: 'brace',
      title: braces > 1 ? 'Add the top braces' : 'Add the top brace',
      text: `Two cases side by side need a top brace: it ties them together across the middle frame. It goes on once all the modules are in. Take out the module screws under its four tabs, lower the brace straight down over the middle frame and fix it with M3 x 8 mm screws through the rail holes of the module panels.`,
      points: [
        'Use at least four screws per brace, and up to twelve where the panels under it have holes. Do not drill a panel.',
        'Every tab has to lie on a module panel. Fit a blank panel first where a slot is empty.',
        'The brace has to lie flat. If it rocks, do not pull it down with the screws.',
      ],
      needs: [`${braces} x Top brace`, `Up to ${braces * 12} x M3 x 8 mm screw`],
      show: [...built, 'brace'],
      focus: ['brace'],
      arrange: 'built',
    });
    built.push('brace');
  }

  // Taking the quick-release stand off
  if (quick) {
    const upper = studio ? 'upper set' : layout.id === 'angled' ? 'upper case' : 'upper row';
    steps.push({
      id: 'release',
      title: 'Take it apart to travel',
      text: `Switch off the power and unplug everything between ${studio ? 'the lower row and the upper set' : 'the two rows'}. Hold the ${upper}, turn its two thumbscrews out by about one and a half turns, and slide it up and out of the channels. Then loosen the two lower thumbscrews and pull both plates off to the back.`,
      points: [
        ...(studio ? ['Take the modules out of the upper set first, and lift it off with two people: it comes off as one piece of four cases.'] : []),
        'The cleats stay on the cases. To set it up again, repeat the stand step.',
        'For the bag, turn the thumbscrews flush into the empty plates, so nothing gets lost.',
        'Take it apart before you move it. The stand is made for a desk: do not carry the joined cases by the plates.',
      ],
      needs: ['No tools'],
      show: [...built],
      focus: ['thumbscrew'],
      arrange: 'built',
      second: 'apart',
    });
  }

  // 11. Cable comb
  if (holders) {
    steps.push({
      id: 'cable',
      title: holders > 1 ? 'Clip on the cable combs' : 'Clip on the cable comb',
      text: 'Hold the comb with its tip about 20 degrees higher than it will rest. Push both tongues into two neighbouring slots of the cable holder cover, then lower the tip. The hooks drop behind the cover. No screws.',
      points: ['To take it off, lift the tip and pull the comb out.', 'It is made for patch cables only.'],
      needs: [`${holders} x Cable holder comb`],
      show: [...built, 'cable-comb'],
      focus: ['cable-comb'],
      arrange: 'built',
    });
  }

  return steps;
}

// Plain text print list and build notes that go into the zip download.
export function casePrintList(input: CaseConfig, siteUrl: string): string {
  const config = normalizeCaseConfig(input);
  const layout = getCaseLayout(config.layout);
  const stand = layout.stands.length > 1 ? getCaseStand(config) : null;
  const prototype = getPrototypeNote(config);
  const fitTests = getCaseFitTests(config);
  const lines = [
    'Bread Modular - 3D printed Eurorack case',
    `${layout.name} (${layout.tagline.replace(' · ', ', ')})`,
    ...(stand ? [`Side stand: ${stand.name}, ${stand.tilt} degrees`] : []),
    ...(config.dock ? ['With the slide-in dock kit: the receiver goes in the back of this case, the slider in the front of your other Single'] : []),
    `${siteUrl}/eurorack-case?${caseConfigToQuery(config)}`,
    '',
    ...(prototype ? ['Prototype', `  ${prototype}`, ''] : []),
    ...(fitTests.length ? ['Fit tests: print these first (in the fit-test folder)', ...fitTests.map(line => `  ${line.qty} x ${line.file}${line.note ? `  (${line.note})` : ''}`), ''] : []),
    'Print list',
    ...getCaseBom(config).map(line => `  ${line.qty} x ${line.file}${line.note ? `  (${line.note})` : ''}`),
    '',
    'Hardware',
    ...getCaseHardware(config).map(line => `  ${formatHardware(line)}  (${line.use})`),
    '',
    'Assembly',
    ...getCaseSteps(config).flatMap((step, i) => [
      '',
      `  ${i + 1}. ${step.title}`,
      `     ${step.text}`,
      ...(step.points ?? []).map(point => `     - ${point}`),
    ]),
  ];
  return lines.join('\n') + '\n';
}
