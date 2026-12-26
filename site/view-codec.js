// Stable numeric playback layout. No document IDs, source keyframes, labels,
// reference images or editor commands are part of this stream.
export const rigNames = ('pelvis spineLower spineUpper torso neck head ' +
  'leftScapula leftUpperArm leftForearm leftHand rightScapula rightUpperArm rightForearm rightHand '+
  'leftThigh leftShin leftFoot rightThigh rightShin rightFoot leftToe rightToe').split(' ');
const sides = ['left','right'];
const digits = ['thumb','index','middle','ring','pinky'];
const hand = 'open relaxed support fist grip point victory like pinch footwork'.split(' ');
const faceKeys = {
  eye:'dot happy wink focus wide closed fierce dizzy glare rage teary cry'.split(' '),
  mouth:'none smile grin smirk open flat grit cat frown shout wobble wail'.split(' '),
  brow:'flat up angry sad none'.split(' '),
};
const coordinates = (list,unit) => list.map(x=>Math.round(x*unit));
export function encodeFrame({p,q,scapula03,hands,fingers,face,camera}) {
  const row = coordinates(p,100000);
  for (const name of rigNames) row.push(...coordinates(q[name]??[0,0,0,1],100000));
  row.push(Math.round((scapula03??0)*10000));
  for (const side of sides) {
    row.push(hand.indexOf(hands[side]));
    for (const digit of digits) row.push(...coordinates(fingers[side][digit],1000));
  }
  for (const [key,values] of Object.entries(faceKeys)) row.push(values.indexOf(face[key]));
  row.push(...coordinates([...camera.p,...camera.t,camera.f],10000),camera.o?1:0);
  return row;
}

export function validFrame(row) {
  if (!Array.isArray(row) || row.length!==147 || !row.every(n=>Number.isSafeInteger(n) && Math.abs(n)<=10000000)) return false;
  for (let i=3;i<91;i+=4) {
    const length=Math.hypot(row[i],row[i+1],row[i+2],row[i+3]);
    if (Math.abs(length-100000)>100) return false;
  }
  for (let i=92;i<136;i+=22) {
    if (!hand[row[i]] || row.slice(i+1,i+22).some(a=>Math.abs(a)>180000)) return false;
  }
  return Math.abs(row[91])<=10000 && !!faceKeys.eye[row[136]] && !!faceKeys.mouth[row[137]] &&
    !!faceKeys.brow[row[138]] && row[145]>0 && row[145]<1800000 && [0,1].includes(row[146]);
}

export function decodeFrame(row) {
  let index=0;
  function read(count,unit) {
    const start=index;
    index+=count;
    return row.slice(start,index).map(n=>n/unit);
  }
  const p=read(3,100000), q={}, hands={}, fingers={}, face={};
  for (const name of rigNames) q[name]=read(4,100000);
  const scapula03=row[index++]/10000;
  for (const side of sides) {
    hands[side]=hand[row[index++]];
    fingers[side]={};
    for (const digit of digits) fingers[side][digit]=read(digit==='thumb'?5:4,1000);
  }
  for (const [key,values] of Object.entries(faceKeys)) face[key]=values[row[index++]];
  const camera={p:read(3,10000),t:read(3,10000),f:row[index++]/10000,o:row[index++]};
  return {p,q,scapula03,hands,fingers,face,camera};
}
