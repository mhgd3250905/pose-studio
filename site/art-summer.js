// Original painted summer backdrop for the empty stage. Render the panorama
// once at first use. Centre cropping preserves its horizon and brush shapes
// across portrait, landscape and the resizable editor.
export function summerField() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1024;
  const g = c.getContext('2d', { alpha: false });
  g.scale(1.024, 1.024);
  g.translate(1000,0);
  let seed = 73811;
  const rand = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  const pick = colors => colors[Math.floor(rand()*colors.length)];
  const range = (a,b) => a+(b-a)*rand();
  function wash(y0,y1,colors) {
    const grad = g.createLinearGradient(0,y0,0,y1);
    colors.forEach((color,i)=>grad.addColorStop(i/(colors.length-1),color));
    return grad;
  }
  function dab(x,y,w,h,color,angle=0) {
    g.fillStyle=color;
    g.beginPath();
    g.ellipse(x,y,w,h,angle,0,Math.PI*2);
    g.fill();
  }
  function shape(points,color) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(...points[0]);
    for (let i=1;i<points.length;i++) g.lineTo(...points[i]);
    g.closePath();
    g.fill();
  }
  g.fillStyle=wash(0,620,['#368dd1','#6dc4ed','#a7e1ee','#fff6d9']);
  g.fillRect(-1000,0,2000,1000);

  // Scattered high cirrus and banks of cumulus. Paint from blue-grey
  // shadow to warm sunlit edges, preserving breaks between the clouds.
  for(let i=0;i<80;i++) {
    const x=range(-1150,1000), y=range(34,500);
    const r=range(25,142);
    dab(x,y,r,range(.7,3.1),'#ffffff27',-.11);
  }
  function cloud(x,y,s) {
    g.save();
    g.translate(x,y);
    g.scale(s,s);
    const lobes = [[-156,-15,55,15],[-112,-30,58,32],[-62,-55,51,51],[-19,-79,52,64],
      [15,-114,55,78],[66,-85,49,72],[113,-50,51,50],[158,-24,60,23],[209,-14,52,10]];
    for(const [u,v,w,h] of lobes){
      const tint=wash(v-h,v+h,['#fffdee','#fffdf1','#e4eef1','#b2d5eb']);
      dab(u,v,w,h,tint);
      for(let j=0;j<34;j++){
        const a=rand()*Math.PI*2;
        const rad=range(3,16);
        dab(u+Math.cos(a)*(w-4),v+Math.sin(a)*(h-3),rad*1.32,rad,tint);
      }
    }
    for(let i=0;i<92;i++){
      const u=range(-190,222), top=Math.max(0,1-Math.abs(u-20)/230);
      const v=range(-72*top,-2);
      dab(u,v,range(7,46),range(1,7)+top*4,pick(['#accce861','#b9daeeaa','#dceefa9a','#fffff591']),-.07);
    }
    for(let i=0;i<24;i++) dab(range(-250,255),range(-5,22),range(12,96),range(.52,3.1),'#fffef1b0',-.045);
    g.restore();
  }
  for(let i=-990;i<1020;i+=183) cloud(i,range(513,566),range(.23,.53));
  cloud(-708,326,1.32);
  cloud(750,364,1.56);
  cloud(-261,370,1.06);
  cloud(298,416,1.36);
  cloud(-364,190,.38);
  cloud(136,329,.31);
  for(const [x,y,s] of [[-181,142,1],[-146,129,.71],[188,195,.78]]) {
    g.save();
    g.translate(x,y);
    g.scale(s,s);
    shape([[-12,-6],[-3,-3],[0,0],[6,-3],[12,-3],[4,0],[0,3],[-5,-2]],'#416989');
    g.restore();
  }

  // Aerial perspective. Broad strokes under smaller flecks of foliage.
  const hill = (height,color,rough) => {
    const ridge=[[-1004,1000]];
    let r=0;
    for(let x=-1004;x<=1004;x+=3) {
      r=r*.74+range(-rough,rough);
      ridge.push([x,height(x)+r]);
    }
    shape([...ridge,[1004,1000]],color);
  };
  hill(x=>539+35*Math.cos(x*.013)+15*Math.sin(x*.023)+9*Math.cos(x*.072),wash(498,640,['#7baec6','#b6d8da']),2);
  hill(x=>594+29*Math.cos(.012*x+.74)+12*Math.sin(.027*x),wash(551,656,['#51999f','#a0c5ad']),2.6);
  hill(x=>628+19*Math.sin(.011*x)+8*Math.cos(.024*x),wash(600,729,['#73ae82','#c0d884']),1.7);
  const bank = x => 666+21*Math.cos(x*.009-1.1)-12*Math.sin(x*.021);
  hill(bank,wash(645,976,['#a6c96c','#cee583','#9fc856','#68aa58']),1.6);
  function grove(x,y,r) {
    const span=r*.68;
    dab(x,y-r*.36,span,r*.64,'#397e65');
    for(let i=0;i<36;i++){
      const a=rand()*6.283, d=Math.sqrt(rand()), h=d*Math.sin(a);
      const v=y-r*(.48-h*.47), u=x+d*Math.cos(a)*span;
      const color=h>.2?pick(['#337965','#468561']):pick(['#629f5c','#83b952','#8dc55f','#59985e']);
      dab(u,v,r*range(.1,.28),r*range(.09,.19),color,-.31);
    }
  }
  for (let i=0;i<94;i++){
    const x=range(-1050,1030);
    grove(x,bank(x)+5,range(7,28));
  }
  for(const x of [-440,-373,-274,348,548,728]) grove(x,bank(x)+12,range(43,79));
  // Farmhouse, oxide-red roof and cypress trees.
  const home=232, base=bank(home)+5;
  for(const x of [home-47,home+36,home+44]) {
    const h=range(29,50);
    dab(x,base-h*.48,5,h*.52,'#366f58');
    dab(x-2,base-h*.56,2.6,h*.42,'#61934e');
  }
  g.fillStyle='#f7e6b4'; g.fillRect(home-27,base-14,53,14);
  g.fillStyle='#756e61'; g.fillRect(home+12,base-28,4,16);
  shape([[home-33,base-12],[home-19,base-25],[home+15,base-25],[home+31,base-12]],'#c76a42');
  shape([[home+2,base-12],[home+15,base-25],[home+30,base-12]],'#aa5439');
  g.fillStyle='#524f42';
  for(const x of [-21,-9,12]) g.fillRect(home+x,base-9,5,6);
  for(const x of [home-38,home+21,home+32]) grove(x,base+5,range(8,18));

  // Broken patches of sunlight and progressively larger foreground marks.
  for(let i=0;i<740;i++){
    const x=range(-1050,1050), y=range(bank(x)+8,1000);
    const col=pick(['#f5ed8f58','#e7f08d5d','#42896131','#78b75541']);
    dab(x,y,range(7,122),range(1,8),col,-.065);
  }
  for(let i=0;i<4300;i++){
    const x=range(-1000,1000), t=rand(), y=bank(x)+16+t*(1000-bank(x));
    const s=range(.4,1.12)*(.36+1.65*t*t);
    const color=pick(['#42885cb3','#e0ee7bbf','#abcf4d','#559e4d9d','#f6ee91ad']);
    dab(x,y,range(.65,1.6)*s,range(2,8)*s,color,range(-.34,1.3));
    if(i%6===0) {
      const r=range(1,2.1)*s;
      dab(x,y-r*2,r*1.18,r,pick(['#fffde6','#fffbcc','#ffdc38','#fffbd8','#e88148']));
      if(t>.56) dab(x-.3*r,y-r*1.7,r*.4,r*.38,'#eeb948');
    }
  }
  return c;
}
