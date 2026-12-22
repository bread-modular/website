"""Exports where the printed parts sit in the docked case and on the quick-release stand.

The add-on to export-euro-case-assembly.py, for lib/euro/case-assembly-addons.json. Runs
headless and only reads the Eurorack hardware repo:
  BIG_MODULAR=<big-modular checkout> OUT_DIR=<empty dir> PYTHONDONTWRITEBYTECODE=1 TZ=UTC \
    freecadcmd scripts/export-euro-case-addons.py
Writes case-assembly-addons.json, and new-layouts-verification.json with the check of every part.

m = 3x4 row-major [R|t], mm, X across, Y front to back, Z up; p_assembled = R * p + t.
  parts: STL print pose -> assembly.   cases: single-case assembly frame -> assembly.
Rotations come from the generators' print_pose()/Layout/lock_frame(); each result is then
compared with the solid saved in cad/*.FCStd using the real STL file.
"""
import json, math, os, sys, traceback
from pathlib import Path

REPO = Path(os.environ['BIG_MODULAR']).resolve()
OUT = Path(os.environ['OUT_DIR']).resolve()
CASE = REPO / 'mechanical/case'
sys.dont_write_bytecode = True
sys.path.insert(0, str(CASE / 'tools'))


def run():
    import FreeCAD as App, Mesh, MeshPart, Part
    import build_case as base, build_middle_frame as mid, build_quick_release as qr, build_case_dock as dock
    V, M = App.Vector, App.Matrix
    d = base.Dims(42, 60, 0.5, base.module_panels())
    j, lay = mid.Join(d), qr.Layout(d)

    def mat(*r):
        return M(*r, 0, 0, 0, 1)

    def rot(axis, deg):
        return App.Placement(V(), App.Rotation(V(*axis), deg)).toMatrix()

    def tr(x=0, y=0, z=0):
        return mat(1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z)

    def m12(m):
        return [round(v, 9) + 0.0 for v in m.A[:12]]

    p = CASE / 'print'
    q = p / 'stands/quick-release/parts'
    STL = {
        'side-panel-left': p / 'side-panels/side-panel-left.stl',
        'side-panel-right': p / 'side-panels/side-panel-right.stl',
        'middle-frame': p / 'double-case/middle-frame.stl',
        'dock-receiver-cover': p / 'covers/case-dock/dock-receiver-cover.stl',
        'dock-slider-cover': p / 'covers/case-dock/dock-slider-cover.stl',
        'quick-stand-left': q / 'stand-plates/stand-left.stl',
        'quick-stand-right': q / 'stand-plates/stand-right.stl',
        'quick-cleat': q / 'cleats-and-locks/cleat.stl',
        'quick-thumbscrew': q / 'cleats-and-locks/thumbscrew.stl',
    }
    mesh = {k: Mesh.Mesh(str(f)) for k, f in STL.items()}
    docs = {}

    def shape(doc, name):
        if doc not in docs:
            docs[doc] = App.openDocument(str(CASE / 'cad' / (doc + '.FCStd')), True)
        return docs[doc].getObject(name).Shape

    def from_print(rotation, solid):
        """Inverse of print_pose(): rotate the assembled solid, move its corner to the origin."""
        b = solid.transformed(rotation, True).optimalBoundingBox(False, False)
        return (tr(-b.XMin, -b.YMin, -b.ZMin) * rotation).inverse()

    spin = {k: json.loads((p / 'stands/quick-release/verification.json').read_text())
            ['print'][k]['in_plane_print_rotation_deg'] for k in ('stand-left', 'stand-right')}
    S, D = 'quick-release-assembly', 'quick-release-double-assembly'
    y90 = lambda s: rot((0, 1, 0), s * 90)
    base_m = {
        'side-panel-left': from_print(y90(-1), shape('assembly', 'side_panel_left')),
        'side-panel-right': from_print(y90(1), shape('assembly', 'side_panel_right')),
        'middle-frame': tr(d.L) * from_print(y90(-1), shape('middle-frame', 'middle_frame')),
        'quick-stand-left': from_print(rot((0, 0, 1), spin['stand-left']) * y90(-1), shape(S, 'stand_left')),
        'quick-stand-right': from_print(rot((0, 0, 1), spin['stand-right']) * y90(1), shape(S, 'stand_right')),
        'cleat-left': from_print(y90(1), shape(S, 'lower_cleat_left')),
    }
    # The generator mirrors the right cleat; the part is symmetric, so a half turn about its own
    # vertical axis gives the same solid as a proper rotation (a printed part cannot be mirrored).
    base_m['cleat-right'] = tr(d.L, 2 * qr.Y_MID) * rot((0, 0, 1), 180) * base_m['cleat-left']

    up = tr(0, lay.ty, lay.tz) * rot((1, 0, 0), qr.ANGLE)
    right = tr(j.offset)

    def screw(left, upper):
        depth = qr.BACK_WALL_T + qr.DOVETAIL_CLR + qr.DETENT_DEPTH - 0.05      # locked pose
        dz = depth - (qr.KNOB_H + qr.SHAFT_L)
        b = mesh['quick-thumbscrew'].BoundBox
        return (qr.lock_frame(d, lay, left, upper).toMatrix() * tr(0, 0, dz)
                * rot((0, 0, 1), 360 * dz / qr.THREAD['pitch'])
                * tr(-(b.XMin + b.XMax) / 2, -(b.YMin + b.YMax) / 2, -b.ZMin))

    # Dock covers: local (x, v, n) -> front cover (x, y - n, v); rear cover is generated as a
    # mirror, replaced here by the half turn (L - x, y + n, v), valid as the part is symmetric.
    inset = d.groove_edge + (d.groove_w - d.cover_t) / 2
    front_y, rear_y = d.y0 + inset, d.y0 + d.ylen - inset
    pitch = d.ylen + dock.GAP
    blank = dock.blank(d, front_y).BoundBox
    local = tr(blank.XMin, blank.YMin, blank.ZMin)
    receiver = mat(-1, 0, 0, d.L, 0, 0, 1, rear_y, 0, 1, 0, 0) * local
    slider = mat(1, 0, 0, 0, 0, 0, -1, front_y + pitch, 0, 1, 0, 0) * local
    guest = tr(0, pitch)

    I = M()
    L, R = 'side-panel-left', 'side-panel-right'
    # (part, matrix, CAD document, CAD object)
    docked = [(L, base_m[L], 'case-dock-assembly', 'Host_side_panel_left'),
              (R, base_m[R], 'case-dock-assembly', 'Host_side_panel_right'),
              (L, guest * base_m[L], 'case-dock-assembly', 'Guest_side_panel_left'),
              (R, guest * base_m[R], 'case-dock-assembly', 'Guest_side_panel_right'),
              ('dock-receiver-cover', receiver, 'case-dock-assembly', 'Dock_receiver'),
              ('dock-slider-cover', slider, 'case-dock-assembly', 'Dock_slider')]

    def quick(doc, double):
        shift = right if double else I
        out = []
        for upper, row, T in ((False, 'lower', I), (True, 'upper', up)):
            bay = (row + '_left_', row + '_right_') if double else (row + '_',) * 2
            out += [(L, T * base_m[L], doc, bay[0] + 'side_panel_left'),
                    (R, T * shift * base_m[R], doc, bay[1] + 'side_panel_right')]
            if double:
                out.append(('middle-frame', T * base_m['middle-frame'], doc, row + '_middle_frame'))
        out += [('quick-stand-left', base_m['quick-stand-left'], doc, 'stand_left'),
                ('quick-stand-right', shift * base_m['quick-stand-right'], doc, 'stand_right')]
        for upper, row, T in ((False, 'lower', I), (True, 'upper', up)):
            out += [('quick-cleat', T * base_m['cleat-left'], doc, row + '_cleat_left'),
                    ('quick-cleat', T * shift * base_m['cleat-right'], doc, row + '_cleat_right')]
        for upper, row in ((False, 'lower'), (True, 'upper')):
            out += [('quick-thumbscrew', screw(True, upper), doc, row + '_left_thumbscrew'),
                    ('quick-thumbscrew', shift * screw(False, upper), doc, row + '_right_thumbscrew')]
        return out

    spec = {
        'docked': ([('front', I), ('rear', guest)], docked,
                   ['Front case: omit its rear cover; rear case: omit its front cover (dock covers replace them).',
                    'Both cases are level; shell gap 8 mm. Undock by lifting the rear case 35 mm along +Z.']),
        'angled-quick': ([('lower', I), ('upper', up)], quick(S, False),
                         ['Lower case level, upper case tilted 70 degrees. Thumbscrews in the locked pose.']),
        'double-tier-quick': ([('lower_left', I), ('lower_right', right), ('upper_left', up),
                               ('upper_right', up * right)], quick(D, True),
                              ['84 HP rows: one middle frame per row replaces the two inner side panels.',
                               'Same stand plates, cleats and thumbscrews as angled-quick; right-hand ones move +X.']),
    }
    result, checks = {}, {}
    for key, (cases, parts, notes) in spec.items():
        rows = []
        for part, m, doc, obj in parts:
            m = mat(*m12(m))                                   # check the rounded, published numbers
            cad = shape(doc, obj)
            placed = mesh[part].copy()
            placed.transform(m)
            a, b = placed.BoundBox, cad.optimalBoundingBox(True, False)
            box = max(abs(getattr(a, k) - getattr(b, k)) for k in ('XMin', 'XMax', 'YMin', 'YMax', 'ZMin', 'ZMax'))
            pts = [v.Vector for v in placed.Points]
            step = max(1, len(pts) // 150)
            surf = Part.makeCompound(cad.Faces)
            dist = max(surf.distToShape(Part.Vertex(v))[0] for v in pts[::step])
            det = m.submatrix(3).determinant()
            # tessellated volume: OCC's integral on the helical thumbscrew faces varies with pose
            cad_volume = MeshPart.meshFromShape(Shape=cad, LinearDeflection=0.02, AngularDeflection=0.1).Volume
            vol = abs(placed.Volume - cad_volume) / cad_volume
            ok = abs(det - 1) < 1e-5 and box < 0.03 and dist < 0.03 and vol < 0.002
            rows.append(dict(part=part, cad=f'{doc}:{obj}', ok=ok, det=round(det, 6), bbox_error_mm=round(box, 4),
                             sampled_vertices=len(pts[::step]), max_vertex_to_cad_surface_mm=round(dist, 4),
                             volume_rel_error=round(vol, 5)))
        # case matrices: bottom plate of every case against the assembly CAD
        case_rows = []
        prefix = {'front': 'Host_', 'rear': 'Guest_'}
        bottom = shape('assembly', 'bottom_plate')
        for name, m in cases:
            cad = shape(parts[0][2], prefix.get(name, name + '_') + 'bottom_plate')
            got = bottom.transformed(mat(*m12(m)), True)
            diff = got.cut(cad).Volume + cad.cut(got).Volume
            case_rows.append(dict(case=name, ok=diff < 0.5, bottom_plate_difference_mm3=round(diff, 5)))
        result[key] = {'cases': [{'name': n, 'm': m12(m)} for n, m in cases],
                       'parts': [{'part': a[0], 'm': m12(a[1])} for a in parts], 'notes': notes}
        checks[key] = {'all_ok': all(r['ok'] for r in rows + case_rows), 'parts': rows, 'cases': case_rows}
    OUT.mkdir(parents=True, exist_ok=True)
    flat = lambda rows, key: [{key: r[key], 'm': [round(v, 4) + 0.0 for v in r['m']]} for r in rows]
    text = json.dumps({k: {'cases': flat(v['cases'], 'name'), 'parts': flat(v['parts'], 'part')} for k, v in result.items()})
    for mark in ('{"name"', '{"part"', '"angled-quick"', '"double-tier-quick"'):
        text = text.replace(mark, '\n' + mark)
    (OUT / 'case-assembly-addons.json').write_text(text + '\n')
    (OUT / 'new-layouts-verification.json').write_text(json.dumps(checks, indent=1) + '\n')
    for k, c in checks.items():
        print(k, 'OK' if c['all_ok'] else 'FAIL', len(c['parts']), 'parts',
              'max surface', max(r['max_vertex_to_cad_surface_mm'] for r in c['parts']),
              'max bbox', max(r['bbox_error_mm'] for r in c['parts']))
        for r in c['parts'] + c['cases']:
            if not r['ok']:
                print('  BAD', r)
    print('dims L', d.L, 'offset', j.offset, 'pitch', pitch, 'ty,tz', lay.ty, lay.tz)


try:
    run()
except Exception:
    traceback.print_exc()
sys.stdout.flush()
os._exit(0)
