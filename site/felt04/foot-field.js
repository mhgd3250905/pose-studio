// Millimetres in the foot frame. Origin on the floor below the ankle,
// +X towards the little toe. Negative distances are inside the felt.
function ease(t) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3-2*t);
}

function join(a,b,k) {
  const h = Math.max(k-Math.abs(a-b),0);
  return Math.min(a,b)-h*h/(4*k);
}

function ellipsoid(x,y,z,a,b,c) {
  x/=a; y/=b; z/=c;
  return (Math.sqrt(x*x+y*y+z*z)-1)*Math.min(a,b,c);
}

function ridge(x) {
  return Math.abs(x)<1 ? (1-x*x)*(1-x*x) : 0;
}

// The fleshy tip is almost as wide as the shaft. Give it a short rounded
// cap of its own instead of stretching one ellipsoid over the whole digit.
function toe(d,x,y,z,cx,tip,r,h,lean) {
  const u=z-tip;
  const end=u+r*.78;
  const root=ease((-u-10)/17);
  const w=r*(1+.13*root);
  const a=(x-cx-lean*Math.min(0,end))/w;
  const joint=ridge((u+16)/8);
  const b=(y-h+2-1.6*root-.8*joint)/(h+2*root+.35*joint);
  const c=Math.max(end/(r*.78),(-u-28)/17,0);
  const t=(Math.sqrt(.53*a*a+.47*a*a*a*a+b*b+.46*c*c+.54*c*c*c*c)-1)*r;
  return join(d,t,2.8+11*root);
}

export function footField(x,y,z) {
  // Gently flared ankle, rounded off above the calf transition.
  const r=26+3*ease((y-70)/22)+2*ease((y-92)/30);
  const a=y<49 ? (49-y)/29 : y>122 ? (y-122)/20 : 0;
  const ax=x/r, az=z/(36+3*ease((89-y)/25));
  let d=(Math.sqrt(ax*ax+az*az+a*a)-1)*r;
  // A single changing cross section from the heel cup to the ball.
  // The instep is highest medially. Only the inner sole lifts at midfoot.
  const mid=ease((z+16)/68)*(1-ease((z-51)/64));
  const w=32+17*ease((z-10)/110)-mid*1.6;
  const u=(x-6.2*mid)/w;
  const arch=mid*ease((.55-u)/1.39);
  const dorsal=ridge((z-115)/61) * (
    1.75*ridge((x+z*.19)/12)+1.2*ridge((x+4)/10)+ridge((x-z*.085)/9)
  );
  const top=71-36*ease((z+8)/146)+9*arch-3*u+dorsal;
  const bottom=-8+27*arch;
  const half=(top-bottom)*.5;
  const v=(y-bottom)/half-1;
  const end=z< -23 ? (z+23)/37 : Math.max(0,z-122+.24*x)/51;
  const hull=(Math.sqrt(.6*u*u+.4*u*u*u*u+v*v+end*end)-1)*Math.min(w,half);
  d=join(d,hull,27);
  // Metatarsal heads follow an oblique arc. Use a broad pad and bring the
  // sole up just behind the toe pads to separate the bearing surfaces.
  const archZ=141-.23*x-.003*x*x;
  const pu=x/47,pv=(y-12)/15.4,pz=(z-archZ)/28;
  const pad=Math.sqrt(pu*pu*pu*pu+pv*pv+pz*pz);
  d=join(d,16*(pad-1),6);

  // Malleoli sit at different heights and the outside one is further back.
  d=join(d,ellipsoid(x+24,y-76,z-5,10,13,14),9);
  d=join(d,ellipsoid(x-24,y-64,z+10,11,15,15),10);
  d=join(d,ellipsoid(x,y-62,z+32,15,31,13),9);
  d=toe(d,x,y,z,-32.3,198,13.4,12.3,.102);
  d=toe(d,x,y,z,-6.1,194,9.5,10.5,.018);
  d=toe(d,x,y,z,11.7,188,8.6,9.5,-.058);
  d=toe(d,x,y,z,27.7,179,8.1,8.7,-.097);
  d=toe(d,x,y,z,41.2,167,7.5,8.1,-.144);
  // Keep shallow interdigital valleys readable through the fibre layer,
  // fading out above the floor so the transverse pad still carries weight.
  if(z>130 && y>11){
    const gap=ridge((x+18)/4.5)*ridge((z-174)/21)
      +ridge((x-3)/4)*ridge((z-171)/20)
      +ridge((x-20)/4)*ridge((z-163)/19)
      +ridge((x-35)/4)*ridge((z-154)/18);
    d+=2.4*gap*ease((y-11)/7);
  }
  // Rounded contact, with flat patches under heel, ball and toe pads.
  return -join(-d,y,2.5);
}
