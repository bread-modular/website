import {
  CASE_COVERS, CASE_LAYOUTS, CASE_STANDS,
  cableHoldersFor, caseConfigToQuery, getCaseBom, getCaseFitTests, getCaseHardware, getCaseStand, getCaseSummary, getPrototypeNote,
  hasDockKit, parseCaseConfig, type BomLine,
} from '@/lib/euro/case';
import { getCaseSteps } from '@/lib/euro/case-guide';

// Print list, hardware and assembly steps for a case configuration, for AI agents and scripts.
// Examples: /api/case?layout=double&front=honeycomb&back=solid
//           /api/case?layout=angled&stand=quick
//           /api/case?layout=single&dock=1
export async function GET(req: Request) {
  const url = new URL(req.url);
  const site = process.env.SITE_URL || url.origin;
  const config = parseCaseConfig(url.searchParams);
  const summary = getCaseSummary(config);
  const stand = getCaseStand(config);
  const fitTests = getCaseFitTests(config);
  const dock = hasDockKit(config);
  const part = (line: BomLine) => ({
    quantity: line.qty,
    name: line.name,
    file: line.file,
    url: `${site}${line.url}`,
    bytes: line.bytes,
    note: line.note,
  });

  return Response.json({
    name: 'Bread Modular 3D printed Eurorack case',
    config: { layout: config.layout, stand: stand?.id, front: config.front, back: dock ? undefined : config.back, cable: config.cable, dock },
    summary: {
      layout: summary.layout.name,
      description: summary.layout.description,
      cases: summary.layout.cases,
      hp: summary.layout.hp,
      partsToPrint: summary.prints,
      totalBytes: summary.bytes,
      sideStand: stand ? { name: stand.name, tiltDegrees: stand.tilt, gapMm: stand.gap } : undefined,
      dockKit: dock
        ? 'Joins this case to another Single, which is not in the print list. The receiver replaces the back cover of this case, the slider replaces the front cover of the other one.'
        : undefined,
      prototype: getPrototypeNote(config) ?? undefined,
    },
    fitTests: fitTests.length ? fitTests.map(part) : undefined,   // to print first, not part of the case
    parts: getCaseBom(config).map(part),
    hardware: getCaseHardware(config).map(line => ({ quantity: line.qty ?? undefined, item: line.item, use: line.use, optional: line.optional })),
    assembly: getCaseSteps(config).map((step, i) => ({
      step: i + 1,
      title: step.title,
      text: step.text,
      notes: step.points,
      needs: step.needs,
    })),
    configurator: `${site}/eurorack-case?${caseConfigToQuery(config)}`,
    options: {
      layout: CASE_LAYOUTS.map(l => ({ id: l.id, name: l.name, cases: l.cases, hp: l.hp, topBraces: l.braces, stand: l.stands, cable: l.cableHolders > 0, dock: !!l.dockKit, prototype: l.prototype })),
      stand: CASE_STANDS.map(s => ({
        id: s.id, name: s.name, tiltDegrees: s.tilt, gapMm: s.gap, description: s.description,
        cable: cableHoldersFor({ ...config, layout: 'angled', stand: s.id }) > 0,
      })),
      front: CASE_COVERS.map(c => c.id),
      back: CASE_COVERS.map(c => c.id),
      cable: ['1'],
      dock: ['1'],
    },
  });
}
