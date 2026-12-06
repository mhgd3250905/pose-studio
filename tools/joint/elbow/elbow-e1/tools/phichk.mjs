import { elbowEP } from '../site/jointcorr.js';
import * as T from 'three';
const q=(x,y,z)=>new T.Quaternion().setFromEuler(new T.Euler(x*Math.PI/180,y*Math.PI/180,z*Math.PI/180,'XYZ')).toArray();
for (const [p,e] of [[90,150],[-45,90],[30,60]]) console.log(p,e,'L',elbowEP(q(p,-e,0),[0.99,-0.05,0.07]).map(v=>v.toFixed(1)),'R',elbowEP(q(p,e,0),[-0.99,-0.05,0.07]).map(v=>v.toFixed(1)));
