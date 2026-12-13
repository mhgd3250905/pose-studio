// Coordinates of the guides are in millimetres, local to the head. The first
// knot of each guide is projected onto the fitted scalp to bury the root.
export function buildLocs(ctx) {
  const { T, skull, CRANIUM_CENTER: center, ease, anatomicalHairlineEl, buildPartCollector,
    addScalpCap, addLock, sampleCurveFrames, finalizePart } = ctx;
  const tau = 2 * Math.PI;
  const point = ([x, y, z]) => new T.Vector3(x * .001, y * .001, z * .001);

  function shape(wide) {
    const hair = buildPartCollector(), fade = buildPartCollector();
    const bands = buildPartCollector(), edging = buildPartCollector(), piping = buildPartCollector();
    // Cut the sideburns directly into the fade, just ahead of the ear.
    const hairlineEl = az => anatomicalHairlineEl(az + .10 * Math.sign(az) *
      Math.exp(-(((Math.abs(az) - 1.18) / .30) ** 2)), {
      frontY: wide ? .147 : .144, templeY: .119, sideburnY: wide ? .068 : .064,
      earArchY: .098, behindEarY: .061, napeY: wide ? .040 : .032,
    });
    // Raise the bed of the roots through the crown only. The lower edge
    // stays close to the temples and rises in a shallow arch above the ear.
    addScalpCap(fade, {
      naz: 64, nel: 14, hairlineEl,
      offsetFn: (az, el, u) => {
        const height = ease((el - (wide ? .30 : .12)) / .76);
        const ripple = .0014 * Math.sin(9 * az + el * 2) * Math.cos(el);
        return .0026 + .002 * ease(u * 8) + height * ((wide ? .017 : .019) + ripple);
      },
    });

    // Short, swept root sections bridge the transition to the undercut.
    // They sit below the free lengths and run tangent to the actual skull.
    const roots = wide ? 14 : 15;
    for (let i = 0; i < roots; i++) {
      const az = tau * ((i + .2) / roots - .5), delta = (wide ? .22 : .23) * Math.cos(az);
      const low = Math.max(hairlineEl(az) + .055, wide ? .30 : .12);
      const guide = wide ? [[0, 0, .0025], [.30, .20, .008], [.65, .38, .018], [1, .62, .021]]
        : [[0, 0, .0025], [.32, .33, .012], [.69, .65, .025], [1, .92, .026]];
      const path = guide
        .map(([s, lift, off]) => skull.skullPoint(az + s * delta, low + lift, off));
      addLock(hair, path, { width: wide ? .016 : .020, thick: wide ? .0055 : .011, segs: 9, rootFraction: .2,
        taperPower: .63, twistDeg: Math.sin(az) * 17 });
    }
    if (wide) {
      // A short tuck along the exposed part feeds into the first long sweep.
      addLock(hair, [[-63,126,48],[-55,145,72],[-31,155,93],[-8,156,104]].map(point),
        { width: .012, thick: .007, segs: 10, rootFraction: .25, twistDeg: 17 });
    }

    function ring(col, frame, width, depth, shade) {
      const sides = col === hair ? (wide ? 8 : 7) : 16;
      const vertices = [];
      for (let k = 0; k < sides; k++) {
        const a = tau * k / sides;
        const v = frame.pt.clone().addScaledVector(frame.side, width * Math.cos(a))
          .addScaledVector(frame.out, depth * Math.sin(a));
        const i = col.addVertex(v.x, v.y, v.z);
        vertices.push(i);
        if (col === hair) hair.groom[i] = [.5 + .5 * Math.cos(a), frame.u, shade, .27 + .69 * Math.max(0, Math.sin(a))];
      }
      return vertices;
    }
    // side × out points down the strand. Both lips and caps face out.
    function join(col, a, b) {
      for (let k = 0; k < a.length; k++) {
        const j = (k + 1) % a.length;
        col.addQuad(a[k], a[j], b[j], b[k]);
      }
    }
    function cap(col, row, p, start, shade) {
      const c = col.addVertex(p.x, p.y, p.z);
      if (col === hair) hair.groom[c] = [.5, start ? 0 : 1, shade, .27];
      for (let k = 0; k < row.length; k++) {
        const j = (k + 1) % row.length;
        if (start) col.addTri(row[j], row[k], c);
        else col.addTri(row[k], row[j], c);
      }
    }

    // A bevelled wrap with two contrasting lips. Size it from the actual
    // strand at this station so the wrap follows its taper and flattening.
    function wrap(frame, w, d, length) {
      function band(col, profile) {
        let last;
        for (const [offset, scale] of profile) {
          const pt = frame.pt.clone().addScaledVector(frame.tangent, offset * length);
          const next = ring(col, { ...frame, pt }, w * scale, d * scale);
          if (last) join(col, last, next);
          else cap(col, next, pt, true);
          last = next;
        }
        cap(col, last, frame.pt.clone().addScaledVector(frame.tangent, profile.at(-1)[0] * length), false);
      }
      band(edging, [[-.50, .85], [-.43, 1.15], [.43, 1.15], [.50, .85]]);
      band(bands, [[-.36, 1.09], [-.30, 1.19], [.30, 1.19], [.36, 1.09]]);
      band(piping, [[-.45, 1.06], [-.41, 1.20], [-.32, 1.20], [-.29, 1.10]]);
    }

    let count = 0;
    function loc(radius, guide, cuff = 0, length = 14) {
      const points = guide.map(point);
      const root = points[0].clone().sub(center).normalize();
      points[0] = skull.skullPoint(Math.atan2(root.x, root.z), Math.asin(root.y), .003);
      // Span a full diameter when sampling the tangent. The softened
      // curvature keeps neighbouring rings in order on the inside bend.
      const curve = new T.CatmullRomCurve3(points, false, 'centripetal');
      const segs = wide ? 30 : 24, span = .0013 * radius / curve.getLength();
      const frames = sampleCurveFrames({
        getPoint: u => curve.getPointAt(u),
        getTangent: (u, v) => v.subVectors(curve.getPointAt(Math.min(1, u + span)),
          curve.getPointAt(Math.max(0, u - span))),
      }, segs);
      const phase = ++count * 2.4;
      const turns = Math.min(wide ? 2.68 : 2.05, curve.getLength() * (wide ? 10.8 : 15.8));
      const breadth = radius * .001, thickness = wide ? .90 : .95;
      const station = Math.round(cuff * segs);
      // Wind two overlapping lengths together. Each has its own continuous
      // root-to-tip coordinates so ink follows the actual helix. Their cross
      // sections share a plane to keep the inner turn free of kinks.
      for (const hand of [-1, 1]) {
        const shade = (count * .61803398875 + (hand + 1) * .21) % 1;
        let last, pt;
        for (const [j, frame] of frames.entries()) {
          const { u } = frame;
          const base = .36 + .64 * ease(u / .20);
          const taper = 1 - .18 * ease((u - .36) / .48) - .56 * ease((u - .84) / .16);
          const w = breadth * base * taper;
          const spin = phase + tau * turns * u + .19 * Math.sin(u * 11 + phase);
          const bind = cuff ? 1 - ease(Math.abs(j - station) / 2.4) : 0;
          const offset = hand * w * (.36 - .24 * bind) * (.6 + .4 * base);
          const ply = w * (.57 + .16 * bind + hand * .037 * Math.sin(phase + 16 * u));
          pt = frame.pt.clone().addScaledVector(frame.side, offset * Math.cos(spin))
            .addScaledVector(frame.out, offset * thickness * Math.sin(spin));
          const next = ring(hair, { ...frame, pt }, ply, ply * thickness, shade);
          if (last) join(hair, last, next);
          else cap(hair, next, pt, true, shade);
          if (hand === 1 && cuff && j === station)
            wrap(frame, w * .84, w * thickness * .84, .001 * length);
          last = next;
        }
        cap(hair, last, pt.addScaledVector(frames[segs].tangent, breadth * (.16 + .09 * hand)), false, shade);
      }
    }

    if (wide) swept(loc);
    else twistOut(loc);
    const style = wide ? 'ekko' : 'dreads';
    const part = (col, materialIndex, radialBlend) => ({
      name: 'hair_' + style + '_' + materialIndex, materialIndex,
      ...finalizePart(col, { center, radialBlend }),
    });
    const parts = [part(hair, 0, .25), part(fade, 3, .46)];
    if (wide) parts.push(part(bands, 2, .12), part(edging, 4, .12), part(piping, 5, .12));
    return parts;
  }
  return { dreads: shape(false), ekko: shape(true) };
}

