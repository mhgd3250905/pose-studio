// Painted gym panorama. All dimensions use a height of 1000 with x=0
// at the centre, so the basket stays in the portrait crop of the stage.
export function drawCourt(ctx, w, h) {
  ctx.save();
  ctx.translate(w / 2, 0);
  ctx.scale(Math.max(w / 2000, h / 1000), h / 1000);
  ctx.lineCap = ctx.lineJoin = 'round';
  const edge = 1010, tau = 2 * Math.PI;
  let seed = 21570;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const between = (a, b) => a + (b - a) * rand();
  const pick = colors => colors[Math.floor(rand() * colors.length)];
  function path(points) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  }
  function fill(points, color) {
    path(points); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  }
  function ink(points, color, weight = 1) {
    path(points); ctx.strokeStyle = color; ctx.lineWidth = weight; ctx.stroke();
  }
  function mark(x, y, rx, ry, color, tilt = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, tilt, 0, tau);
    ctx.fillStyle = color; ctx.fill();
  }
  function brush(x, y, size, rise, breadth, color) {
    const end = x + size;
    fill([[x,y],[x + .15*size,y-breadth*.6],[end,y+rise-breadth*.3],
      [end-size*.12,y+rise],[end+size*.07,y+rise+breadth*.27],
      [x+size*.41,y+rise*.32+breadth*.52],[x-size*.13,y+breadth*.31]],color);
  }
  function wash(top, bottom, ...colors) {
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  }
  function glow(x, y, rx, ry, color) {
    ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color); g.addColorStop(1, color.slice(0, 7) + '00');
    ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  // Pin-hole projection of the court in metres. The origin is directly
  // underneath the rim. Both the seating and floor share the vanishing point.
  const focal = 1100, horizon = 501, yaw = .51;
  const sn = Math.sin(yaw), cs = Math.cos(yaw);
  function floor(x, z) {
    const d = 9.25 + z * cs - x * sn;
    return [focal * (1.8 + x * cs + z * sn) / d, horizon + 1240 / d];
  }
  const base = floor(-1.8 / cs - 2.9 * sn / cs, 2.9)[1];
  const wall = (x, y) => [x, horizon + (y - horizon) * (1 + x * sn / (cs * focal))];
  function panel(l, r, top, bottom, color) {
    fill([wall(l, top), wall(r, top), wall(r, bottom), wall(l, bottom)], color);
  }
  function rail(y, color, weight, l = -edge, r = edge) {
    ink([wall(l, y), wall(r, y)], color, weight);
  }

  // Faded plaster, a clerestory and the thin steel trusses in the rafters.
  ctx.fillStyle = wash(0, 540, '#bbb8ae', '#f7efd9', '#ece1c9', '#acada2');
  ctx.fillRect(-edge, 0, 2 * edge, 1000);
  panel(-edge, edge, -600, 25, '#9ea9a8');
  panel(-edge, edge, 25, 51, '#707e80');
  panel(-edge, edge, 51, 77, '#c5c0b0');
  panel(-edge, edge, 77, 263, wash(15, 270, '#a9c7d1', '#e8f2ec', '#fff9dd'));
  for (let i = 0; i < 880; i++) {
    const x = between(-edge, edge), y = between(80, 460);
    mark(...wall(x, y), between(4, 65), between(.6, 6), pick(['#ffffff21', '#a6a2a011', '#f8e0bb33']), -.08);
  }
  // Window bays get wider on the near side. Slight changes of value
  // between lights break up the repeated frame pattern.
  const post = i => 1920 * (Math.exp((i - .5) * .126) - 1);
  for (let i = -7; i <= 4; i++) {
    const l = post(i), r = post(i + 1), s = (r - l) / 240;
    panel(l, r, 78, 258, pick(['#fffbe948', '#fbfffc71', '#f7dca636', '#edfaff38']));
    for (let j = 1; j < 4; j++) {
      const a = l + (r - l) * j / 4;
      panel(a, a + 4 * s, 77, 261, '#72868880');
      ink([wall(a - s, 77), wall(a - s, 261)], '#fffcebaf', 2 * s);
    }
    for (const y of [130, 224]) {
      rail(y, '#80928f88', 4 * s, l, r);
      rail(y + 3, '#fffde1bc', 2 * s, l, r);
    }
    panel(l - 9 * s, l + 12 * s, -520, 397, '#939b95');
    panel(l - 9 * s, l + 4 * s, 52, 397, '#e4dac2');
    panel(l + 3 * s, l + 8 * s, 54, 396, '#ffffe58c');
    fill([wall(l, 26), wall(r, -109), wall(r, -87), wall(l, 40)], '#657677');
    fill([wall(l, -110), wall(r, 22), wall(r, 38), wall(l, -91)], '#7c8986');
    rail(-109, '#596969', 9 * s, l, r);
    rail(35, '#dcdac7', 3 * s, l, r);
    const mid = (l + r) / 2;
    ink([wall(mid, -40), wall(mid, 33)], '#7e827b', 2 * s);
    mark(...wall(mid, 41), 14 * s, 4 * s, '#ffffde', -.17);
    glow(...wall(mid, 42), 30 * s, 22 * s, '#fffacf99');
    if (Math.abs(mid) > 345) {
      panel(mid - 41 * s, mid + 41 * s, 299, 332, '#929992a8');
      for (let j = 0; j < 7; j++) rail(302 + j * 4.5, '#e1d8c6', 2 * s, mid - 39 * s, mid + 39 * s);
    }
  }
  panel(-edge, edge, 259, 275, '#999c8f');
  rail(259, '#faf1d5', 4);
  rail(275, '#746c60a1', 3);
  for (let i = 0; i < 380; i++) {
    const x = between(-edge, edge);
    ink([wall(x, 276), wall(x + between(1, 4), between(278, 352))], '#70533810', between(.5, 4));
  }
  // Fabric standards at the very ends of the hall.
  for (const a of [-875, 686]) {
    const scale = 1 + a / 1970;
    for (const [j, color] of ['#647e84','#b38965','#8e6057'].entries()) {
      const l = a + j*53*scale, r = l + 41*scale;
      fill([wall(l,243),wall(r,243),wall(r,328),wall((l+r)/2,337),wall(l,328)],color);
      panel(l+5*scale,l+12*scale,244,329,'#50444424');
      panel(r-14*scale,r-7*scale,244,329,'#eadfc548');
      rail(243, '#667074', 4*scale, l-4*scale, r+4*scale);
      rail(318, '#f4dfbcb0', 1.5*scale, l, r);
    }
  }
  // The audience is painted in small broken patches of colour. Rear
  // rows are cooler and hazier, with the stairs showing through between bays.
  panel(-edge, edge, 365, base, '#64797b');
  panel(-edge, edge, 347, 371, '#c1bbab');
  rail(349, '#8e968d', 3);
  const seats = ['#4d626b','#496367','#607984','#517173','#6b7e82','#738c8c'];
  const shirts = ['#626679','#e4d3ad','#bac9cc','#6d8795','#476170','#f2ecdd','#c68368','#d9b75d','#819885','#a19ba5'];
  for (let row = 0; row < 7; row++) {
    const y = 378 + 17 * row + .83 * row * row;
    panel(-edge, edge, y - 10, y + 17, pick(seats));
    rail(y + 10, '#334f5899', 5);
    for (let x = -edge; x < edge;) {
      const s = (1 + x / 1970) * (.7 + row * .06), d = between(14, 20) * s;
      const u = x + d * .5, v = wall(u, y)[1] + between(-2, 2);
      x += d;
      const aisle = Math.abs((Math.log(1 + u / 1920) / .23 + .48) % 1);
      if (aisle < .046 || aisle > .954) {
        fill([[u-d,v-7*s],[u+d,v-7*s],[u+d,v+13*s],[u-d,v+13*s]], '#a5a99c');
        ink([[u-d,v+4*s],[u+d,v+4*s]], '#d9d6c8', 2);
        continue;
      }
      mark(u,v,8*s,10*s,pick(seats));
      if (rand() < .15) continue;
      const head = v - between(7, 14) * s, hair = pick(['#394657','#615854','#545360','#3f5059']);
      const shirt = pick(shirts);
      const dx = between(-3.5, 3.5)*s, sh = head+5*s;
      fill([[u-8*s,v+11*s],[u-7*s,sh+4*s],[u+dx,sh-2*s],[u+7*s,sh+2*s],
        [u+9*s,v+9*s],[u,v+13*s]], shirt);
      brush(u-8*s,sh+6*s,9*s,4*s,8*s,'#29364842');
      brush(u+dx-6*s,sh,10*s,-2*s,4*s,'#edf7ef50');
      mark(u+dx,head,between(4,6)*s,between(5,7)*s,hair,dx*.1);
      brush(u+dx-3*s,head+s,6*s,2*s,7*s,pick(['#e1b89e','#c29c84','#d3bca5','#edcdbe']));
      if (rand() < .23) ink([[u-5*s,v],[u-9*s,head],[u-7*s,head-6*s]], shirt, 3*s);
    }
  }
  for (let i=0; i<940; i++) {
    const x = between(-edge,edge), y = wall(x,between(365,520))[1];
    brush(x,y,between(5,38),between(-5,5),between(2,10),pick(['#fff4dd30','#9ba5b224','#54626828']));
  }
  panel(-edge, edge, 346, 543, wash(340, 540, '#efe1ca95', '#cbd0c450', '#5665732b'));
  panel(-edge, edge, 520, base, wash(520, 616, '#51736f', '#648781', '#3b6461'));
  for (let x = -edge; x < edge; x += 77) {
    panel(x, x + 3, 520, base, '#365b5e80');
    panel(x+3, x+5, 520, base, '#a6b8a566');
    ink([wall(x, 521), wall(x, 490)], '#c7c6b9', 3);
  }
  for (let i=0; i<340; i++) {
    const x = between(-edge,edge);
    brush(x,wall(x,between(529,base-8))[1],between(8,64),between(-2,3),between(1,6),
      pick(['#222e3818','#c4c9ac17','#dfe8e610']));
  }
  rail(491, '#55666c', 5);
  rail(489, '#e7e4d0', 3);
  rail(519, '#374f55', 6);
  rail(521, '#adafa2', 2);
  rail(base-4, '#32494b', 8);

  // Staggered maple boards, cut off just beyond the near edge.
  const back = [wall(-edge, base), wall(edge, base)];
  ctx.save();
  path([...back, [edge,1001], [-edge,1001]]); ctx.clip();
  ctx.fillStyle = wash(540, 1020, '#ab8361', '#e5bb85', '#dca876', '#c99061');
  ctx.fillRect(-edge, 415, edge * 2, 600);
  const maple = ['#ffe7ac50','#f1c58f75','#f2d19965','#b06e451f','#a2704922','#ffe8b43d'];
  for (let i = -190; i < 105; i++) {
    const x = i * .1, near = (2.24 - 9.25 + x * sn) / cs;
    let z = 2.9, end = z - between(.1, 1.8);
    while (z > near) {
      const next = Math.max(near, end), a = floor(x,z), b = floor(x,next);
      if (Math.min(a[0], b[0]) < edge && Math.max(a[0], b[0]) > -edge - 100) {
        const c = floor(x+.1,next), d = floor(x+.1,z);
        fill([a,b,c,d], pick(maple));
        ink([a,b,c], '#79482538', .9);
        ink([d,c], '#ffe7b85a', .8);
        for (let j = 0; j < 4; j++) {
          const dx = between(.008,.092), u = between(next,z);
          ink([floor(x+dx,u),floor(x+dx+between(-.006,.006),between(next,u))],
            pick(['#97533326','#fff8c834','#78452414']), between(.4,1.4));
        }
      }
      z = next; end = z - between(.85, 2.35);
    }
  }
  const band = (a,b,c,d,color) => fill([floor(a,c),floor(b,c),floor(b,d),floor(a,d)],color);
  band(-8,8,1.575,2.9,'#34595766');
  band(-2.45,2.45,1.575,-4.225,'#cf804227');
  const paint = '#fff2dccc';
  band(-8,8,1.54,1.61,paint);
  for (const side of [-1,1]) {
    band(side*2.45-.032,side*2.45+.032,1.575,-4.25,paint);
    for (const z of [-.2,-1.1,-2,-2.9]) band(side*2.45,side*2.65,z-.025,z+.025,paint);
  }
  band(-2.45,2.45,-4.27,-4.18,paint);
  function arc(z, radius, start, end, width, color) {
    const points = [], n = Math.ceil((end - start) * 32);
    for (const side of [-1,1]) for (let j = 0; j <= n; j++) {
      const a = start + (end - start) * (side > 0 ? j : n - j) / n;
      const r = radius + width * side / 2, x = r * Math.cos(a);
      points.push(floor(x, Math.max(z - r * Math.sin(a), (2 - 9.25 + x * sn) / cs)));
    }
    fill(points, color);
  }
  arc(0,1.25,0,Math.PI,.07,paint);
  arc(-4.225,1.8,0,Math.PI,.065,paint);
  for (let i=0; i<12; i++) arc(-4.225,1.8,Math.PI+i*tau/24,Math.PI+(i+.54)*tau/24,.06,paint);
  arc(0,6.75,0,Math.PI,.055,'#fff5e6dd');
  ink(back, '#59463c91', 6);

  // A diagonal path of afternoon light and the reflections of the high lights.
  for (let j = 0; j < 9; j++) {
    const x = -1000 + j * 200 + between(-15,15);
    const y = wall(x,base)[1] + between(27,52);
    const span = between(110,177);
    fill([[x,y],[x+span,y+6],[x+span+380,1100],[x+259,1100]],wash(y,1100,'#ffead511','#ffedb866','#ffedd826'));
    for (let i=0; i<46; i++) {
      const d = between(0,285), u = x + d*.68 + between(-10,span+30);
      brush(u,y+d,between(12,75),between(0,5),between(1,9),pick(['#fffce023','#f6f3da20','#e4a56f14']));
    }
  }
  for (let i = 0; i < 1150; i++) {
    const x = between(-edge, edge), y = between(570,1002);
    brush(x, y, between(6,105), between(-1,5), between(.5,4), pick(['#fff9d334','#9f633714','#fffbd535','#e5be871a']));
  }
  glow(-132, 731, 570, 260, '#fff8d584');
  ctx.restore();

  // Air between the bleachers and the player. Keep the centre quieter
  // than the outer sections of the stand, especially at head height.
  for (const x of [-725,-498,-268,-81]) {
    const top = wall(x,107)[1];
    for (let i=0; i<6; i++) {
      fill([[x+i*5,top],[x+119+i*7,top-16],[x+489-i*9,710],[x+196+i*12,696]],
        wash(top,715,'#fffede03','#fffadf0b','#fffef200'));
    }
  }
  glow(-220, 214, 620, 460, '#fffcebcb');
  glow(-9, 420, 370, 315, '#fff7e5b9');

  // Suspended folding goal, viewed from below.
  function steel(a,b,width) {
    ink([a,b], '#48535a', width + 2);
    ink([a,b], '#78858a', width);
    ink([[a[0]-2,a[1]-2],[b[0]-2,b[1]-2]], '#c2cace', width * .24);
  }
  steel([245,240],[447,-38],11);
  steel([245,240],[318,-35],8);
  steel([324,196],[447,-38],8);
  steel([244,205],[324,196],6);
  for (const [x,y] of [[245,240],[324,196],[244,205]]) {
    fill([[x-7,y-6],[x+7,y-8],[x+7,y+5],[x-7,y+6]], '#535e64');
    mark(x,y,2,2,'#cfd2c9');
  }
  steel([271,151],[339,130],6);
  steel([290,86],[382,62],6);
  ink([[236,179],[207,-26]],'#526062',1.6);
  for (const [x,y] of [[271,151],[339,130],[290,86],[382,62]]) {
    mark(x,y,5,5,'#526269'); mark(x,y,2,2,'#cfd2c9');
  }
  // Projected glass and target square. Highlights catch only the edges.
  const glass = (x,y) => [158 + x * 181, 160 - x * 24 + y * (117 + x * 9)];
  const rect = (l,t,r,b) => [glass(l,t),glass(r,t),glass(r,b),glass(l,b),glass(l,t)];
  fill([glass(1,0),[347,138],[347,267],glass(1,1)],'#58666e');
  fill([glass(0,1),glass(1,1),[347,267],[164,283]],'#41505b');
  fill(rect(0,0,1,1), wash(140,285,'#cfdfdfa6','#8da8afac','#869ea7b5'));
  fill([glass(.15,0),glass(.48,0),glass(.15,1),glass(0,1),glass(0,.53)],'#fffcdf46');
  fill([glass(.53,0),glass(.57,0),glass(.23,1),glass(.19,1)],'#fffde45e');
  ink(rect(0,0,1,1),'#43515b',5);
  ink(rect(.03,.045,.97,.955),'#fffceb',4);
  ink(rect(.34,.55,.66,.914),'#505c645f',7);
  ink(rect(.34,.55,.66,.914),'#fffdf0',5);
  ink([glass(0,1),glass(1,1)],'#314e58',9);
  ink([glass(0,.98),glass(1,.98)],'#608989',3);
  for (const x of [.06,.94]) for (const y of [.09,.91]) mark(...glass(x,y),1.7,1.7,'#56666e');
  fill([[243,250],[258,249],[258,265],[238,269],[217,266],[219,259]],'#a14630');
  ink([[244,255],[254,255],[233,263]],'#e56a37',5);

  // Rim and knotted net. Alternate half a mesh at each step down the net.
  const rimX = 216, rimY = 264;
  function ring(y, color, weight) {
    ctx.beginPath(); ctx.ellipse(rimX, y, 28, 6.8, 0, 0, tau);
    ctx.strokeStyle = color; ctx.lineWidth = weight; ctx.stroke();
  }
  ring(rimY+2,'#783d2c',5);
  ring(rimY,'#ec632d',4.5);
  for (const side of [-1,1]) for (let j = 0; j < 12; j++) {
    const knots = [];
    for (let k=0; k<7; k++) {
      const a = (j + side * .5 * k) * tau / 12;
      const r = [27,24,20,17,15,14,15][k];
      knots.push([rimX + r*Math.cos(a),rimY + 1 + k*8 + .22*r*Math.sin(a)]);
    }
    ink(knots,'#42596658',2.6);
    ink(knots, j > 5 ? '#e9ebe1cb' : '#fffbed',1.35);
  }
  ring(rimY,'#eb632a',3.8);
  ink([[190,262],[202,259],[218,258],[231,259]],'#ffbd78',1.3);
  glow(-355, 146, 590, 305, '#ffffec75');
  for (let i=0; i<280; i++) {
    const x = between(-edge,edge), y = between(10,900);
    mark(x,y,between(.4,1.4),between(.5,2), '#ffffe6a3',-.45);
  }
  ctx.restore();
}
