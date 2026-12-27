// Bind-pose drawing for the local 06 athlete. See docs/ONE-DRAWING.md.
import * as T from 'three';
export function muscleSheet(back, scale){
  // Coordinates in millimetres on the original, unposed 06 body. Red is
  // tapered ink, green is shadow. Both maps deform with the skinned mesh.
  const canvas=document.createElement('canvas'),s=scale;
  canvas.width=s*1024;canvas.height=s*1536;
  const c=canvas.getContext('2d');
  c.fillStyle='#000';c.fillRect(0,0,canvas.width,canvas.height);
  c.setTransform(s,0,0,-s,512*s,1630*s);
  const mask=['#f00','#0f0','#00f'];
  c.globalCompositeOperation='lighter';
  let side=1;
  function poly(points,channel,alpha){
    c.globalAlpha=alpha;c.fillStyle=mask[channel];
    c.beginPath();for(const [x,y] of points)c.lineTo(x*side,y);
    c.closePath();c.fill();
  }
  function bez([x0,y0,x1,y1,x2,y2,x3,y3],t){
    const u=1-t,w=u*u*u,j=3*t*u*u,k=3*t*t*u,l=t*t*t;
    return [w*x0+j*x1+k*x2+l*x3,w*y0+j*y1+k*y2+l*y3];
  }
  // Two cubic boundaries allow a triangular shadow, thin hook or
  // angular break without modelling an indentation in the character.
  function plane(alpha,P,channel=1){
    const points=[];
    for(let i=0;i<36;i++)points.push(bez(P,i/36));
    const q=[...P.slice(6,12),...P.slice(0,2)];
    for(let i=0;i<36;i++)points.push(bez(q,i/36));
    poly(points,channel,alpha);
  }
  function pen(w,a,p,bias=0,ch=0,power=.74){
    const l=[],r=[];
    for(let i=0;i<=42;i++){
      const t=i/42,x=bez(p,t),u=bez(p,t-.001),v=bez(p,t+.001);
      const dx=v[0]-u[0],dy=v[1]-u[1];
      const width=.5*w*Math.pow(Math.sin(Math.PI*t),power)*(1+bias*(2*t-1));
      const d=width/Math.max(.0001,Math.hypot(dx,dy));
      l.push([x[0]-d*dy,x[1]+d*dx]);r.push([x[0]+d*dy,x[1]-d*dx]);
    }
    poly(l.concat(r.reverse()),ch,a);
  }
  // A corner can turn into a curve partway along a shadow. Open edges are
  // deliberate. Do not retrace the shaded boundaries in the ink channel.
  function shade(a,...path){
    c.globalAlpha=a;c.fillStyle=mask[1];c.beginPath();
    for(const args of path){
      const xy=args.map((v,i)=>i%2?v:v*side);
      if(xy.length===2)c.lineTo(...xy);
      if(xy.length===4)c.quadraticCurveTo(...xy);
      if(xy.length===6)c.bezierCurveTo(...xy);
    }
    c.closePath();c.fill();
  }
  if(!back){
    // Leave the upper sternum and the belly's centre mostly in the light.
    pen(2.4,.60,[-1,1514,-3,1508,-2,1501,-1,1498],-.44);
    shade(.81,[2,1431],[-1,1413,-2,1402],[-7,1381],[0,1388],[10,1376],[3,1399]);
    pen(3.22,.81,[-1,1437,-2,1415,1,1395,-4,1383],.22);
    pen(2.16,.65,[0,1346,1,1339,1,1330,-1,1321],-.32);
    pen(2.33,.68,[.3,1297,-2,1280,-.8,1263,.4,1254],.15);
    pen(2.32,.68,[.2,1236,1.9,1221,.6,1194,-.8,1185],-.29);
    shade(.83,[-2,1349],[5,1352],[2,1334],[1,1305]);
    plane(.84,[-4,1138,-4,1146,2,1143,6,1140,3,1138,1,1134]);
    pen(3.4,.88,[-1.6,1132,-5,1137,-4,1144,4,1141],.03);
    for(side of [1,-1]){
      const light=side<0;
      // Neck and collarbone.
      shade(.84,[51,1580],[45,1551,20,1532],[33,1552]);
      pen(2.65,.72,[44,1558,37,1547,29,1541,23,1534],-.1);
      shade(.86,[8,1517],[31,1523],[light?108:94,1529],[67,1520],[39,1521]);
      pen(2.8,.80,[8,1516,14,1521,22,1522,40,1521],-.34);
      if(light)pen(2.35,.64,[99,1528,113,1532,127,1531,133,1525]);
      // Pectoral. The only interior line is the medial end of the fold.
      pen(3.3,.82,[1,1392,5,1378,16,1373,light?42:31,1371],-.32);
      shade(.96,[light?38:46,1369],[73,1370,103,1372,132,1402],
        [160,1426],[144,1381],[112,1357],[light?78:70,1344],[light?88:77,1358],[64,1362]);
      if(light){
        pen(2.8,.79,[115,1380,139,1394,142,1416,158,1423],-.14);
        shade(.84,[111,1522],[138,1512],[163,1480],[125,1502],[131,1507]);
      }else{
        shade(.88,[110,1522],[139,1514,146,1508],[171,1480],[128,1502],[134,1507]);
        pen(2.9,.78,[141,1404,147,1418,156,1425,173,1435],-.45);
      }
      // Short costal angle. Alternate a brush stroke with a small shadow,
      // never a dark closed outline around each abdominal segment.
      if(light){
        pen(2.85,.78,[9,1358,25,1350,40,1351,57,1333],-.38);
        pen(2.7,.67,[65,1324,71,1317,65,1304,67,1290],-.15);
        shade(.68,[10,1307],[21,1315,36,1311],[21,1310],[13,1306]);
        pen(2.6,.67,[5,1248,12,1252,20,1253,29,1251],-.39);
        shade(.74,[67,1278],[64,1240],[66,1211],[56,1239],[62,1264]);
        pen(2.75,.71,[63,1206,60,1183,68,1176,68,1157],-.26);
        pen(2.22,.58,[6,1174,10,1175,14,1175,21,1174],-.42);
      }else{
        pen(2.85,.78,[13,1356,22,1351,36,1351,47,1342],-.26);
        shade(.94,[50,1339],[74,1323,68,1302],[70,1296],[57,1286],[63,1299],[64,1321]);
        pen(2.6,.72,[4,1310,14,1316,24,1316,35,1313],-.4);
        pen(2.6,.59,[64,1289,55,1304,50,1306,42,1308],.44);
        pen(2.55,.72,[5,1244,14,1249,31,1248,42,1244],-.38);
        shade(.89,[76,1268],[67,1252],[61,1225],[56,1239],[32,1247],[51,1244]);
        pen(2.8,.72,[60,1236,59,1209,62,1197,65,1183],.05);
        pen(2.5,.66,[6,1174,15,1177,31,1176,43,1170],-.42);
        shade(.78,[63,1191],[75,1158,58,1105],[62,1152],[57,1167]);
      }
      // A broken rhythm down the sides of the rib cage.
      shade(.94,[152,1399],[140,1350,90,1325],[119,1356],[100,1351]);
      if(!light)shade(.80,[145,1367],[139,1326,101,1297],[122,1336],[110,1334]);
      if(!light)pen(2.5,.65,[119,1313,115,1304,104,1295,95,1290],-.37);
      if(light)pen(2.4,.62,[128,1331,120,1320,109,1309,95,1305],-.24);
      shade(.85,[light?119:125,1268],[118,1211],[89,1154],[104,1197],[108,1194]);
      pen(2.9,.79,[129,1155,118,1121,92,1108,77,1077],-.2);
      if(light)pen(2.42,.61,[68,1129,66,1114,63,1104,54,1090],-.45);
      // Deltoid, elbow and forearm.
      shade(.91,[237,1465],[249,1436,224,1394],[208,1406],[224,1402]);
      pen(3.25,.78,[184,1417,195,1392,211,1386,222,1386],-.16);
      shade(.83,[217,1385],[223,1342,243,1318],[224,1331],[215,1358]);
      pen(3.1,.76,[268,1376,262,1331,286,1302,299,1287],-.33);
      pen(2.65,.69,[283,1264,299,1256,302,1247,311,1242]);
      shade(.78,[318,1253],[341,1238,350,1199],[386,1147],[354,1183],[336,1221]);
      pen(2.58,.65,[305,1215,321,1210,338,1173,368,1155],-.38);
      // Thigh, knee, shin.
      pen(2.9,.7,[96,690,96,650,94,617,112,596],.12);
      shade(.86,[167,691],[173,655,155,599],[157,640]);
      pen(2.7,.74,[154,589,158,574,157,564,149,558],.16);
      shade(.79,[110,583],[120,560],[135,552],[116,560]);
      pen(2.55,.69,[131,547,145,541,151,546,157,548],-.54);
      pen(2.85,.72,[139,519,152,456,163,355,182,285],-.5);
      shade(.78,[195,490],[212,438,200,395,192,365],[197,425]);
    }
  } else {
    // Scapula and lats. A single tapered mark is enough at the spine.
    pen(3.12,.73,[0,1488,0,1450,1.5,1419,0,1374],-.09);
    shade(.79,[0,1369],[-6,1330],[.5,1286],[2,1334]);
    pen(2.32,.68,[0,1255,-1,1225,0,1207,.3,1172],.06);
    for(side of [1,-1]){
      const light=side>0;
      shade(.82,[31,1567],[47,1528,113,1514],[63,1517],[46,1531]);
      pen(2.65,.7,[115,1502,99,1497,76,1485,62,1470],-.15);
      shade(.87,[170,1416],[134,1418,99,1378,61,1365],[112,1378],[103,1370],[129,1391]);
      if(light)pen(2.92,.75,[150,1366,138,1302,102,1273,81,1250],.18);
      else shade(.8,[143,1356],[128,1284,73,1241],[100,1282],[91,1279],[126,1317]);
      pen(2.62,.65,[18,1178,28,1207,28,1227,30,1242],-.38);
      shade(.84,[190,1481],[184,1427,215,1395],[190,1409],[181,1442]);
      pen(2.8,.68,[163,476,166,427,140,394,146,342],-.3);
      shade(.72,[209,405],[201,343,183,290],[189,349]);
      pen(2.8,.7,[127,671,131,635,119,606,127,567],.1);
      pen(2.66,.68,[268,1375,250,1340,283,1317,280,1287]);
    }
  }
  const map=new T.CanvasTexture(canvas);
  map.anisotropy=4;
  return map;
}
