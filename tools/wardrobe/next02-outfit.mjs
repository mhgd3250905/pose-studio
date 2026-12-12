// node tools/wardrobe/next02-outfit.mjs
// Independent Next 02 patterns in the shared T-pose frame, lengths in mm.
import { mkdirSync } from 'node:fs';
import { Vector3 } from '../../site/vendor/three.module.min.js';
import { tailor, ramp, band, bell } from './next-outfit.mjs';

const root = new URL('../../site/model/wardrobe/', import.meta.url);
const next = new URL('next/', root), dest = new URL('next2/', root);
mkdirSync(dest, { recursive:true });

function pattern(id, x, y, z) {
  const side = Math.sign(x), ax = Math.abs(x);
  if (id === 'low-sneakers') {
    // Lift the toe, lower the tongue, and taper the heel rim.
    const toe = ramp(z, 154, 216);
    const ankle = ramp(y, 53, 94) * (1 - ramp(z, -4, 36));
    const tongue = ramp(y, 86, 116) * ramp(z, -3, 25);
    const medial = 83 - 11 * ramp(z, 78, 174);
    const dx = -(ax - medial) * (.053 * ramp(z, 65, 155) + .094 * ankle);
    const dy = 7 * toe - 6 * tongue + 4 * ankle - 2 * bell(z, 141, 38) * ramp(y, 25, 62);
    const dz = -5 * toe - 4 * tongue + 4 * ankle;
    return new Vector3(x + side * dx, y + dy, z + dz);
  }
  if (id === 'shorts' || id === 'barrel-pants') {
    const offset = ax - 83;
    const outside = ramp(offset, -16, 45), sideSeam = ramp(ax, 0, 39);
    const rise = bell(y, 955, 74);
    let dx = -2 * rise * Math.tanh(ax / 80), dy = 0;
    let dz = -2 * rise * Math.tanh(z / 67);
    if (id === 'shorts') {
      // Angled athletic hem, lifting the outside seam clear of a bent thigh.
      const cuff = 1 - ramp(y, 622, 789);
      dy = (16 + 8 * outside - 8 * ramp(z, 22, 72)) * cuff;
      dx -= offset * (.027 + .024 * outside) * cuff * sideSeam;
      // A raised hem passes over a thicker cross-section of the thigh.
      // Retain front ease as the leg flexes under the rolled binding.
      dz += 11 * ramp(z, 16, 85) * cuff;
    } else {
      // Extra ease over the kneecap, less excess width around the shin.
      const knee = bell(y, 489, 127), taper = band(y, 182, 310, 515, 771);
      const ankle = 1 - ramp(y, 200, 360), fold = bell(y, 218, 23) - .6 * bell(y, 240, 15);
      dx += sideSeam * (5 * ankle - offset * (
        .04 * ankle + taper * (.067 + .074 * outside) + .037 * knee - .042 * fold));
      dz -= (z + 14 - 25 * ramp(y, 353, 680)) * (.055 * taper + .028 * ankle - .036 * fold);
      dz += 4 * knee * ramp(z, 38, 87);
      dy -= 23 * (1 - ramp(y, 189, 366));
    }
    return new Vector3(x + side * dx, y + dy, z + dz);
  }
  const tank = id === 'tank';
  const front = ramp(z, 25, 86), back = 1 - ramp(z, -84, -17);
  const collar = (1 - ramp(ax, 38, 111)) * band(y, 1300, 1370, 1410, 1475) * front;
  const hem = 1 - ramp(y, 1008, 1114);
  const waist = band(y, 1005, 1090, 1150, 1250);
  // Relax the hem over the waistband. Shape a shallow round crew neck.
  let dx = -(3.5 * waist + 1.8 * hem) * Math.tanh(ax / 92);
  let dy = collar * (tank ? 10 : 15) * bell(ax, 0, 49);
  let dz = -4 * waist * Math.tanh((z - 18) / 71) - 3 * collar;
  dy -= (tank ? 5 : 12) * hem * (1 + .26 * back - .32 * ramp(ax, 70, 152));
  dz -= (tank ? 2 : 7) * back * hem * (1 - ramp(ax, 72, 150));
  if (tank) {
    const strap = ramp(ax, 91, 159) * band(y, 1280, 1367, 1440, 1484);
    dx -= 5.5 * strap;
    dy -= 4 * strap * ramp(y, 1374, 1456);
    dz += (back - front) * 5.2 * strap;
  } else {
    const cuff = ramp(ax, 319, 394), shoulder = bell(ax, 211, 50) * ramp(y, 1342, 1434);
    // Taper the last third of each sleeve, rolling out over the folded band.
    const taper = .065 * ramp(ax, 286, 367) - .037 * ramp(ax, 379, 395);
    dx -= 10 * cuff + 3.3 * collar * Math.tanh(ax / 39);
    dy -= 2.7 * shoulder + taper * (y - 1351);
    dz -= taper * (z + 12);
  }
  return new Vector3(x + side * dx, y + dy, z + dz);
}

for (const id of ['tank', 'box-tee', 'shorts', 'barrel-pants', 'low-sneakers']) {
  tailor(id, {
    source:id === 'low-sneakers' ? root : next, dest, pattern, fit:'next2',
    legY:({ shorts:.64, 'barrel-pants':.195 })[id],
    // Existing double-needle shader uses 18 / 30 mm thresholds.
    binding:[18 / 16, 30 / 22],
  });
}
