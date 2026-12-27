// Adult display mannequin, millimetres. Rows give height, half breadth,
// depth at greatest breadth, anterior and posterior radii. Interpolating
// squared breadth lets both poles close roundly without a separate cap.
const sections = [
  [1565,  0,  70,  0,   0],
  [1568, 17,  65, 15,  22],
  [1575, 30,  55, 31,  35],
  [1585, 42,  40, 49,  48],
  [1598, 54,  22, 69,  51],
  [1610, 60,  12, 80,  60],
  [1624, 64,   8, 84,  82],
  [1642, 68,   6, 84,  98],
  [1661, 72,   4, 84, 105],
  [1684, 73,   0, 87, 104],
  [1702, 75,  -4, 94, 100],
  [1720, 77,  -8, 96,  95],
  [1738, 76.5,-10,94,  91],
  [1755, 72, -12, 89,  83],
  [1772, 62, -14, 77,  70],
  [1786, 47, -15, 58,  52],
  [1796, 27, -16, 33,  30],
  [1800,  0, -16,  0,   0]
].map(([y,w,c,f,b]) => [y,w*w,c,w ? f/w : 1.1,w ? b/w : 1.17,c+f]);
const last=sections.length-1;
const chinY=sections[0][0];
const bell = t => Math.exp(-t*t);
const smoothMin = (a,b,r) => {
  const h=Math.max(r-Math.abs(a-b),0);
  return Math.min(a,b)-h*h/(4*r);
};

export function headSlice(y) {
  if (y<1535 || y>1830) return () => Math.max(chinY-y,y-1800);
  let j=0;
  while(j<last-1 && sections[j+1][0]<y)j++;
  const a=sections[Math.max(0,j-1)], b=sections[j];
  const c=sections[j+1], d=sections[Math.min(last,j+2)];
  const h=c[0]-b[0], t=Math.max(0,Math.min(1,(y-b[0])/h));
  const interpolate=k=>{
    const s=(c[k]-a[k])/(c[0]-a[0]), e=(d[k]-b[k])/(d[0]-b[0]);
    return b[k]+(c[k]-b[k])*t*t*(3-2*t)+h*t*(1-t)*((1-t)*s-t*e);
  };
  const r2=interpolate(1), centre=interpolate(2);
  // Interpolate the actual facial profile over the jaw. The centre of the
  // section moves quickly here, otherwise leaving a shelf under the chin.
  const blend=Math.max(0, Math.min(1,(y-sections[1][0])/10,(1797-y)/16));
  const ratio=interpolate(3), absolute=(interpolate(5)-centre)/Math.max(1,Math.sqrt(r2));
  const front=ratio+(absolute-ratio)*blend*blend*(3-2*blend), back=interpolate(4);
  const outside=Math.max(0,chinY-y,y-1800);
  const capSlope=92*bell((y-1800)/31)+48*bell((y-chinY)/22);
  const plane=bell((y-1669)/71);
  const cheek=2.8*bell((y-1660)/20), temple=1.2*bell((y-1687)/15);
  // Round the cheek beside the mouth without pushing the centre line forward.
  // Normalise by the width of each slice so the effect tapers into the chin.
  const fullness=.105*bell((y-1626)/34);
  const bridge=8.4*bell((y-1665)/25);
  const tip=6.2*bell((y-1649)/11.5);
  const wing=2.2*bell((y-1645)/9.5);
  const earY=(y-1667)/30, earZ=4-(y-1667)*.22;
  return (x,z) => {
    x=Math.abs(x);
    let u=z-centre;
    if(u>0) {
      // Only planes of the cheek, brow and nose. The featureless face
      // has no eye holes, lip grooves or seams.
      const planes=plane*4.8*bell((x*x-1444)/1840)+cheek*bell((x*x-1764)/1490)-temple*bell((x*x-1156)/1340);
      const nose=bridge*bell(x/12)+tip*bell(x/11)+wing*bell((x*x-120)/155);
      const side=Math.min(1,x*x/Math.max(1,r2));
      u*=1-fullness*side;
      const t=Math.min(u/85,1);
      u-=(planes+nose)*t*t*(3-2*t);
    }
    const v=u/(u>=0?front:back);
    const rho=x*x+v*v;
    let field=(rho-r2)/(Math.sqrt(rho+capSlope*capSlope)+Math.sqrt(r2+capSlope*capSlope))+outside;
    if(x>47 && x<116 && Math.abs(earY)<2.1 && Math.abs(z-earZ)<44) {
      // Slightly broader at the top; a soft outer lip rolls into a shallow
      // bowl. The lower ear and its attachment blend into the jaw.
      const dz=(z-earZ)/(15.5+2.3*earY);
      const dx=(x-73.7+dz*3.5-2.4*earY)/10.5;
      const ear=10.5*(Math.sqrt(dx*dx+dz*dz+earY*earY)-1)
        +12*Math.max(0,Math.abs(earY)-.86)**2;
      const hollow=5.5*bell((dz-.04)/.54)*bell((earY-.08)/.62);
      field=smoothMin(field,ear+hollow,5.8);
    }
    return field;
  };
}

let previousY, previous;
export function headField(x,y,z) {
  if(y!==previousY) {
    previous=headSlice(y);
    previousY=y;
  }
  return previous(x,z);
}
