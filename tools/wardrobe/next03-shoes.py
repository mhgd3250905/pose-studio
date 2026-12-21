"""Generate the Next 03 low-top footwear line in mm. Run python tools/wardrobe/next03-shoes.py [id ...].

One half-last drives the uppers, the rubber, and the detailing. Build the
other shoe by reflecting the last, including the medial cut and toe sweep.
Only the armature and its bind transform come from the Next 03 GLB.

Models:
  flow-shoes    — Original Next 03 skate low-top
  retro-runner  — 70s sleek wedge runner with 3D sawtooth outsole & contrast midsole wedge (Cortez silhouette)
  court-af      — Chunky architectural slab cupsole, full rounded toe, heel bar & lace tag (AF1 silhouette)
  shell-toe     — Sculpted 3D fluted rubber shell toe cap, flat cupsole & retro dual side bars (Superstar silhouette)
"""
from pathlib import Path
import runpy
import sys

import numpy as np

from next_surface import bell, ramp

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]/'site/model/wardrobe'
Model = runpy.run_path(str(HERE/'pack-body.py'))['Model']
COUNT = 80
ANGLES = np.arange(COUNT) * (2*np.pi/COUNT)


def xyz(x, y, z):
    return np.stack(np.broadcast_arrays(x, y, z), axis=-1)


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


class Pieces:
    """One batch per material, including separate stitched panels."""

    def __init__(self, name, color):
        self.name, self.color = name, color
        self.points, self.triangles = [], []

    def strip(self, points, loop=False, reverse=False):
        rows, cols, _ = points.shape
        idx = len(self.points) + np.arange(rows*cols).reshape(rows, cols)
        self.points.extend(points.reshape(-1, 3))
        if loop:
            idx = np.column_stack([idx, idx[:, 0]])
        a, b, c, d = idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]
        for tri in [(a, b, c), (c, d, a)]:
            self.triangles.extend(np.stack(tri[::-1] if reverse else tri, axis=-1).reshape(-1, 3))
        return idx[:, :cols]

    def both(self):
        left = np.asarray(self.points)
        f = np.asarray(self.triangles)
        p = np.vstack([left, left*[-1, 1, 1]])
        faces = np.vstack([f, f[:, ::-1] + len(left)])
        a, b, c = p[faces].transpose(1, 0, 2)
        n = np.cross(b - a, c - a)
        assert np.linalg.norm(n, axis=1).min() > .001
        normal = np.zeros_like(p)
        for ids in faces.T:
            np.add.at(normal, ids, n)
        return p, faces, unit(normal)


