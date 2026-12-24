import {sampleSurface,oppositeGeometry} from './mannequin.js';
import {segmentSlices} from './mannequin-field.js';

// Only shoulders, elbows, hips and knees need separate shells. Continuous
// surfaces carry the neck, the complete hand and the complete foot.
export function segments(){
  const forms=[];
  function add(g,part,bone,tone){
    g.userData={segmented:true,part,bone,tone};
    forms.push(g);
  }
  function pair(part,id,field,bounds,tone,step=2){
    const g=sampleSurface(segmentSlices(field),part,bounds,step);
    add(g,part,'left'+id,tone);
    add(oppositeGeometry(g),part,'right'+id,tone);
  }
  add(sampleSurface(segmentSlices('trunk'),'core',[0,215,789,1791,-135,145],2,true),'core',null,0);
  pair('arm','UpperArm','upper',[88,276,1089,1465,-93,89],1);
  pair('arm','Forearm','elbow',[152,323,655,1187,-82,120],2,1.25);
  pair('leg','Thigh','thigh',[0,190,425,1005,-125,117],1);
  pair('leg','Shin','knee',[28,222,-9,565,-97,215],2);
  return forms;
}
