import type { CaseStand } from '@/lib/euro/case';

// Side view of a two row case on its side stand, drawn from the real measures:
// where the upper case starts (mm behind and above the front bottom edge of the
// lower one) and where the rear foot of the plate is.
const PLACE = {
  bolt: { y: 205.8, z: 40.2, foot: 272 },
  quick: { y: 216.3, z: 89.6, foot: 258 },
};
const DEPTH = 128.5, HEIGHT = 65;
const SCALE = 0.2, FLOOR = 51, LEFT = 8;

interface Props {
  stand: CaseStand;
  className?: string;
}

export default function StandIcon({ stand, className }: Props) {
  const { y: y0, z: z0, foot } = PLACE[stand.id];
  const angle = stand.tilt * Math.PI / 180;
  const at = (y: number, z: number) => [LEFT + y * SCALE, FLOOR - z * SCALE].map(v => Number(v.toFixed(2)));
  const upper = (y: number, z: number) => at(y0 + Math.cos(angle) * y - Math.sin(angle) * z, z0 + Math.sin(angle) * y + Math.cos(angle) * z);
  const outline = (place: typeof at) => [place(0, 0), place(DEPTH, 0), place(DEPTH, HEIGHT), place(0, HEIGHT)].join(' ');
  const middle: [number, number] = [DEPTH / 2, 35];
  // Where the plate is fixed: four screws, or one thumbscrew in a cleat
  const fixings: [number, number][] = stand.id === 'quick' ? [middle] : [[25, 25], [25, 45], [103.5, 25], [103.5, 45]];
  return (
    <svg viewBox="0 0 72 56" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="M2 53h68" strokeWidth={1} opacity={0.3} />
      <polyline points={[at(...middle), upper(...middle), at(foot, 4), at(...middle)].join(' ')} strokeWidth={3.4} opacity={0.22} />
      {[at, upper].map((place, row) => (
        <g key={row}>
          <polygon points={outline(place)} fill="currentColor" fillOpacity={row ? 0.16 : 0} />
          {fixings.map(([y, z]) => {
            const [cx, cy] = place(y, z);
            return <circle key={`${y}-${z}`} cx={cx} cy={cy} r={stand.id === 'quick' ? 2.6 : 1} fill="currentColor" stroke="none" />;
          })}
        </g>
      ))}
    </svg>
  );
}
