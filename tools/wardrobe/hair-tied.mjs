// Head-local design in millimetres. +Z faces the viewer, +Y is up.
import { buildBuzz } from './hair-buzz.mjs';
import { scalpSampler } from './hair-scalp.mjs';

export function buildTied(ctx) {
  const { T, skull, CRANIUM_CENTER, ease, addLock, buildPartCollector, finalizePart } = ctx;
  const { sin, cos, PI, abs, max } = Math, tau = 2 * PI;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const up = V(0, 1, 0), front = V(0, 0, 1);
  const head = CRANIUM_CENTER.clone().multiplyScalar(1000);
  const vertex = (col, p) => col.addVertex(p.x / 1000, p.y / 1000, p.z / 1000);
  const steps = n => Array.from({length:n + 1}, (_, i) => i / n);
  function finish(style, parts) {
    return parts.map(([col, materialIndex, radialBlend = .3], i) => ({
      name: 'hair_' + style + '_' + (i + 1), materialIndex,
      ...finalizePart(col, {radialBlend}),
    }));
  }

  // Cross sections run clockwise from +Z towards +X when viewed from below.
  // Use a single vertex at a pole, never collapse a whole ring onto one point.
  function loft(col, n, rows, point, {loop = false, start, end, comb} = {}) {
    const rings = rows.map(row => Array.from({length:n}, (_, k) => vertex(col, point(k * tau / n, row))));
    if (comb) {
      const grain = col.groom ??= [];
      // Texture follows the same winding sections as the pulled hair and bun.
      rings.forEach((row,r) => row.forEach((id,k) => {
        const x = Math.abs(k*2/n-1);
        grain[id]=[x, .08+.85*r/(rings.length-1), comb, 1];
      }));
    }
    for (let i = loop ? 0 : 1; i < rings.length; i++) {
      const a = rings[(i + rings.length - 1) % rings.length], b = rings[i];
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        col.addQuad(a[j], a[k], b[k], b[j]);
      }
    }
    if (loop) return;
    for (const [ring, p, sign] of [[rings[0], start, -1], [rings.at(-1), end, 1]]) {
      if (!p) continue;
      const c = vertex(col, p);
      for (let j = 0; j < n; j++) col.addTri(ring[j], ring[(j + n + sign) % n], c);
    }
  }

  // Piping on a curved panel with an explicit facing direction.
  function cord(col, curve, segments, r, facing, loop = false, sides = 6) {
    const path = steps(segments).map(t => {
      const p = curve(t);
      const tangent = curve(t + .0001).sub(curve(t - .0001)).normalize();
      const x = tangent.clone().cross(facing).normalize(), z = x.clone().cross(tangent);
      return {p, x, z};
    });
    if (loop) path.pop();
    loft(col, sides, path, (a, {p,x,z}) => p.clone().addScaledVector(x, r*sin(a)).addScaledVector(z, r*cos(a)),
      {loop, start:path[0].p, end:path.at(-1).p});
  }

  function lock(col, pts, width, thick, twistDeg = 0, segs = 11) {
    addLock(col, pts.map(p => (p.isVector3 ? p.clone() : V(...p)).multiplyScalar(.001)),
      {width:width/1000, thick:thick/1000, segs, twistDeg, rootFraction:.54, taperPower:.74});
  }

  // A four-point glint with a swept lower ray. Repeated on the knit label.
  function glint(col, surface, size) {
    loft(col, 28, [[.87,-1],[1,.2],[.97,1.1],[.72,1.55]], (a,[r,d]) => {
      const x = .12*cos(a) + .88*cos(a)**3, y = .12*sin(a) + .88*sin(a)**3;
      return surface(size*r*(x + .26*y), size*r*y*(y < 0 ? 1.12 : 1), d);
    }, {start:surface(0,0,-1), end:surface(0,0,1.65)});
  }

  // The two hats share the hairline but expose different cuts below it.
  function underHat(knit) {
    const hair = buildPartCollector();
    ctx.addScalpCap(hair, {
      naz:52, nel:12, tuckDepth:.004,
      hairlineEl:a => ctx.anatomicalHairlineEl(a, {
        frontY:.136, templeY:.112, sideburnY:.075, earArchY:.089, behindEarY:.051, napeY:.036,
      }),
      offsetFn:(a,el,t) => .003 + .002*sin(PI*t),
    });
    // Side-swept fringe, with a clean gap over each eyebrow.
    const side = knit ? -1 : 1;
    const fringe = [
      [[[-35,147,90],[-18,137,102],[6,128,110],[25,knit?115:119,115]],14,6,-17],
      [[[-17,150,94],[9,135,101],[36,128,103],[52,118,101]],11,5,-13],
      [[[-44,148,83],[-40,130,98],[-29,122,107],[-9,114,116]],10,5,12],
      [[[-43,141,83],[-52,127,85],[-58,113,92],[-56,101,100]],12,5,8],
      [[[38,144,84],[51,129,84],[61,113,88],[61,98,94]],12,5,-10],
    ];
    for (const [pts,w,h,t] of fringe) lock(hair, pts.map(([x,y,z]) => [x*side,y,z]), w,h,t*side);
    for (const s of [-1,1]) {
      const curl = s === side;
      const temple = (pts,w,h,t) => lock(hair, pts.map(([x,y,z]) => [x*s,y,z]),w,h,t*s);
      temple([[62,121,62],[72,104,66],[81,85,73],[curl?75:82,knit?63:70,77]],14,6,13);
      temple([[77,110,42],[85,92,49],[88,72,46],[80,knit?42:55,52]],13,5,-16);
      temple([[78,106,44],[89,93,32],[91,77,31],[90,66,37]],8,4,19);
      if (knit) temple([[73,105,59],[84,87,60],[84,65,63],[91,52,58]],7,4,-8);
    }
    // Two uneven layers follow the occiput. Leave room for the ear helix.
    for (let row = 0; row < 2; row++) {
      const n = row ? 8 : 11;
      for (let i = 0; i < n; i++) {
        const u = i/(n-1)*2 - 1, a = u * (row ? 1.12 : 1.06);
        const wave = sin(4*i+row), sweep = side*(row ? -.16 : .12) + .075*wave;
        const midY = knit ? 74 : 81;
        const endY = (knit ? 17 : 26) + abs(u)*15 + wave*6 + row*11;
        const at = (b, y, rx, rz) => V(rx*sin(b), y, 6-rz*cos(b));
        const lift = row * 7;
        lock(hair, [
          at(a-sweep*.4, knit?95:105, 82,99),
          at(a, midY, 87+lift*.45,102+lift*.35),
          at(a+sweep*.58, (endY+midY)*.5, 89+lift,96+lift),
          at(a+sweep, endY, 82+lift+4*wave, 86+lift*1.8+6*wave),
        ], (row ? 15-3*u*u : 21)+wave*3, row ? 6 : 8, 14*wave, 10);
      }
    }
    return hair;
  }

  function baseball() {
    const cloth = buildPartCollector(), trim = buildPartCollector(), ivory = buildPartCollector();
    // Five gores, a full front panel and a scooped opening above the back strap.
    const hem = a => 96 + 42*max(0,cos(a))**2 + 43*ease((-cos(a)-.877)/.123)**.45;
    function dome(a, t, off = 0) {
      const h = t*PI/2, s = sin(h), c = max(0,cos(h));
      const bulge = c**.88 + .028*sin(2*h);
      const d = off*c + 1.2*sin(2*h)*cos(5*a);
      return V((96*bulge+d)*sin(a), hem(a)+(214-hem(a))*s+off*s, 6+(114*bulge+d)*cos(a));
    }
    const crown = [[0,-10],[0,-2],[.009,-.45], ...steps(18).slice(0,-1).map(t=>[.023+.977*t,0])];
    loft(cloth, 84, crown, (a,[t,d]) => dome(a,t,d), {start:V(0,108,6),end:dome(0,1)});
    for (const a of [1,2,3,4,5].map(n => PI*n/3)) {
      cord(trim, t => dome(a,.025+.925*t,.18), 17,.84, V(cos(a),0,-sin(a)));
    }
    // Low fabric-covered button and two pairs of ventilation eyelets.
    const button = V(0,214,6);
    loft(trim, 20, [[7,-1],[9,1],[8,3],[5,4]], (a,[r,y]) => V(r*sin(a),214+y,6+r*cos(a)),
      {start:button.clone().addScaledVector(up,-1),end:V(0,219,6)});
    for (const a of [-2.52,-1.58,1.58,2.52]) {
      const center = dome(a,.43);
      const point = (u,r,d) => dome(a+cos(u)*r/84,.43+sin(u)*r/142,d);
      loft(trim, 14, [[3.6,-1],[3.6,.7],[2.9,1.3],[1.7,1.2]], (u,[r,d]) => point(u,r,d),
        {start:center,end:dome(a,.43,.2)});
    }

    // Outer contour of the bill rolls from the dark underbill up over the rim.
    // Its rear semicircle is buried in the crown to avoid a paper-thin join.
    function bill(a,r,d) {
      const x = 86*r*sin(a), z = 90 + r*(93*cos(a)-16*sin(a)**2);
      return V(x,139-23*(x/87)**2-.16*(z-120)-.0011*(z-120)**2+d,z);
    }
    const radii = steps(9).slice(1).map(t=>t*.98);
    loft(trim,64,[...radii.map(r=>[r,-2.5]),[.996,-1.8],[1,-.7]],(a,[r,d])=>bill(a,r,d),{start:bill(0,0,-2.5)});
    loft(cloth,64,[[1,-.7],[1,.9],[.996,1.9],...radii.reverse().map(r=>[r,2.5])],(a,[r,d])=>bill(a,r,d),{end:bill(0,0,2.5)});
    cord(trim,t => bill((t-.5)*3.78,.93,2.85),46,.7,up);

    // Short return on the strap, with a rounded buckle and adjustment holes.
    const strap = (a, y, d) => V(-(96+d)*sin(a),y,6-(114+d)*cos(a));
    // Rounded rectangular cross-section runs along the strap from right to left.
    function strapPiece(col, from, to, d) {
      const edge = [[-6,2],[-6.5,1],[-6,-1],[6,-1],[6.5,1],[6,2]];
      loft(col,6,steps(18), (u,t) => {
        const [y,r] = edge[Math.round(u*6/tau)];
        return strap(from+(to-from)*t,103+y,d+r);
      }, {start:strap(from,103,d),end:strap(to,103,d)});
    }
    strapPiece(trim,-.59,.59,1.3);
    strapPiece(cloth,.08,.5,4.1);
    const rounded = v => Math.sign(v)*abs(v)**.42;
    cord(ivory, t => strap(.115+.086*rounded(cos(t*tau)),103+8.2*rounded(sin(t*tau)),7),24,1.65,front,true);
    for (const a of [-.33,-.23,-.13,-.03]) {
      ctx.addEllipsoid(cloth,strap(a,103,3.5).multiplyScalar(.001),.0025,.0025,.001,10,5);
    }

    const mark = (x, y, size) => glint(ivory, (u,v,d) => dome((x+u)/89,.29+(y+v)/123,d+.38),size);
    mark(1,0,16);
    mark(-15,10,5);
    return finish('cap', [[underHat(false),0,.45],[cloth,2],[trim,4],[ivory,5]]);
  }

  function beanie() {
    const knit = buildPartCollector(), trim = buildPartCollector(), ivory = buildPartCollector();
    const hem = a => 91 + 45*max(0,cos(a))**2 - 9*max(0,-cos(a))**2 + 3*sin(a);
    const cuff = (a, y, d) => V((104+d)*sin(a),hem(a)+y,6+(119+d)*cos(a));
    // The cuff curls back under itself on both edges.
    loft(knit,88,[[0,-6],[.7,-3],[2,-1],[5,0],[13,.5],[24,0],[29,-.4],[32,-2],[33,-5],[32,-11],[3,-11],[.5,-9]],
      (a,[y,d]) => cuff(a,y,d),{loop:true});
    loft(trim,88,[[29,-8],[32,-5],[35,-6],[36,-9],[32,-12]],(a,[y,d]) => cuff(a,y,d),{loop:true});

    // The wool gathers in five soft darts as the crown leans back and left.
    const crown = [
      [0,92,106,0,6],[.10,95,110,0,6],[.15,97,111,0,6],[.20,98,112,0,5],
      [.26,99,112,0,4],[.32,99,110,-1,2],[.40,97,107,-2,0],[.46,96,103,-3,-3],
      [.52,93,99,-4,-6],[.58,90,95,-5,-9],[.64,86,89,-6,-12],[.70,82,82,-7,-15],
      [.76,76,75,-9,-18],[.82,70,67,-10,-21],[.87,62,59,-11,-24],[.91,54,51,-12,-27],
      [.95,45,43,-13,-30],[.98,35,33,-14,-32],[1,24,22,-15,-34],[.99,12,11,-16,-35],
    ];
    loft(knit,84,crown,(a,[t,x,z,cx,cz]) => {
      const b = a+.32*t;
      const dart = (1+cos(5*b))**4/16;
      const fold = -4*dart*ease((t-.44)/.43) + sin(3*b)*sin(PI*t)*1.9;
      const low = hem(a)+18;
      const y = low + (231-low)*t + (2.5*sin(3*b)-3*dart)*t**3;
      return V(cx+(x+fold)*sin(a),y,cz+(z+fold)*cos(a));
    }, {start:V(0,112,6), end:V(-16,226,-35)});

    // Woven insignia placed off centre over the rolled edge.
    const label = (x,y,d) => cuff(.53+x/107,16+y,d);
    const corner = x => Math.sign(x)*abs(x)**.3;
    loft(ivory,32,[[.96,-3],[1,1],[.96,2.4],[.64,2.6]],(a,[r,d]) =>
      label(14*r*corner(cos(a)),15*r*corner(sin(a)),d),{start:label(0,0,-3),end:label(0,0,2.7)});
    glint(trim, (x,y,d) => label(x,y,3+d),8);
    return finish('beanie', [[underHat(true),0,.45],[knit,1],[trim,4],[ivory,5]]);
  }

  function bun() {
    const hair = buildPartCollector(), band = buildPartCollector(), trim = buildPartCollector();
    const surface = scalpSampler(ctx);
    const axis = V(0, .916, -.401).normalize(), east = V(1, 0, 0), north = east.clone().cross(axis);
    const knot = head.clone().addScaledVector(axis, 107);
    const local = (x, y, z) => knot.clone().addScaledVector(east, x).addScaledVector(axis, y).addScaledVector(north, z);
    const round = (a, h, r) => local(r * sin(a), h, r * cos(a));

    // Matches buildBuzz(true)'s exact forehead & temple-corner hairline (131.1mm center ->
    // 133.3mm temple corner) so ZERO exposed buzz strip or temple U-notch can ever show!
    function hairlineY(a) {
      const absA = abs(a);
      if (absA < .72) {
        const buzzLine = 137.0 - .8 * ease((absA - .42) / .30);
        const buzzShift = 4.4 * (1 - ease((absA - .55) / .65)) + 1.2 * cos(absA * 5);
        return buzzLine - buzzShift - .35;
      }
      if (absA < 1.05) return 133.27 + 1.13 * ease((absA - .72) / .33);
      return 134.4 - 26.0 * ease((absA - 1.05) / 1.95);
    }

    function pulled(a, t, off = 0) {
      a = Math.atan2(sin(a), cos(a));
      const startY = hairlineY(a);
      const root = surface(a, startY * .001, -.0012).multiplyScalar(1000);
      const startDir = root.clone().sub(head).normalize();
      const angle = startDir.angleTo(axis);
      const radial = startDir.clone().addScaledVector(axis, -startDir.dot(axis)).normalize();
      const dir = axis.clone().multiplyScalar(cos(angle * (1 - t))).addScaledVector(radial, sin(angle * (1 - t)));
      const az = Math.atan2(dir.x, dir.z), elev = Math.asin(Math.max(-1, Math.min(1, dir.y)));
      const r = skull.skullR(az, elev) * 1000;
      // Steps cleanly through buildBuzz before flutes begin (t <= 0.065), then stays >= +1.5mm
      // above buildBuzz(true)'s crown lift everywhere -> zero melting-wax lines or hem dashes!
      const lift = -1.4 * (1 - ease(t / .035))
        + (3.4 + 4.3 * ease(t / .24) + 1.6 * sin(PI * t) + 2.8 * ease((t - .72) / .28)) * ease(t / .075);
      return head.clone().addScaledVector(dir, r + lift + off);
    }

    // 1. ONE SILKY, FULL-LENGTH CONTINUOUS FLUTED CROWN SURFACE:
    // Flush on buildBuzz(true)'s forehead/temple hairline, smooth crossing at undercut fade,
    // and clear of buildBuzz everywhere above t=0.065 -> zero melting-wax lines or temple notch!
    {
      const n = 128;
      const tSteps = [0, .02, .05, .085, .13, .19, .26, .34, .43, .52, .61, .70, .79, .87, .94, 1.0];
      const grain = hair.groom ??= [];
      const rings = tSteps.map((t, rIdx) => {
        const u = rIdx / (tSteps.length - 1);
        // Zero flute wobble while crossing buildBuzz (t <= 0.065) -> razor-clean rear & temple hem!
        const fluteAmp = 1.25 * ease((t - .065) / .14) * (1 - .40 * ease((t - .70) / .30));
        return Array.from({ length: n }, (_, k) => {
          const a = (k / n - .5) * tau;
          const swirl = .06 * sin(PI * t) * (a >= 0 ? 1 : -1);
          const phi = a + swirl;
          const primary = sin(phi * 22 + .35 * sin(phi * 5));
          const secondary = .45 * cos(phi * 44 - .8);
          const flute = .72 * primary + .28 * secondary;
          const pt = pulled(a, t, fluteAmp * flute);
          const id = vertex(hair, pt);
          // Encode clean STREET_CUT ridge/valley contrast continuously from hairline to tie
          const ridge01 = Math.max(0, Math.min(1, .52 + .42 * flute * ease(t / .12)));
          grain[id] = [Math.abs(k * 2 / n - 1), u, .50 + .12 * sin(phi * 11), t < .015 ? .02 : .36 + .56 * ridge01];
          return id;
        });
      });
      for (let i = 1; i < rings.length; i++) {
        const a = rings[i - 1], b = rings[i];
        for (let j = 0; j < n; j++) {
          const k = (j + 1) % n;
          hair.addQuad(a[j], a[k], b[k], b[j]);
        }
      }
      const c0 = vertex(hair, head), c1 = vertex(hair, pulled(0, 1, -.5));
      grain[c0] = [.5, 0, .50, .02];
      grain[c1] = [.5, 1, .50, .70];
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        hair.addTri(rings[0][k], rings[0][j], c0);
        hair.addTri(rings.at(-1)[j], rings.at(-1)[k], c1);
      }
    }

    // 2. Compact, sculpted graphic anime topknot bun core.
    {
      const bunRows = [
        [-20, 17], [-11, 16.5], [0, 16], [6, 19.5], [10, 28], [15, 34.5], [21, 38.5],
        [27, 39.5], [33, 37.5], [39, 32.5], [44, 25.5], [47, 16], [48, 7.5],
      ];
      const n = 56;
      const grain = hair.groom ??= [];
      const rings = bunRows.map(([h, r], rIdx) => {
        const u = rIdx / (bunRows.length - 1);
        const t = ease((h - 3) / 45);
        return Array.from({ length: n }, (_, k) => {
          const a = k * tau / n;
          const b = a + 1.75 * t;
          const ridge = sin(a * 5) + .42 * cos(3 * a + .6);
          const rad = r + ridge * 2.2 * sin(PI * t);
          const pt = local(rad * sin(b) * 1.02 - 1.5 * t, h + (1.6 * ridge - 2.0 * sin(b)) * t, rad * cos(b) * .98 + 1.5 * t);
          const id = vertex(hair, pt);
          const ridge01 = Math.max(0, Math.min(1, .5 + .35 * ridge));
          grain[id] = [Math.abs(k * 2 / n - 1), u, .62, .42 + .48 * ridge01];
          return id;
        });
      });
      for (let i = 1; i < rings.length; i++) {
        const a = rings[i - 1], b = rings[i];
        for (let j = 0; j < n; j++) {
          const k = (j + 1) % n;
          hair.addQuad(a[j], a[k], b[k], b[j]);
        }
      }
      const c0 = vertex(hair, local(0, -20, 0)), c1 = vertex(hair, local(-2, 48, 1.5));
      grain[c0] = [.5, 0, .5, .35];
      grain[c1] = [.5, 1, .6, .85];
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        hair.addTri(rings[0][k], rings[0][j], c0);
        hair.addTri(rings.at(-1)[j], rings.at(-1)[k], c1);
      }
    }

    // 8 varied graphic wrapping locks spiraling tightly around the topknot (organic rounded knot,
    // no stacked finger-like protrusions on the right edge in Front 0°).
    for (let i = 0; i < 8; i++) {
      const a = tau * i / 8 + .15 * sin(i * 2.3), w = sin(1.9 * i);
      const pts = [[0, 6, 17], [.44, 14, 30.5], [.94, 23, 38.5], [1.44, 34, 37.5], [1.92, 43, 25], [2.30, 46, 9]]
        .map(([b, h, r]) => round(a + b, h + 1.8 * w, r + 1.2 * w).multiplyScalar(.001));
      addLock(hair, pts, {
        width: (14 + 1.4 * w) * .001, thick: .0066, segs: 16,
        twistDeg: 12 * w, rootFraction: .70, taperPower: 1.36, crest: .0008,
      });
    }
    // Two compact asymmetric tail flicks tucked behind the bun (never sticking sideways like fingers!).
    for (const [pts, w, th, tw] of [
      [[[4, 28, -22], [14, 32, -38], [20, 28, -46]], 11, 5.2, -13],
      [[[-6, 24, -22], [-15, 28, -36], [-20, 22, -44]], 10, 4.8, 13],
    ]) {
      addLock(hair, pts.map(p => local(...p).multiplyScalar(.001)), {
        width: w * .001, thick: th * .001, segs: 12, twistDeg: tw,
        rootFraction: .54, taperPower: 1.56, crest: .0007,
      });
    }

    // Crisp streetwear double-wrap hair tie lifted slightly (+2.5mm) so it catches light
    // even from low-angle front shots (respects CAP_COLORS).
    loft(band, 44, [[-4.5, 17], [-3.5, 22.8], [-.5, 25.5], [3.5, 25.5], [7.5, 24.2], [9.5, 21.5], [8.5, 17], [-2.5, 16]],
      (a, [h, r]) => round(a, h + .9 * sin(2 * a), r), { loop: true });
    cord(trim, t => round(t * tau, 1.2 + 1.3 * sin(t * tau), 25.6), 44, 1.6, up, true);

    return [
      ...buildBuzz(ctx, true).buzz,
      ...finish('bun', [[hair, 7, .74], [band, 2, .25], [trim, 4, .25]]),
    ];
  }

  return {bun:bun(),cap:baseball(),beanie:beanie()};
}
