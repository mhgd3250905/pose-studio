// Hand-shaped locks in the shared head-bone frame. All dimensions in this
// file are millimetres, +Z faces the viewer, angles start at the forehead.
export function buildCuts(ctx) {
  const { T, skull, CRANIUM_CENTER, ease, piecewiseLinear, addScalpCap, addLock, buildPartCollector, finalizePart } = ctx;
  const rad = Math.PI / 180;
  const sides = [-1, 1];
  const point = ([x, y, z]) => new T.Vector3(x * .001, y * .001, z * .001);

  // Keep the ear arch clear. Give each cut its own hairline and volume
  // beneath the longer locks, especially at the part and behind the ears.
  function cut(name, { front, temple, nape, lift, crown, part = 0, comb = 0 }) {
    const col = buildPartCollector();
    const line = [[0, front], [22, front + 3], [43, front - 4], [57, temple],
      [68, 78], [81, 94], [99, 92], [111, 84], [123, nape + 21], [153, nape + 5], [180, nape]];
    addScalpCap(col, {
      naz: 60, nel: 19, comb,
      hairlineEl(az) {
        const y = piecewiseLinear(Math.abs(az) / rad, line);
        return skull.elForTargetY(az, y * .001, .003);
      },
      offsetFn(az, el, u) {
        const x = Math.sin(az) * Math.cos(el), z = Math.cos(az) * Math.cos(el);
        const volume = ease(u / .58);
        const split = part * Math.exp(-(((x - .025) / .19) ** 2)) * ease((z + .42) / .75);
        return .001 * (3 + volume * (crown - split + lift * Math.max(z, 0) + 1.5 * x));
      },
    });
    // A fine lock travels with its neighbour before peeling off at the
    // end. Transport the side vector through bends and vary the length
    // within each pair so the tips never trace two parallel contours.
    function wisp(curve, width, depth, twist, sign, phase, segs) {
      const path = [];
      const side = new T.Vector3(), q = new T.Quaternion();
      let prev;
      for (let j = 0; j <= 7; j++) {
        const t = j / 7, u = .05 + t * (.82 + .12 * phase);
        const p = curve.getPointAt(u), tangent = curve.getTangentAt(u);
        const lateral = p.clone().sub(CRANIUM_CENTER).normalize().cross(tangent);
        if (!prev) side.copy(lateral).normalize();
        else {
          side.applyQuaternion(q.setFromUnitVectors(prev, tangent));
          if (side.dot(lateral) > 0) side.lerp(lateral, .32).normalize();
        }
        prev = tangent;
        const across = side.clone().applyAxisAngle(tangent, twist * u * rad);
        const out = tangent.clone().cross(across);
        const lift = ease(t / .34), loose = ease((t - .56) / .44);
        p.addScaledVector(across, sign * width * (.12 + lift * (.58 + phase * .19) - loose * .28));
        p.addScaledVector(out, depth * lift * (.78 + .2 * Math.sin(t * 6 + phase) - .38 * loose));
        path.push(p);
      }
      addLock(col, path, {
        segs: Math.max(9, Math.round(segs * .78)), width: width * (.2 + .11 * phase),
        thick: depth * .42, twistDeg: twist - 12 * sign, rootFraction: .55, taperPower: 1.27,
      });
    }
    function lock(span, height, twistDeg, path, segs = 12, split) {
      const guide = path.map(point), width = span * .00088, thick = height * .00072;
      addLock(col, guide, { segs, width, thick, twistDeg,
        rootFraction: .62, taperPower: 1.35, backBias: .55,
      });
      const branch = split ?? (span >= 14 ? Math.sign(twistDeg) : 0);
      if (!branch) return;
      const curve = new T.CatmullRomCurve3(guide, false, 'centripetal');
      const phase = (Math.abs(path[1][0] * .178 + path[1][2] * .236) % 1);
      wisp(curve, width, thick, twistDeg, Math.sign(branch), phase, segs);
      if (Math.abs(branch) === 2) wisp(curve, width, thick, twistDeg, -Math.sign(branch), 1 - phase, segs);
    }
    // Scalp-relative control points for the lower layers. Start inside
    // the cap and let the ends peel away from it along the comb direction.
    function sweep(width, depth, twist, path, segs = 11, split) {
      lock(width, depth, twist, path.map(([angle, y, gap]) => {
        const a = angle * rad, d = gap * .001;
        const p = skull.skullPoint(a, skull.elForTargetY(a, y * .001, d), d);
        return [p.x * 1000, y, p.z * 1000];
      }), segs, split);
    }
    function templeLocks(s, length, fullness) {
      const v = s * 3;
      lock(10 + fullness, 3.8, s * 14, [
        [s * 64, 133, 42], [s * 82, 102, 49], [s * 82, 78, 41], [s * 74, length + v, 47],
      ]);
      lock(6, 3, -s * 22, [
        [s * 67, 125, 39], [s * 89, 100, 35], [s * 86, 78 + v, 31],
      ], 10);
    }
    // Uneven low graduation. The centre locks rest on the nape, while
    // the two outside ends turn forward just behind the ears.
    function graduation(flare, sweepAngle) {
      for (const [angle, rise, span, lean] of [
        [117, 27, 15, -8], [137, 10, 21, -5], [158, 6, 22, 8],
        [181, 0, 24, -4], [205, 8, 22, -7], [226, 14, 20, 6], [245, 29, 15, 6],
      ]) {
        const side = angle < 180 ? 1 : -1;
        const a = angle - side * sweepAngle;
        sweep(span, 5, 2 * lean, [
          [a, 139, 2], [a + side * sweepAngle * .65, 104, 10],
          [angle, 68 + rise * .55, 8 + flare], [angle + lean * .8, nape + rise - 3, 4 + flare],
        ], 11, 0);
      }
    }
    function finish() {
      const part = finalizePart(col, { radialBlend: .48 });
      return [{ name: 'hair_' + name, materialIndex: 0, ...part }];
    }
    return { lock, sweep, templeLocks, graduation, finish };
  }

  function mid() {
    const { lock, sweep, templeLocks, graduation, finish } = cut('mid',
      { front: 151, temple: 115, nape: 31, lift: 10, crown: 14, part: 8 });
    graduation(4, 6);
    for (const s of sides) {
      const d = 4 * s;
      templeLocks(s, 48, 3);
      // Curtains split at a soft curving part. The folded inner edges
      // frame a triangle of forehead. A longer curl falls at one temple.
      lock(20,7,-s*33,[
        [3,163,62],[4+s*21,183+d,100],[s*43,163+d,115],[s*58,131+d,103],[s*52,113+d,96],
      ],18,2);
      lock(23,8,-s*12,[
        [2+s*6,174,41],[s*41,195+d,74],[s*69,171,95],[s*79,128,76],[s*71,78-d,62],
      ],18,-2);
      lock(13,5,s*23,[[s*38,162,55],[s*74,157,73],[s*90,119,65],[s*96,96+d,45]]);
      lock(24,8, s*26,[[1,178,26],[s*46,203+d,43],[s*83,174,61],[s*99,133+d,36],[s*90,95,24]],17);
      lock(24,7, s*18,[[2,180,6],[s*47,207,8],[s*89,179-d,12],[s*105,134,4],[s*98,96+d,-14]],17);
      lock(23,8,-s*20,[[-2,181,-15],[s*44,199,-26],[s*82,173,-35],[s*103,128,-40],[s*87,77,-48]],16);
      lock(21,6, s*11,[[s*9,177,-33],[s*47,181,-61],[s*69,150,-79],[s*83,108,-78],[s*63,65+d,-76]],16);
      lock(10,4,-s*21,[[s*9,178,46],[s*40,200+d,53],[s*65,185,77],[s*88,144,81]],14);
      lock( 8,4, s*18,[[s*61,161,54],[s*88,151,66],[s*94,116,51],[s*84,82+d,41]]);
      lock(11,4, s*19,[[s*53,168,4],[s*89,174,28],[s*106,143,31],[s*107,109-d,20]]);
      lock( 9,4,-s*14,[[s*59,154,-31],[s*92,143,-60],[s*90,100,-67],[s*96,78-d,-52]]);
      lock(10,4, s*12,[[0,183,-3],[s*33,207,22],[s*74,192,40],[s*99,151+d,48]],15);
      lock(12,4,-s*16,[[2,182,-9],[s*43,204,-17],[s*85,177,-26],[s*106,132,-24],[s*101,89-d,-31]],16);
      lock( 6,3,-s*11,[[s*15,169,56],[s*52,186,95],[s*75,151,95],[s*80,99-d,75]],14);
      lock( 5,2, s*12,[[s*39,164,63],[s*65,160,100],[s*76,129,97],[s*69,85+d,76]],14);
      // Fold outwards from the central part, covering the join with
      // both the front curtains and the lower layers of the back.
      lock(16,5,-s*17,[[1,182,-2],[s*9+3,201,42],[s*29,192+d,84],[s*57,156,108],[s*72,112,90]],17);
      lock(10,4, s*12,[[2,183,14],[s*22,207,46],[s*49,191,83],[s*73,148,92]],14);
      lock(17,5, s*14,[[1,182,6],[s*16,201,-38],[s*38,176,-79],[s*46,137,-102],[s*39,95+d,-104]],17);
      lock(14,4,-s*15,[[1,177,-6],[s*4,197,-53],[s*11,162,-96],[s*18,126,-114],[s*11,75-d,-105]],16,0);
      // Lower sections roll in toward the neck and leave the ear visible.
      sweep(18,5, 17*s,[[s*66,136,1],[s*79,123,15],[s*98,106,14],[s*110,90,12]]);
      sweep(19,6,-24*s,[[s*99,139,3],[s*110,116,17],[s*117,90,17],[s*111,55+d,16]]);
      sweep(20,6, 19*s,[[s*124,141,3],[s*131,106,19],[s*133,81,20],[s*128,47-d,16]]);
      sweep(19,6, 22*s,[[s*147,131,1],[s*155,107,17],[s*156,79,18],[s*149,49+d,15]]);
      sweep(22,7, s*18,[[s*164,162,3],[s*154,145,20],[s*148,112,23],[s*141,87+d,22]]);
      sweep( 9,4,-s*26,[[s*131,107,4],[s*138,84,17],[s*143,58,17],[s*140,33-d,13]]);
    }
    lock(10,4,-26,[[11,155,71],[ 8,164,106],[13,146,124],[27,121,118]],15);
    lock( 7,3,-23,[[-7,158,76],[-13,178,109],[-31,162,124],[-36,139,125]],14);
    lock( 9,4, 27,[[-26,154,81],[-48,148,111],[-68,124,98],[-73,95,65]],14);
    lock(10,4, 16,[[ 23,151,81],[ 51,155,113],[ 67,130,103],[ 68,99,79]],14);
    lock(24,7,-18,[[2,179,9],[-13,198,-33],[-16,179,-80],[10,139,-107],[21,108,-113]],17,0);
    sweep(22,6,11,[[161,148,3],[174,124,18],[184,88,20],[177,47,15]]);
    return finish();
  }

  function wolf() {
    const { lock, sweep, templeLocks, finish } = cut('wolf',
      { front: 136, temple: 111, nape: 26, lift: 8, crown: 12 });
    // The long underlayer turns in at the neck and flicks out again.
    for (const [x,y,z,bend] of [
      [-86,13,-65,-6],[-65,-8,-91,-5],[-47,-24,-86,7],[-17,-39,-105,-6],
      [9,-33,-95,9],[39,-27,-103,6],[60,-4,-82,-4],[86,10,-71,7],
    ]) {
      const back = Math.sqrt(1 - (x / 111) ** 2);
      lock(18,7,bend*2,[
        [x*.70,120,-83*back],[x*.93,81,-100*back],[x*.86,42,-91*back],
        [x*.85+bend,17+y*.38,-89*back],[x+bend,y,z],
      ],13, 0);
    }
    for (const s of sides) {
      const d = 5 * s;
      templeLocks(s, 41, 3);
      lock(15,6,-s*24,[[s*63,148,36],[s*87,117,58],[s*89,77,55],[s*82,48,65],[s*75,24+d,70]],15);
      lock(10,4, s*16,[[s*68,138,29],[s*92,101,33],[s*95,72,33],[s*102,49-d,44]]);
      lock( 5,2, s*7,[[s*65,136,49],[s*88,95,67],[s*82,68,71],[s*71,42+d,77]]);
      lock(20,7,-s*20,[[s*68,135,-25],[s*98,109,-38],[s*95,68,-36],[s*89,44,-46],[s*108,14+d,-62]],14);
      lock(18,6, s*30,[[s*54,129,-52],[s*82,92,-69],[s*75,51,-73],[s*85,24,-81],[s*104,9+d,-93]],14);
      lock(17,6,-s*20,[[s*33,132,-66],[s*52,91,-96],[s*48,50,-98],[s*60,14+d,-104]],13,0);
      lock( 8,4,-s*16,[[s*62,109,-44],[s*94,77,-55],[s*93,45,-60],[s*115,24+d,-72]]);
      lock(10,4, s*26,[[s*39,92,-70],[s*61,65,-97],[s*57,31,-93],[s*74,-3+d,-106]]);
      lock(13,5, s*19,[[s*23,98,-68],[s*26,65,-105],[s*29,19,-99],[s*40,-17+d,-113]]);
      sweep(17,6, 16*s,[[s*65,147,0],[s*79,123,18],[s*96,103,22],[s*111,91+d,22]],11,0);
      sweep(19,6,-18*s,[[s*88,152,0],[s*111,128,20],[s*122,103,23],[s*121,76+d,29]],11,0);
      sweep(16,5,-24*s,[[s*131,152,1],[s*143,117,22],[s*144,88,26],[s*134,50-d,34]]);
      sweep(17,6, 17*s,[[s*157,162,2],[s*149,134,18],[s*154,104,21],[s*171,70+d,27]],11,0);
      sweep(12,4,-19*s,[[s*163,129,2],[s*155,100,22],[s*156,68,26],[s*146,32+d,32]]);

      // The sides share the crown of the fringe. Sweep back over the
      // ear first, then turn down to join the long locks at the nape.
      lock(19,6, s*13,[[16,181,-6],[s*38+4,201,22],[s*77,175,38],[s*99,137,30],[s*105,100+d,0]],16);
      lock(21,7,-s*17,[[17,181,-9],[s*43,199,-8],[s*84,169,1],[s*104,131,-14],[s*111,113-d,-44]],16);
      lock(17,5, s*12,[[18,180,-12],[s*49,193,-34],[s*84,158,-44],[s*97,121,-62],[s*91,87+d,-73]],16);
      lock(16,5, s*16,[[11,178,-13],[s*32,185,-58],[s*69,158,-79],[s*81,118,-88],[s*78,77-d,-94]],16);
      lock( 7,3,-s*19,[[s*52,168,20],[s*88,164,19],[s*106,135,9],[s*113,114,-15]]);
    }
    // Off-centre whorl. Every main bang starts underneath it, arches
    // over the skull and splits before curling across the forehead.
    lock(18,6, 17,[[13,179,-7],[-29,199,37],[-67,173,69],[-87,129,68],[-94,87,52]],17);
    lock(20,6,-13,[[12,181,-5],[-12,204,39],[-49,179,87],[-75,141,88],[-81,94,67]],18);
    lock(18,6, 19,[[14,180,-9],[  0,204,45],[-27,183,93],[-56,143,106],[-63,114,94],[-58,93,89]],19,-2);
    lock(16,5,-16,[[17,179,-6],[ 12,207,44],[ -1,185,94],[-24,148,120],[-42,125,113],[-46,100,102]],19);
    lock(17,6, 13,[[18,182,-5],[ 24,204,40],[ 17,187,93],[ -1,153,123],[-17,131,123],[-26,110,116]],19,2);
    lock(14,5,-16,[[21,181,-7],[ 34,202,40],[ 38,178,90],[ 31,144,117],[ 16,119,121],[ 1,98,116]],19);
    lock(18,6, 17,[[21,181,-5],[ 43,197,41],[ 57,169,85],[ 66,134,101],[ 60,110,98],[ 50,94,97]],18,-2);
    lock(15,5,-12,[[22,178,-9],[ 54,194,30],[ 74,164,66],[ 83,130,73],[ 84,92,64]],16);
    // Escaped fine ends share the same diagonal. Leave a gap between
    // the centre and temple sections to reveal a little forehead.
    lock(8,3, 15,[[-26,162,65],[-48,161,105],[-64,133,104],[-73,107,89]]);
    lock(6,3, 22,[[ -5,155,76],[-21,159,117],[-37,136,124],[-49,117,109]]);
    lock(5,2,-16,[[ 23,158,68],[ 24,158,118],[ 13,130,128],[  1,112,122]]);
    lock(8,3,-13,[[ 41,142,66],[ 62,146,103],[ 72,121,97],[ 70,87,78]]);
    lock(6,2, 18,[[ 42,156,54],[ 78,151,84],[ 90,128,74],[ 94,106,55]]);

    lock(19,6, 14,[[20,180,-8],[  0,192,-46],[-24,174,-88],[-36,135,-106],[-26,99,-115]],16,0);
    lock(21,6,-17,[[17,178,-9],[ 23,193,-57],[ 34,166,-96],[ 40,128,-109],[ 31,95,-111]],16);
    lock(16,5,-14,[[ 7,173,-17],[ 4,176,-79],[-6,146,-108],[8,107,-118],[23,68,-112]],15);
    sweep(19,6,-19,[[179,158,2],[191,129,20],[190,96,25],[178,68,26]]);
    sweep(17,6, 21,[[165,155,2],[174,122,19],[177,83,28],[168,43,32]]);
    lock(18,6, 18,[[-13,114,-76],[5,90,-108],[2,52,-109],[-21,4,-117]],14);
    lock(12,4,-23,[[18,102,-78],[-15,79,-115],[-24,48,-110],[-12,13,-124]]);
    return finish();
  }

  function slick() {
    const { lock, sweep, templeLocks, graduation, finish } = cut('slick',
      { front: 143, temple: 114, nape: 40, lift: 19, crown: 10, comb: 1.4 });
    graduation(0, 16);
    for (const s of sides) {
      templeLocks(s, 66, -2);
      // Low, shallow ribbons follow a swept-back diagonal. They are
      // deliberately broad so the sides read as one smooth graduation.
      sweep(12,4, 13*s,[[s*61,112,1],[s*80,113,7],[s*98,109,7],[s*120,92,6]],14);
      sweep(15,4,-10*s,[[s*53,130,2],[s*70,134,11],[s*105,125,12],[s*142,94,9]],16);
      sweep(17,5, 14*s,[[s*47,139,1],[s*75,153,15],[s*116,140,15],[s*154,104,13]],17);
      sweep(18,5,-12*s,[[s*54,155,1],[s*81,166,15],[s*128,149,15],[s*160,128,13]],17);
      sweep(17,5, s*15,[[s*109,141,2],[s*137,118,13],[s*157,90,13],[s*180,63,8]],15);
      sweep( 7,3, 18*s,[[s*56,115,0],[s*72,122,12],[s*97,118,15],[s*116,100,11]],14);
      sweep(10,4,-13*s,[[s*72,147,3],[s*103,140,18],[s*130,117,21],[s*146,92,15]],15);
      sweep(11,4, 19*s,[[s*116,117,1],[s*133,94,13],[s*139,67,15],[s*133,46,11]],13);
      sweep( 7,3,-16*s,[[s*48,136,0],[s*70,143,15],[s*99,139,18],[s*136,111,17]],16);
      sweep( 6,3, 12*s,[[s*66,114,0],[s*81,114,12],[s*102,104,15],[s*121,89,10]],14);
      lock(16,5, s*15,[[s*41,132,64],[s*67,152,69],[s*87,156,37],[s*98,141,-2],[s*91,116,-52]],17);
      lock(13,4,-s*11,[[s*52,125,53],[s*74,136,60],[s*92,138,35],[s*98,128,-3],[s*85,111,-48]],16,s);
      lock(11,4, s*12,[[s*56,111,45],[s*79,123,51],[s*90,121,29],[s*94,108,-6]],15);
      lock( 6,3, s*11,[[s*62,102,43],[s*80,109,39],[s*91,106,20],[s*90,97,-9]],13);
    }
    // Rising from a narrow side part, each section rolls back over the
    // crown in a long arc. The larger bank leans to the viewer's right.
    lock(20,7,-22,[[-51,119,53],[-71,158,61],[-76,179,19],[-69,173,-40],[-53,131,-85]],20);
    lock(19,7,-16,[[-42,138,68],[-55,180,86],[-49,201,31],[-42,191,-34],[-52,163,-76]],20);
    lock(23,8, 17,[[-35,143,71],[-13,188,106],[16,221,74],[29,219,8],[18,192,-58],[-6,158,-99]],24,2);
    lock(23,8, 22,[[ -9,144,78],[20,187,109],[53,207,65],[60,193,1],[49,170,-67],[20,128,-106]],24,-2);
    lock(20,7, 13,[[ 28,135,75],[59,169,91],[78,180,42],[87,159,-18],[72,127,-74]],20);
    lock(20,7,-12,[[-19,148,75],[-28,185,91],[-18,211,46],[-11,207,-27],[-29,177,-78]],20);
    lock(21,6, 19,[[4,177,-18],[1,186,-60],[-21,151,-99],[-9,106,-110],[21,73,-102]],17);
    lock(13,5,-26,[[-44,141,60],[-63,174,78],[-68,196,31],[-58,194,-15]],15);
    lock( 9,4, 17,[[-30,140,72],[-34,171,98],[-34,196,78],[-44,204,34]],15);
    lock(13,5,-17,[[-23,153,77],[3,193,107],[32,219,71],[49,209,22]],16,1);
    lock(13,5, 26,[[16,139,79],[43,178,102],[67,193,48],[73,192,-3]],16);
    lock(12,4,-14,[[31,173,-26],[41,166,-76],[32,137,-108],[7,101,-114]],15);
    lock(10,4, 12,[[-26,174,-37],[-44,153,-87],[-31,115,-107],[-16,87,-110]],14);
    lock(10,4, 19,[[-27,139,72],[-26,184,94],[-8,214,61],[5,216,-4],[-8,194,-53]],19,-1);
    lock( 7,3,-14,[[-51,131,57],[-67,164,74],[-73,187,45],[-73,186,3]],15);
    lock(11,4, 11,[[ 31,127,72],[ 62,158,93],[ 87,171,48],[ 95,151,-7]],16);
    lock( 8,3,-19,[[  8,143,79],[ 42,175,103],[ 62,196,65],[ 73,196,20]],16);
    lock( 6,3, 16,[[-12,144,78],[ -2,178,112],[ 19,198,104],[ 39,207,87]],15);
    // A loose comma curls over the eyebrow.
    lock(13,5, 36,[[-27,151,68],[-8,172,108],[26,165,122],[45,139,112],[36,119,114]],18);
    lock( 6,3, 24,[[ 17,152,84],[40,161,107],[54,141,98],[54,120,99]],13);
    lock( 6,3,-19,[[-31,146,71],[-43,158,95],[-53,143,96],[-59,125,89]]);
    return finish();
  }

  return { mid: mid(), wolf: wolf(), slick: slick() };
}
