import { headSlice } from './head-field.js';

// Rest pivots from articulation.js in world mm. Each neighbour encloses the
// shared pivot, so rotating either part preserves overlap in all directions.
const base = 1480, atlas = 1569;
// The head's lower hemisphere is tucked 0.8 mm inside the neck's 48 mm
// dome; equal radii would give coincident surfaces during a deep bend.
const tuck = 47.2;
function smooth(t) {
  t = Math.min(1, Math.max(0, t));
  return t*t*(3-2*t);
}

function neck(y) {
  const t = smooth((y-base)/(atlas-base));
  const z0 = -8 + 11*t*t;
  const width = 49.4 + 16.6*(1-t)**2.6 - 1.4*smooth((y-1546)/23);
  const depth = 47 + 5*(1-smooth((y-base)/66)) + smooth((y-1546)/23);
  const cap = Math.min(0,y-base)/52 + Math.max(0,y-atlas)/48;
  // Continue the paired, shallow relief of the throat, fading at the skull.
  const tendon = 3.4*Math.exp(-(((y-1500)/55)**2))*(1-smooth((y-1530)/39));
  const offset = 18 + .19*(y-1450);
  return (x,z) => {
    const u = x/width, dz = z-z0;
    const lift = dz>0 ? tendon*Math.exp(-(((Math.abs(x)-offset)/10)**2))*smooth(dz/(.75*depth)) : 0;
    const v = dz/(depth+lift);
    return depth*(Math.sqrt(u*u+v*v+cap*cap)-1);
  };
}

function head(y) {
  // Keep the proportions and origins of the existing one-piece mannequin.
  const skull = headSlice(y+23);
  if (y>1650) return (x,z) => skull(x/1.055,z-5);
  const t = smooth((y-atlas)/33);
  const width = tuck + (53-tuck)*t, depth = tuck + (49-tuck)*t, z0 = 3 - 2*t;
  const cap = Math.min(0,y-atlas)/tuck + Math.max(0,y-1602)/38;
  return (x,z) => {
    const ball = depth*(Math.sqrt((x/width)**2 + ((z-z0)/depth)**2 + cap*cap)-1);
    const face = skull(x/1.055,z-5);
    const overlap = Math.max(0,20-Math.abs(ball-face));
    return Math.min(ball,face)-overlap*overlap/80;
  };
}

export function neckPart(part) {
  if (part==='neck') return neck;
  if (part==='head') return head;
  throw new RangeError('Unknown neck part: '+part);
}