// Short twist-out. A broken fringe slopes away from a small opening at
// the brow. The inner tiers crest higher and fold over the lower ones.
function twistOut(loc) {
  loc(12, [[-32,164,66],[-52,177,90],[-72,152,93],[-76,116,81],[-79,85,73]]);
  loc(11, [[-20,163,76],[-38,181,101],[-56,163,114],[-54,139,117],[-47,119,114]]);
  loc(12, [[-4,164,78],[-15,179,106],[-19,156,121],[-9,132,128],[1,110,125]]);
  loc(9, [[-12,181,37],[-3,193,80],[8,166,113],[17,143,122],[17,126,119]]);
  loc(12, [[20,164,73],[35,177,102],[36,151,120],[45,133,115],[50,116,112]]);
  loc(11, [[44,159,62],[64,173,88],[67,147,101],[69,120,94],[64,95,85]]);
  loc(9, [[51,143,63],[82,142,72],[92,104,69],[81,84,64]]);

  for (const s of [-1,1]) {
    const tilt = 8 * s;
    const side = guide => guide.map(([x,y,z]) => [s*x, y, z]);
    loc(11, side([[59,151,46],[83,172,57],[99,156,63],[99,126+tilt,48],[102,101+tilt,42]]));
    loc(12, side([[68,147,18],[95,171,28],[110,151,28],[106,127,19],[102,94-tilt,21]]));
    loc(10, side([[67,148,-9],[91,170,-8],[111,151,-3],[112,131,-13],[108,106,-16]]));
    loc(12, side([[56,151,-32],[83,161,-40],[105,138,-35],[100,100+tilt,-39],[95,72+tilt,-52]]));
    loc(10, side([[49,133,-60],[73,146,-78],[91,116,-75],[90,77-tilt,-72]]));
    loc(11, side([[33,139,-68],[53,147,-97],[65,120,-101],[61,84,-91],[68,64+tilt,-81]]));
    loc(12, side([[12,140,-77],[25,154,-101],[38,131,-114],[32,91,-113],[39,74-tilt,-108]]));
    // Long arcs of the second tier. Vary the endpoints and the tilt of
    // the arc rather than uniformly rotating the same strand.
    loc(12, side([[14,187,21],[36,207,58],[56,198+tilt,88],[65,172,109],[72,128+tilt,104]]));
    loc(13, side([[28,182,12],[58,204,34],[91,190,47],[106,156+tilt,51],[107,123+tilt,61]]));
    loc(12, side([[36,179,-3],[64,203,6],[92,197,2],[115,170-tilt,6],[118,140-tilt,4]]));
    loc(13, side([[27,182,-20],[58,205,-35],[94,186+tilt,-43],[106,151,-60],[107,114,-60]]));
    loc(12, side([[14,183,-31],[34,192,-76],[71,167,-94],[80,136+tilt,-97],[78,99+tilt,-96]]));
    loc(12, side([[8,173,-48],[23,178,-90],[48,155,-116],[48,105-tilt,-121]]));
  }
  loc(13, [[-7,150,-71],[-6,160,-103],[6,137,-116],[2,102,-121],[-10,89,-117]]);
  loc(11, [[-22,177,-38],[-27,179,-85],[-17,158,-120],[-28,122,-125]]);
  // Sweep the crown back into the rear lengths instead of ending the
  // guides at the part, so the roots interleave over the occiput.
  loc(12, [[-4,190,-3],[-24,211,-22],[-34,204,-54],[-25,187,-86],[-30,154,-108]]);
  loc(12, [[0,188,3],[19,211,-12],[46,205,-27],[63,190,-51],[72,166,-70],[84,138,-83]]);
  loc(13, [[-15,184,21],[-3,215,52],[23,210,87],[36,188,112],[29,143,128]]);
  loc(11, [[11,185,28],[-11,208,75],[-31,195,105],[-38,173,125],[-35,139,126]]);
  loc(12, [[-4,188,-4],[21,213,-32],[37,193,-77],[42,163,-100],[51,138,-113]]);
  loc(12, [[22,180,-22],[7,207,-52],[-2,190,-87],[-8,165,-113],[-12,135,-124]]);
}