def cap_bottom(gum, rows, sole0, count=COUNT):
    """Triangulate the flat contact underside across the toe hinge with strictly downward normals."""
    base_start = len(gum.triangles)
    prev = [rows[0, 0]]
    for i in range(1, count//2 + 1):
        start, end = rows[0, i], rows[0, -i]
        curr = [start]
        if start != end:
            for pt in np.linspace(sole0[i], sole0[-i], 9)[1:-1]:
                curr.append(len(gum.points))
                gum.points.append(pt)
            curr.append(end)
        for j in range(max(len(prev), len(curr)) - 1):
            if len(prev) > 1:
                gum.triangles.append((prev[j], prev[j + 1], curr[min(j, len(curr) - 1)]))
            if len(curr) > 1:
                gum.triangles.append((curr[j], prev[min(j + 1, len(prev) - 1)], curr[j + 1]))
        prev = curr
    x, y, z = np.asarray(gum.points)[np.asarray(gum.triangles[base_start:])].transpose(1, 0, 2)
    assert np.all(np.cross(y - x, z - x)[:, 1] < 0)


def angle_for_z(eval_last, side, t_vals, z_targets, a_min=0.35, a_max=np.pi - 0.12):
    """Solve polar last angle along a side so stripes follow mathematically straight world-(z, y) paths."""
    a_grid = np.linspace(a_min, a_max, 220)
    out = np.empty_like(t_vals, dtype=float)
    for i, (tv, zt) in enumerate(zip(t_vals, z_targets)):
        pts = eval_last(side * a_grid, np.full_like(a_grid, tv))
        # z decreases monotonically as angle increases from toe (0) toward heel (pi)
        z_rev = pts[::-1, 2]
        a_rev = a_grid[::-1]
        out[i] = side * np.interp(zt, z_rev, a_rev)
    return out


def add_sculpted_rib(target, eval_axes, eval_raised, ang_path, t_path, half_w_mm, peak_h_mm, base_h_mm=0.9, notch_fn=None):
    """Sweep a high-relief 3D arched dome rib along a curve on the last so cel shading & outlines pop."""
    n_len = len(ang_path)
    normal = eval_axes(ang_path, t_path)
    base_pts = eval_raised(ang_path, t_path, np.full(n_len, base_h_mm))
    tang = unit(np.gradient(base_pts, axis=0))
    perp = unit(np.cross(normal, tang))
    u = np.linspace(-1, 1, 11)[None, :]  # cross-section across rib
    v = np.linspace(0, 1, n_len)[:, None]
    # Smooth end taper at toe tip & shell collar rim
    end_env = ramp(v, 0.0, 0.14) * (1 - ramp(v, 0.84, 1.0))
    # Steep arched dome profile (flat-ish top + crisp steep flanks dropping cleanly into valleys)
    arch = np.maximum(0.0, 1.0 - np.abs(u)**2.8)**0.55
    notch = notch_fn(v) if notch_fn is not None else 1.0
    w_now = (half_w_mm * (0.45 + 0.55 * end_env)) * u
    h_now = (peak_h_mm * arch * end_env * notch)
    grid = (base_pts[:, None, :]
            + w_now[:, :, None] * perp[:, None, :]
            + h_now[:, :, None] * normal[:, None, :])
    target.strip(grid)


def make_last(sections, contour_fn, rocker_fn, rocker_fade=4.0):
    """Build smooth spline upper evaluator + outward surface normal + raised applique helper."""
    def eval_last(a, t):
        t = np.asarray(t)
        k = np.floor(t).astype(int).clip(0, len(sections) - 2)
        q = (t - k)[..., None]
        p0, p1 = sections[k], sections[k + 1]
        before = sections[np.maximum(k - 1, 0)]
        after = sections[np.minimum(k + 2, len(sections) - 1)]
        p = p0 + (p1 - p0)*q*q*(3 - 2*q) + .5*q*(1 - q)*((p1 - before)*(1 - q) - (after - p0)*q)
        w, rear, tip, h, front, back = np.moveaxis(p, -1, 0)
        x, z = contour_fn(a, w, rear, tip)
        c = np.cos(a)
        y = h + front*np.maximum(0, c)**3 + back*np.maximum(0, -c)**2
        y += rocker_fn(z)*(1 - ramp(t, 0, rocker_fade))
        return xyz(x, y, z)

    def eval_axes(a, t):
        tangent = eval_last(a + .002, t) - eval_last(a - .002, t)
        rise = eval_last(a, t + .01) - eval_last(a, t - .01)
        return unit(np.cross(tangent, rise))

    def eval_raised(a, t, height):
        return eval_last(a, t) + eval_axes(a, t)*np.asarray(height)[..., None]

    return eval_last, eval_axes, eval_raised


def add_laces(target, eval_axes, eval_raised, ts, span=0.59, thickness=1.7, width=3.6, lift=4.2):
    for i, t in enumerate(ts):
        s = np.linspace(-1, 1, 17)[:, None]
        ang = span*s
        height = t + (-1)**i*.07*s
        normal = eval_axes(ang, height)
        center = eval_raised(ang, height, lift - (lift - 1.2)*ramp(abs(s), .8, 1))
        length = unit(np.gradient(center, axis=0))
        perp = unit(np.cross(normal, length))
        phi = np.arange(10)*np.pi/5
        lace = center + (thickness*np.cos(phi))[..., None]*normal + (width*np.sin(phi))[..., None]*perp
        target.strip(lace, True, reverse=True)


# =====================================================================
# 1. Original Next 03 Flow Skate Low-Top (flow-shoes) — preserved verbatim
# =====================================================================
SECTIONS = np.array([
    [49,-64,203,22,  0, 2],
    [50,-65,199,33,  1, 2],
    [50,-65,188,43,  4, 3],
    [48,-65,169,51,  8, 4],
    [46,-64,137,57,  9, 5],
    [44,-63,109,64,  9, 5],
    [42,-62, 86,70, 11, 6],
    [40,-61, 66,76, 15, 8],
    [39,-60, 52,82, 20, 9],
    [39,-59, 43,89, 23,11],
    [38,-57, 37,94, 23,12],
    [35,-55, 33,96, 22,12],
    [31,-52, 29,94, 21,11],
    [29,-50, 27,89, 18,10],
    [29,-48, 26,77, 10, 5],
    [27,-44, 24,65,  1, 2],
], dtype=float)


def contour(a, w, rear, tip, sole=False):
    s, c = np.sin(a), np.cos(a)
    z = rear + (tip - rear)*(.5 + .5*c)
    heel = 1 - ramp(z, -30, 65)
    medial = ramp(-s, -.15, .75)
    instep = bell(z, 39, 48)
    toe = ramp(z, 40, 158)
    x = 83 - 10*toe + s*w*(1 + .40*c*c)*(
        1 - .10*heel + .08*toe - instep*(.045 + .095*medial)*(1 if sole else ramp(tip, 90, 178)))
    return x, z


def rocker(z):
    return 9*ramp(z, 148, 211) + 3*ramp(-z, 35, 72)


def build_flow_shoes():
    last, axes, raised = make_last(SECTIONS, contour, rocker)
    leather = Pieces('sneaker-upper', [.86, .82, .72])
    panels = Pieces('sneaker-trim', [.059, .097, .15])
    gum = Pieces('sneaker-sole', [.52, .28, .11])
    a = ANGLES

    def ring(w, rear, tip, h):
        x, z = contour(a, w, rear, tip, True)
        return xyz(x, h + rocker(z) + 2.6*bell(z, 32, 28)*ramp(80 - x, 5, 44), z)

    sole = np.array([ring(*r) for r in [
        (45,-60,199, .7), (49,-64,203,1), (51,-66,206,2.5),
        (52,-67,207,5), (52,-67,207,9), (51,-66,206,10.5)]])
    rows = gum.strip(sole, True)
    cap_bottom(gum, rows, sole[0])

    foam = np.array([sole[-1], ring(52,-67,207,11.5), ring(52,-67,207,14),
                     ring(51.5,-66,206,21), ring(50.5,-65,205,23), last(a, 0)])
    leather.strip(foam, True)
    panels.strip(np.array([ring(52.2,-66.8,206.6,h) for h in (17.8, 19.2)]), True)
    s = np.linspace(-1, 1, 49)[None, :]
    panels.strip(raised(.62*s, 2.76 + 1.63*s*s + np.array([[-.039], [.039]]), .86))
    leather.strip(last(a, np.linspace(0, 9, 22)[:, None]), True)
    panels.strip(last(a, np.linspace(9, 15, 13)[:, None]), True)

    u = np.linspace(-1, 1, 19)[None, :]
    v = np.linspace(0, 1, 12)[:, None]
    panels.strip(raised(np.pi + u*(.91 + .39*v), .18 + v*(9.88 - 1.29*u**4), 1.5))
    leather.strip(raised(np.pi + .35*u, 6.5 + u*u + (4.3 - u*u)*v, 2.8))
    panels.strip(raised(.60*u, 4.2 + v*(6.75 - .8*u*u), 1.6))
    for side in [-1, 1]:
        angle = np.linspace(0, 1, 26)[None, :]
        top = 4.45 - 2.16*np.sin(np.pi*angle) + 4.45*ramp(angle, .23, 1)
        bottom = 3.1 - 2.17*np.sin(np.pi*angle) + 2.97*ramp(angle, .23, 1)
        panels.strip(raised(side*(.69 + 1.48*angle + .18*(1 - v)),
                            bottom + (top - bottom)*v, 1.8), reverse=side < 0)
        panels.strip(raised(side*(1.20 + 1.15*angle + .14*(1 - v)),
                            .23 + (.46 + 1.3*angle)*v, 1.65), reverse=side < 0)
        panels.strip(raised(side*(.56 + .15*u + .07*v),
                            3.9 + .3*u*u + v*(5.9 - .4*u*u), 2.), reverse=side < 0)

    add_laces(leather, axes, raised, [4.65, 5.53, 6.53, 7.6, 8.75])
    return leather, panels, gum


# =====================================================================
# 2. Classic 70s Retro Runner (retro-runner — Cortez / Corsair silhouette)
#    Sleek tapered almond toe, upturned toe spring, 3D sawtooth serrated
#    outsole wrapping up the toe tip, layered EVA wedge midsole with
#    contrast heel-wedge stripe, suede T-toe bumper & dynamic side wing.
# =====================================================================
RUNNER_SECTIONS = np.array([
    [47.5,-66,208,21,  0, 3],
    [48.5,-67,204,31,  1, 3],
    [48.5,-66,191,41,  3, 4],
    [46.5,-65,170,49,  7, 5],
    [44.5,-64,136,56,  9, 5],
    [42.5,-62,107,63, 10, 6],
    [40.5,-61, 84,69, 12, 7],
    [39.0,-59, 64,75, 16, 8],
    [38.0,-58, 50,81, 21, 9],
    [37.5,-57, 42,87, 24,11],
    [36.5,-55, 36,92, 24,12],
    [34.0,-53, 32,94, 22,12],
    [30.5,-50, 28,92, 21,11],
    [28.5,-48, 26,87, 17,10],
    [28.0,-46, 25,75,  9, 5],
    [26.5,-43, 23,64,  1, 2],
], dtype=float)


def runner_contour(a, w, rear, tip, sole=False):
    s, c = np.sin(a), np.cos(a)
    z = rear + (tip - rear)*(.5 + .5*c)
    heel = 1 - ramp(z, -35, 55)
    medial = ramp(-s, -.15, .75)
    instep = bell(z, 35, 45)
    toe = ramp(z, 45, 165)
    # Sleeker tapered 70s almond forefoot + slightly trimmer midfoot arch
    almond = 1 - 0.14*ramp(z, 145, 210)
    x = 83 - 10*toe + s*w*(1 + .30*c*c)*almond*(
        1 - .12*heel + .05*toe - instep*(.065 + .11*medial)*(1 if sole else ramp(tip, 90, 180)))
    return x, z


def runner_rocker(z):
    # Pronounced classic 70s upturned runner toe spring + gentle beveled heel roll
    return 14.5*ramp(z, 138, 214) + 5.5*ramp(-z, 32, 72)


def build_retro_runner():
    last, axes, raised = make_last(RUNNER_SECTIONS, runner_contour, runner_rocker)
    leather = Pieces('sneaker-upper', [.95, .94, .91])
    panels = Pieces('sneaker-trim', [.80, .18, .20])
    gum = Pieces('sneaker-sole', [.16, .34, .66])
    n_run = 160
    a_run = np.arange(n_run) * (2*np.pi/n_run)
    a = ANGLES

    # 70s Cortez wedge profile: taller cushioned EVA heel tapering sleekly down to forefoot
    def wedge_h(z, h_fore, h_heel):
        return h_fore + (h_heel - h_fore)*(1 - ramp(z, -25, 130))

    def sawtooth(z, pitch=14.0):
        # Sharp triangular shark-tooth wave in [0, 1]: 0 at tooth tip, 1 at deep upward notch
        phase = (z / pitch) % 1.0
        tri = 1.0 - np.abs(2.0 * phase - 1.0)
        return tri * ramp(z, -64, -50) * (1 - ramp(z, 194, 210))

    def sole_ring(w, rear, tip, h_fore, h_heel, notch_y=0.0, flare_x=0.0):
        x, z = runner_contour(a_run, w, rear, tip, True)
        st = sawtooth(z)
        # Tooth tips (st==0) sit grounded & flare subtly outward; notches (st==1) cut cleanly upward!
        y = wedge_h(z, h_fore, h_heel) + runner_rocker(z) + notch_y * st
        out_dir = np.sin(a_run)
        x = x + out_dir * flare_x * (1.0 - st)
        return xyz(x, np.maximum(0.72, y), z)

    # 3D Sawtooth rubber outsole (grounded at y=0.72 on every tooth tip, notched sharply up to 4.2 mm!)
    sole_rows = np.array([
        sole_ring(43.5,-61,201, 0.72, 0.72, notch_y=0.0, flare_x=0.0),
        sole_ring(48.0,-66,207, 0.72, 0.72, notch_y=3.4, flare_x=1.4),
        sole_ring(50.2,-68.5,210, 2.8,  3.2,  notch_y=2.8, flare_x=1.6),
        sole_ring(50.6,-69.0,211, 5.4,  6.2,  notch_y=1.2, flare_x=0.8),
        sole_ring(49.8,-68.2,210, 7.0,  8.0,  notch_y=0.0, flare_x=0.0),
    ])
    rows = gum.strip(sole_rows, True)
    cap_bottom(gum, rows, sole_rows[0], count=n_run)

    # Iconic front rubber sawtooth bumper curving cleanly up over the upturned nose tip!
    u_tip = np.linspace(-1, 1, 25)[None, :]
    v_tip = np.linspace(0, 1, 8)[:, None]
    # Subtle 3-tooth scalloped top edge on the rubber toe wrap
    tip_teeth = 0.14 * np.cos(u_tip * np.pi * 3.0) * ramp(v_tip, 0.5, 1.0)
    gum.strip(raised(.36*u_tip, -0.08 + v_tip*(1.55 - 0.55*u_tip*u_tip) + tip_teeth, 2.1*(1 - 0.35*v_tip)))

    # Sculpted two-tier EVA wedge midsole:
    # Lower white EVA foam band -> Iconic bold CONTRASTING REAR-WEDGE STRIPE (sole/blue in classic-rb!)
    # -> Upper white EVA foam welt stepping crisply into the sleek runner upper
    def mid_ring(w, rear, tip, h_fore, h_heel, ang=a_run):
        x, z = runner_contour(ang, w, rear, tip, True)
        y = wedge_h(z, h_fore, h_heel) + runner_rocker(z)
        return xyz(x, y, z)

    r_mid0 = sole_rows[-1]
    r_mid1 = mid_ring(51.2,-69.8,211.2, 10.5, 13.0)
    r_mid2 = mid_ring(50.8,-69.4,210.8, 15.0, 22.8)
    r_mid3 = mid_ring(49.5,-67.8,209.2, 19.8, 26.8)
    r_mid4 = last(a_run, np.zeros_like(a_run))
    leather.strip(np.array([r_mid0, r_mid1, r_mid2, r_mid3, r_mid4]), True)

    # Signature bold Cortez midsole wedge stripe (on sneaker-sole -> Royal Blue in classic-rb, Black in dragon!)
    # Runs from a sharp aerodynamic racing point near the ball of foot back around the entire heel!
    ang_w = np.linspace(1.10, 2*np.pi - 1.10, 84)[None, :]
    vw = np.linspace(0, 1, 6)[:, None]
    x_w, z_w = runner_contour(ang_w, 51.4, -70.0, 211.0, True)
    taper = ramp(-z_w, -105, 55)  # 0 at forefoot point (~z=105), 1 across full rear heel!
    y_bot = wedge_h(z_w, 11.4, 11.8) + runner_rocker(z_w)
    y_top = y_bot + 0.8 + 11.2 * (taper ** 0.85)
    yw = y_bot + (y_top - y_bot) * vw
    push = 0.75 + 0.65 * np.sin(np.pi * vw)
    xw = x_w + np.sin(ang_w) * push
    zw = z_w + np.cos(ang_w) * push
    gum.strip(xyz(xw, yw, zw))

    # Main sleek runner upper + clean tonal inner collar lining
    leather.strip(last(a, np.linspace(0, 10.2, 24)[:, None]), True)
    leather.strip(last(a, np.linspace(10.2, 15, 12)[:, None]), True)

    # Classic clean sculpted suede T-toe wrap (tonal upper color, crisp raised bevel, no harsh wire line)
    u = np.linspace(-1, 1, 25)[None, :]
    v = np.linspace(0, 1, 10)[:, None]
    toe_h = 1.65 * (0.45 + 0.55 * np.sin(np.pi * np.clip(v, 0.05, 0.95)))
    leather.strip(raised(.74*u, 0.12 + v*(2.75 - 0.58*u*u), toe_h))

    # Classic rounded rear suede heel counter + signature bold contrast upper heel mustache tab!
    leather.strip(raised(np.pi + u*(.84 + .26*v), 0.15 + v*(6.2 - 0.9*u**4), 1.6))
    panels.strip(raised(np.pi + .46*u, 6.2 + 0.6*u*u + (3.6 - 0.6*u*u)*v, 2.5))

    # Sculpted slim retro tongue + contrast woven tongue top label
    leather.strip(raised(.54*u, 4.1 + v*(6.6 - 0.7*u*u), 1.6))
    panels.strip(raised(.26*u, 8.9 + v*(1.45 - 0.15*u*u), 2.3))

    # Scalloped eyestays + sleek aerodynamic curved 70s racing wing sweeping smoothly back to the heel tab!
    for side in [-1, 1]:
        leather.strip(raised(side*(.50 + .15*u + .06*v),
                             3.5 + .25*u*u + v*(6.0 - .35*u*u), 1.9), reverse=side < 0)
        # Sweeping 70s dynamic wing: wide rounded belly at midfoot arching gracefully up to a crisp tail at heel tab
        t_s = np.linspace(0, 1, 32)[None, :]
        v_s = np.linspace(0, 1, 8)[:, None]
        ang_s = side * (1.02 + 1.80 * t_s)
        # Graceful low-dipped belly sweeping upward into the contrast heel mustache tab
        y_center = 2.0 + 0.35*np.sin(np.pi*t_s) + 5.6*(t_s**1.75)
        # Bold rounded nose tapering cleanly to sleek tail (original dynamic wing, zero trademark hook)
        half_h = (1.55 * np.sin(np.pi * np.clip(t_s, 0.02, 1.0))**0.45) * (1.0 - 0.58*t_s) + 0.35
        # Soft tapered front tip
        nose_round = ramp(t_s, 0.0, 0.08)
        half_h = half_h * (0.35 + 0.65 * nose_round)
        y_bot = y_center - half_h
        y_top = y_center + half_h
        h_wing = 1.9 + 0.45 * np.sin(np.pi * v_s)
        panels.strip(raised(ang_s + side*0.10*(1 - v_s), y_bot + (y_top - y_bot)*v_s, h_wing), reverse=side < 0)

    # Classic slim runner laces (6 crisp lace bars)
    add_laces(leather, axes, raised, [4.0, 4.9, 5.85, 6.85, 7.85, 8.8], span=0.53, thickness=1.5, width=3.0, lift=3.8)
    return leather, panels, gum


# =====================================================================
# 3. Classic Court AF Low (court-af — Air Force 1 Low silhouette)
#    Substantial thick 30 mm architectural flat slab cupsole (full sole
#    material with crisp top welt shelf, horizontal stitch groove & raised
#    rear heel bar), full rounded toe box with stepped mudguard, plush
#    clean collar, bold court flank wing & rectangular metallic lace deubré!
# =====================================================================
AF_SECTIONS = np.array([
    [52.5,-66,205,30,  0, 2],
    [53.5,-67,202,41,  1, 2],
    [53.5,-67,192,50,  4, 3],
    [51.5,-66,174,58,  7, 4],
    [49.0,-65,143,64,  9, 5],
    [46.5,-64,114,70, 10, 5],
    [44.0,-63, 90,76, 12, 6],
    [42.0,-62, 69,82, 16, 8],
    [41.0,-61, 54,88, 21,10],
    [40.5,-60, 44,95, 24,11],
    [39.5,-58, 38,100, 24,12],
    [36.5,-56, 34,102, 22,12],
    [32.5,-53, 30,99, 21,11],
    [30.0,-50, 27,93, 18,10],
    [29.5,-48, 26,81, 10, 5],
    [27.5,-44, 24,69,  1, 2],
], dtype=float)


def af_contour(a, w, rear, tip, sole=False):
    s, c = np.sin(a), np.cos(a)
    z = rear + (tip - rear)*(.5 + .5*c)
    heel = 1 - ramp(z, -28, 60)
    medial = ramp(-s, -.15, .75)
    instep = bell(z, 38, 48)
    toe = ramp(z, 38, 162)
    # Fuller, rounder, bolder AF1 toe box & substantial heel width
    full_toe = 1 + 0.08*ramp(z, 130, 198)*np.abs(s)
    x = 83 - 9*toe + s*w*(1 + .44*c*c)*full_toe*(
        1 - .06*heel + .09*toe - instep*(.032 + .065*medial)*(1 if sole else ramp(tip, 90, 178)))
    return x, z


def af_rocker(z):
    # Signature flat, planted architectural slab sole (very subtle toe lift!)
    return 5.0*ramp(z, 160, 212) + 1.8*ramp(-z, 40, 74)


def build_court_af():
    last, axes, raised = make_last(AF_SECTIONS, af_contour, af_rocker)
    leather = Pieces('sneaker-upper', [.96, .96, .95])
    panels = Pieces('sneaker-trim', [.15, .16, .19])
    gum = Pieces('sneaker-sole', [.90, .90, .89])
    a = ANGLES

    def ring(w, rear, tip, h, groove=0.0):
        x, z = af_contour(a, w - groove, rear + groove, tip - groove, True)
        return xyz(x, h + af_rocker(z), z)

    # ENTIRE 30 mm thick iconic architectural AF1 flat slab cupsole on sneaker-sole!
    # Includes lower tread step, crisp recessed horizontal welt groove, and bold 3 mm top welt overhang!
    cupsole = np.array([
        ring(49.5,-63.0,202.0, 0.72),
        ring(53.2,-67.2,206.2, 1.1),
        ring(55.0,-69.2,208.5, 3.0),
        ring(55.4,-69.6,209.0, 6.8),
        ring(54.8,-69.0,208.4, 8.2, groove=0.5),   # crisp lower outsole step line
        ring(55.4,-69.6,209.0, 9.8),
        ring(55.5,-69.7,209.1, 25.0),              # tall flat architectural AF1 slab wall!
        ring(54.4,-68.6,208.0, 26.4, groove=1.1),  # deep recessed AF1 stitched welt channel!
        ring(55.2,-69.4,208.8, 28.0),
        ring(54.8,-69.0,208.4, 29.8),              # crisp horizontal top welt shelf
        ring(52.8,-66.5,205.5, 30.2),              # sharp inward architectural step to upper!
        last(a, 0),
    ])
    rows = gum.strip(cupsole, True)
    cap_bottom(gum, rows, cupsole[0])

    # Iconic AF1 raised horizontal rear heel bar + crisp midsole accent pinstripe wrapping the back half!
    ang_b = np.linspace(1.68, 2*np.pi - 1.68, 48)[None, :]
    vb = np.linspace(0, 1, 5)[:, None]
    xb, zb = af_contour(ang_b, 55.8, -70.0, 209.2, True)
    # Raised architectural relief pill on lateral & medial rear heel + continuous sleek rear pinstripe
    pill = np.exp(-((np.abs(np.abs(ang_b - np.pi) - 0.78)) / 0.34)**4)
    yb = (15.0 + (2.4 + 2.6 * pill) * vb) + af_rocker(zb)
    push = 0.65 + (0.65 + 0.75 * pill) * np.sin(np.pi * vb)
    panels.strip(xyz(xb + np.sin(ang_b) * push, yb, zb + np.cos(ang_b) * push))

    # Plump, rounded AF1 leather upper + clean padded leather collar rim (no harsh dark ankle halo!)
    leather.strip(last(a, np.linspace(0, 10.6, 24)[:, None]), True)
    leather.strip(last(a, np.linspace(10.6, 15, 11)[:, None]), True)

    u = np.linspace(-1, 1, 25)[None, :]
    v = np.linspace(0, 1, 10)[:, None]
    # Substantial thick stitched AF1 rounded U-shaped toe-box mudguard wrap (crisp stepped bevel!)
    mud_h = 2.35 * (0.42 + 0.58 * np.sin(np.pi * np.clip(v, 0.04, 0.96)))
    leather.strip(raised(.84*u, 0.10 + v*(3.20 - 0.42*u*u), mud_h))
    # Plump padded AF1 tongue + woven tongue badge
    leather.strip(raised(.62*u, 4.0 + v*(7.2 - 0.7*u*u), 2.3))
    panels.strip(raised(.32*u, 9.2 + v*(1.5 - 0.12*u*u), 3.1))

    # Bold rear quarter counter + iconic plump rounded AF1 contrast rear heel tab!
    leather.strip(raised(np.pi + u*(.95 + .30*v), 0.15 + v*(7.4 - 1.1*u**4), 1.95))
    panels.strip(raised(np.pi + .48*u, 6.8 + 0.75*u*u + (3.8 - 0.75*u*u)*v, 3.2))

    # Chunky AF1 eyestays + bold classic court flank wing positioned cleanly in the quarter below the ankle dip!
    for side in [-1, 1]:
        leather.strip(raised(side*(.55 + .18*u + .06*v),
                             3.4 + .28*u*u + v*(6.2 - .35*u*u), 2.3), reverse=side < 0)
        # Bold sculpted court flank panel sitting cleanly in the quarter & sweeping smoothly up to rear tab
        t_s = np.linspace(0, 1, 30)[None, :]
        v_s = np.linspace(0, 1, 8)[:, None]
        ang_s = side * (1.08 + 1.66 * t_s)
        y_mid = 2.0 + 0.25*np.sin(np.pi*t_s) + 5.1*(t_s**1.7)
        half_w = (1.65 - 0.95*t_s) * (0.55 + 0.45*ramp(t_s, 0.0, 0.10))
        h_pan = 2.1 + 0.5 * np.sin(np.pi * v_s)
        panels.strip(raised(ang_s + side*0.10*(1 - v_s), (y_mid - half_w) + 2*half_w*v_s, h_pan), reverse=side < 0)

    # Wide chunky flat AF1 laces (6 crisp bars)
    add_laces(leather, axes, raised, [3.95, 4.88, 5.85, 6.85, 7.85, 8.85], span=0.58, thickness=1.8, width=4.1, lift=4.5)

    # Signature rectangular AF1 metallic-style lace deubré sitting crisply on the bottom lace!
    u_tag = np.linspace(-1, 1, 11)[None, :]
    v_tag = np.linspace(0, 1, 6)[:, None]
    tag_h = 5.4 + 1.0 * np.sin(np.pi * v_tag)
    panels.strip(raised(.24*u_tag, 3.45 + 0.92*v_tag, tag_h))
    return leather, panels, gum


# =====================================================================
# 4. Classic Shell-Toe Court (shell-toe — Superstar silhouette)
#    Unmistakable high-relief 3D sculpted fluted rubber shell toe cap
#    (7 arched radial ribs with transverse scallop notches + front bumper
#    & collar bead), flat vintage cupsole, razor-straight parallel slanted
#    dual retro side bars, fat b-boy laces & rounded contrast heel tab!
# =====================================================================
SHELL_SECTIONS = np.array([
    [50.5,-65,204,23,  0, 2],
    [51.5,-66,200,34,  1, 2],
    [51.5,-66,190,44,  4, 3],
    [49.5,-65,171,52,  7, 4],
    [47.0,-64,139,58,  9, 5],
    [44.5,-63,110,65,  9, 5],
    [42.5,-62, 87,71, 11, 6],
    [40.5,-61, 67,77, 15, 8],
    [39.5,-60, 52,83, 20, 9],
    [39.5,-59, 43,90, 23,11],
    [38.5,-57, 37,95, 23,12],
    [35.5,-55, 33,97, 22,12],
    [31.5,-52, 29,95, 21,11],
    [29.5,-50, 27,89, 18,10],
    [29.0,-48, 26,78, 10, 5],
    [27.0,-44, 24,66,  1, 2],
], dtype=float)


def shell_contour(a, w, rear, tip, sole=False):
    s, c = np.sin(a), np.cos(a)
    z = rear + (tip - rear)*(.5 + .5*c)
    heel = 1 - ramp(z, -30, 62)
    medial = ramp(-s, -.15, .75)
    instep = bell(z, 38, 48)
    toe = ramp(z, 40, 160)
    # Iconic round rubber shell-dome forefoot silhouette
    dome = 1 + 0.05*ramp(z, 135, 198)*np.abs(s)
    x = 83 - 9.5*toe + s*w*(1 + .42*c*c)*dome*(
        1 - .08*heel + .08*toe - instep*(.040 + .085*medial)*(1 if sole else ramp(tip, 90, 178)))
    return x, z


def shell_rocker(z):
    return 6.2*ramp(z, 155, 212) + 2.4*ramp(-z, 38, 72)


def build_shell_toe():
    last, axes, raised = make_last(SHELL_SECTIONS, shell_contour, shell_rocker)
    leather = Pieces('sneaker-upper', [.95, .95, .93])
    panels = Pieces('sneaker-trim', [.11, .12, .15])
    gum = Pieces('sneaker-sole', [.91, .90, .86])
    a = ANGLES

    def ring(w, rear, tip, h, groove=0.0):
        x, z = shell_contour(a, w - groove, rear + groove, tip - groove, True)
        return xyz(x, h + shell_rocker(z), z)

    # Classic flat basketball herringbone cupsole with crisp architectural top welt groove
    cupsole = np.array([
        ring(47.5,-61.0,200.0, 0.72),
        ring(51.0,-65.0,204.0, 1.1),
        ring(52.6,-67.0,207.0, 2.8),
        ring(53.2,-67.6,207.6, 6.2),
        ring(52.7,-67.1,207.1, 7.6, groove=0.45),
        ring(53.2,-67.6,207.6, 9.2),
        ring(53.2,-67.6,207.6, 19.8),
        ring(52.4,-66.8,206.8, 21.0, groove=0.75),  # clean stitched cupsole channel (no dark line!)
        ring(53.0,-67.4,207.4, 22.4),
        ring(52.4,-66.8,206.8, 23.4),
        last(a, 0),
    ])
    rows = gum.strip(cupsole, True)
    cap_bottom(gum, rows, cupsole[0])

    # Smooth white leather upper rising cleanly all the way over the collar edge (no dark ankle ring!)
    leather.strip(last(a, np.linspace(0, 10.6, 24)[:, None]), True)
    leather.strip(last(a, np.linspace(10.6, 15, 11)[:, None]), True)

    # *** SIGNATURE HIGH-RELIEF 3D SCULPTED RUBBER SHELL TOE CAP (on sneaker-sole = matching rubber!) ***
    # 1) Molded bulbous rubber base shell dome cleanly uniting with the front cupsole
    u_sh = np.linspace(-1, 1, 45)[None, :]
    v_sh = np.linspace(0, 1, 14)[:, None]
    ang_sh = 0.80 * u_sh
    t_sh = 0.0 + v_sh * (3.62 - 0.52 * u_sh * u_sh)
    base_h = 1.45 + 0.55 * np.sin(np.pi * v_sh)
    gum.strip(raised(ang_sh, t_sh, base_h))

    # 2) 7 genuine high-relief sculpted 3D radial shell-rib arches with steep flanks & 2 scallop cross-grooves!
    #    Because each rib has steep curved walls (+3.8 mm relief), toon lighting & outline ink trace EVERY rib!
    v_rib = np.linspace(0.06, 0.92, 24)
    def scallop_notches(vv):
        # Two crisp recessed cross-grooves across the shell dome (signature Superstar diamond/scallop pattern!)
        n1 = 0.50 * np.exp(-((vv - 0.42) / 0.052)**2)
        n2 = 0.50 * np.exp(-((vv - 0.72) / 0.052)**2)
        return 1.0 - n1 - n2

    for u_c in np.linspace(-0.74, 0.74, 7):
        # Fan gently outward from toe tip toward the wider shell collar
        ang_c = 0.78 * u_c * (0.76 + 0.24 * v_rib)
        t_c = v_rib * (3.50 - 0.50 * (u_c * 0.92)**2)
        rib_w = 5.3 - 1.1 * abs(u_c)
        add_sculpted_rib(gum, axes, raised, ang_c, t_c, half_w_mm=rib_w, peak_h_mm=4.2, base_h_mm=1.05, notch_fn=scallop_notches)

    # 3) Sculpted 3D raised curved rubber shell collar bead separating the rubber shell from leather vamp
    u_bead = np.linspace(-0.98, 0.98, 41)
    ang_bead = 0.80 * u_bead
    t_bead = 3.58 - 0.52 * u_bead * u_bead
    add_sculpted_rib(gum, axes, raised, ang_bead, t_bead, half_w_mm=3.2, peak_h_mm=2.2, base_h_mm=1.35)

    # Classic rounded rear contrast heel mustache tab + bold tongue label patch!
    u = np.linspace(-1, 1, 19)[None, :]
    v = np.linspace(0, 1, 10)[:, None]
    leather.strip(raised(np.pi + u*(.85 + .25*v), 0.15 + v*(6.0 - 0.9*u**4), 1.4))
    panels.strip(raised(np.pi + .48*u, 6.2 + 0.9*u*u + (4.2 - 0.9*u*u)*v, 2.7))
    leather.strip(raised(.62*u, 3.8 + v*(7.0 - 0.7*u*u), 1.8))
    panels.strip(raised(.32*u, 8.7 + v*(1.6 - 0.12*u*u), 2.6))

    # Eyestays + RAZOR-STRAIGHT PARALLEL SLANTED DUAL RETRO SIDE BARS (solved in exact world (z, y)!)
    for side in [-1, 1]:
        leather.strip(raised(side*(.55 + .16*u + .06*v),
                             3.6 + .25*u*u + v*(6.0 - .35*u*u), 2.0), reverse=side < 0)
        # Two crisp, bold, mathematically straight parallel diagonal leather bars per side!
        # Leaning cleanly backward as they rise from the cupsole welt up toward the eyestay
        t_rows = np.linspace(0.18, 6.0, 18)
        y_approx = np.interp(t_rows, np.arange(len(SHELL_SECTIONS)), SHELL_SECTIONS[:, 3])
        w_prof = np.linspace(-1, 1, 7)[None, :]  # smooth 3D bevel across bar width
        h_bar = 1.7 + 0.85 * np.cos(w_prof * np.pi * 0.5)**0.65
        for z_base, t_cap in [(96.0, 5.75), (65.0, 6.65)]:
            t_cur = np.linspace(0.18, t_cap, 18)
            y_cur = np.interp(t_cur, np.arange(len(SHELL_SECTIONS)), SHELL_SECTIONS[:, 3])
            # Straight world-space slant leaning cleanly backward up to the sloped eyestay (-0.32 mm Z per mm Y)
            z_center = z_base - 0.32 * (y_cur - y_cur[0])
            half_z = 7.4  # crisp 14.8 mm bold retro bar width (clean ~16 mm gap between the 2 bars!)
            # Build (18 rows x 7 width cols) exact world-space grid projected onto the 3D shoe last
            ang_grid = np.empty((len(t_cur), w_prof.shape[1]), dtype=float)
            for j, wf in enumerate(w_prof[0]):
                ang_grid[:, j] = angle_for_z(last, side, t_cur, z_center + wf * half_z)
            t_grid = np.broadcast_to(t_cur[:, None], ang_grid.shape)
            panels.strip(raised(ang_grid, t_grid, h_bar), reverse=side < 0)

    # Signature FAT b-boy flat laces (wide hip-hop Superstar laces!)
    add_laces(leather, axes, raised, [4.25, 5.2, 6.2, 7.25, 8.35], span=0.61, thickness=1.9, width=5.0, lift=4.5)
    return leather, panels, gum


BUILDERS = {
    'flow-shoes': build_flow_shoes,
    'retro-runner': build_retro_runner,
    'court-af': build_court_af,
    'shell-toe': build_shell_toe,
}


def export_shoe(name, build_fn):
    model = Model((ROOT/'body-next3.glb').read_bytes())
    d = model.document
    for key in list(d):
        if key not in ('scene', 'scenes', 'nodes', 'skins', 'accessors', 'bufferViews'):
            del d[key]
    rig = d['skins'][0]
    bind_view = model.accessors[rig['inverseBindMatrices']]['bufferView']
    bind = np.frombuffer(model.old_data(model.views[bind_view]), '<f4')
    origin = (bind[12:15] + np.array(d['nodes'][rig['joints'][0]]['translation']))*1000
    scale = bind[0]*1000.
    rig['inverseBindMatrices'] = model.copy_accessor(rig['inverseBindMatrices'])
    names = [d['nodes'][i]['name'] for i in rig['joints']]
    for node in d['nodes']:
        if 'mesh' in node:
            node['name'] = name
    d.update(asset={'version': '2.0', 'generator': 'Pose Studio / Next 03'},
             buffers=[{}], materials=[], meshes=[{'name': name, 'primitives': []}],
             extras={'wardrobe': {'id': name, 'fit': 'next3', 'slot': 'footwear'}})

    def attr(values, ct=5126, bounds=False):
        raw = np.asarray(values, dtype={5126: '<f4', 5121: 'u1', 5123: '<u2'}[ct])
        assert np.isfinite(raw).all()
        extent = dict(min=raw.min(axis=0).tolist(), max=raw.max(axis=0).tolist()) if bounds else {}
        kind = 'SCALAR' if raw.ndim == 1 else 'VEC' + str(raw.shape[1])
        return model.accessor(bufferView=model.view(raw.tobytes(), target=34963 if ct == 5123 else 34962),
                              componentType=ct, type=kind, count=len(raw), **extent)

    for i, part in enumerate(build_fn()):
        p, faces, n = part.both()
        x, y, z = p.T
        assert len(p) < 65536 and np.min(abs(x)) > 10
        assert np.min(y) > .69, f'{name} {part.name} min y={np.min(y)}'
        radius = 46 + 46*ramp(y, 19, 59)
        toe = ramp(z, 125 - radius, 125 + radius)
        shin = ramp(y, 33, 118)*(1 - ramp(z, 12, 101))*.56
        weights = np.column_stack((1 - toe - shin, toe, shin, np.zeros(len(x))))
        assert weights.min() >= 0 and np.allclose(weights.sum(axis=1), 1)
        joints = np.zeros((len(p), 4), dtype='u1')
        for side, mask in [('left', x > 0), ('right', x < 0)]:
            joints[mask, :3] = [names.index(side + b) for b in ('Foot', 'Toe', 'Shin')]
        attrs = dict(POSITION=attr((p - origin)/scale, bounds=True), NORMAL=attr(n),
                     JOINTS_0=attr(joints, 5121), WEIGHTS_0=attr(weights))
        d['materials'].append({'name': part.name, 'doubleSided': True, 'pbrMetallicRoughness': {
            'metallicFactor': 0., 'roughnessFactor': .86, 'baseColorFactor': part.color + [1.]}})
        d['meshes'][0]['primitives'].append(dict(attributes=attrs, indices=attr(faces.ravel(), 5123), material=i))
        print(f'  {name}/{part.name}: {len(p)} verts, {len(faces)} tris, y=[{y.min():.1f},{y.max():.1f}], z=[{z.min():.1f},{z.max():.1f}]')

    target = ROOT/f'next3/{name}.glb'
    target.parent.mkdir(exist_ok=True)
    model.write(target)
    print(f'Wrote {target.name} ({target.stat().st_size} bytes)')


def export(targets=None):
    selected = targets or list(BUILDERS)
    for name in selected:
        if name not in BUILDERS:
            raise SystemExit(f'Unknown shoe id: {name} (choices: {", ".join(BUILDERS)})')
        export_shoe(name, BUILDERS[name])


if __name__ == '__main__':
    export(sys.argv[1:] or None)
