import {footField} from './foot-field.js';

// Standing rig coordinates in mm. The toes turn out nine degrees, but the
// metatarsal hinge in articulation.js runs parallel to the world's X axis.
const sin=Math.sin(Math.PI/20), cos=Math.cos(Math.PI/20);

// Roll a section inwards past the hinge. An offset of 0 leaves the entire
// original contour intact. Opposite rolls overlap inside the joint without
// leaving coincident strips of tread on either side of the pivot.
function cap(distance,offset,radius){
  if(offset<=0)return distance;
  const r=Math.max(0,radius+distance);
  return Math.sqrt(r*r+offset*offset)-radius;
}

export function footPart(part){
  if(part!=='heel'&&part!=='toe')throw new RangeError('Unknown foot part: '+part);
  const heel=part==='heel';
  return y=>(x,z)=>{
    const dx=x-131;
    const d=footField(dx*cos-z*sin,y,z*cos+dx*sin);
    if(!heel)return cap(d,131-z,17.5);
    const ankle=cap(d,y-76,28);
    return cap(ankle,z-131,17.5);
  };
}