// Wide, side-swept lengths. An exposed temple and short rear taper offset
// the larger arcing masses that turn down on the other side.
function swept(loc) {
  // Low fringe and face-framing lengths.
  loc(13, [[-54,151,44],[-41,172,88],[-6,166,112],[11,142,123],[7,114,122]]);
  loc(17, [[-42,164,53],[-21,190,92],[16,188,113],[47,161,121],[54,127,117],[50,94,111]],.76);
  loc(14, [[1,175,63],[42,182,90],[70,155,92],[77,119,94],[72,90,84]],.76,9);
  loc(11, [[47,151,64],[82,143,63],[88,108,60],[85,73,54]]);
  // Sweeping upper tier. Keep some negative space above the ear between
  // the two long sections so the outline reads from the side as well.
  loc(17, [[-53,156,29],[-43,193,70],[-1,212,88],[45,205,102],[73,175,111],[75,139,112]]);
  loc(18, [[-47,164,15],[-19,205,54],[29,220,69],[70,207,76],[96,174,84],[97,139,82],[96,106,75]]);
  loc(14, [[-20,178,8],[26,207,38],[69,192,52],[94,158,55],[103,126,47],[100,84,44]]);
  loc(18, [[-47,166,-2],[-12,211,23],[41,229,25],[86,216,38],[112,179,47],[116,126,41]]);
  loc(14, [[28,177,9],[62,185,22],[97,161,26],[103,128,23],[99,98,20]]);
  loc(16, [[-31,174,-11],[9,220,-4],[56,224,0],[95,204,7],[116,173,1],[120,139,2],[114,103,5]]);
  loc(18, [[-48,159,-23],[-18,204,-9],[24,221,-38],[70,220,-36],[106,191,-26],[113,155,-27],[104,115,-24]]);
  loc(15, [[25,176,-28],[68,190,-15],[98,157,-8],[106,113,-3]]);
  // Rear diagonal, with a second smaller binding visible from behind.
  loc(17, [[-42,149,-48],[-13,194,-56],[26,205,-70],[65,196,-68],[94,163,-55],[109,122,-57],[107,91,-59]]);
  loc(17, [[-20,161,-53],[15,178,-88],[55,167,-102],[84,135,-84],[82,102,-74],[79,63,-69]],.63);
  loc(14, [[28,158,-54],[68,157,-61],[96,128,-54],[97,75,-39]]);
  loc(16, [[-30,153,-62],[-7,167,-95],[28,154,-111],[50,124,-107],[53,87,-96]]);
  loc(16, [[-48,140,-51],[-32,145,-91],[-1,136,-113],[23,108,-119],[20,77,-107]]);
  loc(13, [[-37,126,-68],[-24,121,-100],[-7,102,-112],[-11,73,-104]]);
  loc(13, [[-55,135,-44],[-61,133,-78],[-42,104,-98],[-37,70,-92]]);
  // Near the part the lengths rise out of the roots and curve back,
  // showing a different silhouette on the short side.
  loc(13, [[-61,142,41],[-69,167,59],[-55,191,71],[-35,195,90]]);
  loc(15, [[-65,144,17],[-76,178,22],[-57,201,43],[-23,210,50]]);
  loc(14, [[-66,144,-11],[-75,176,-14],[-56,201,-2],[-32,205,27]]);
  loc(15, [[-59,145,-33],[-65,171,-44],[-48,199,-37],[-12,215,-16],[6,223,6]]);
  loc(12, [[-61,137,-38],[-71,158,-55],[-54,172,-79],[-33,159,-96]]);
  loc(11, [[-55,146,38],[-54,176,84],[-26,197,109],[9,191,129],[28,162,134],[29,128,131]]);
  loc(12, [[-40,170,1],[-19,208,23],[24,231,48],[69,214,65],[101,174,69],[111,138,64]]);
}
