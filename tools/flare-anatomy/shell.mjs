import {STUDIO_SEGMENT_SPECS} from '../../site/felt04-character.js';
import {weights} from '../../site/felt04/articulation.js';
import {sampleSurface,oppositeGeometry} from '../../site/felt04/mannequin.js';
import {segmentSlices} from '../../site/felt04/mannequin-field.js';
import {palmOnlyForearmSlices,studioTrunkSlices,smoothKneeThighSlices,smoothKneeShinSlices,buildOverlappingPhalanges,lockPalmWeightsToWrist} from '../../site/felt04-hands.js';

// Use Next 04's own exterior and its own rig. The atlas stays on its T-pose rig.
export function addShell(rig,buffers){
  const forms=[];
  for(const s of STUDIO_SEGMENT_SPECS){
    const slices=s.palmOnly?palmOnlyForearmSlices():s.field==='trunk'?studioTrunkSlices():
      s.field==='thigh'?smoothKneeThighSlices():s.field==='knee'?smoothKneeShinSlices():segmentSlices(s.field);
    const g=sampleSurface(slices,s.part,s.bounds,s.step,s.mirror);
    g.userData={segmented:true,part:s.part,bone:s.id?'left'+s.id:null};
    forms.push(g);
    if(!s.mirror){
      const r=oppositeGeometry(g);
      r.userData={...g.userData,bone:'right'+s.id};
      forms.push(r);
    }
  }
  forms.push(...buildOverlappingPhalanges());
  const pos=[],links=[],blend=[],indices=[];
  for(const g of forms){
    weights(rig,g);
    lockPalmWeightsToWrist(rig,g);
    const start=pos.length/3;
    for(const v of g.attributes.position.array)pos.push(Math.round(v*16));
    for(const v of g.attributes.joints04.array)links.push(v);
    for(const v of g.attributes.blend04.array)blend.push(Math.round(v*255));
    for(const i of g.index.array)indices.push(i+start);
  }
  for(const a of [new Int16Array(pos),new Uint8Array(links),new Uint8Array(blend),new Uint32Array(indices)]){
    buffers.push(Buffer.from(a.buffer),Buffer.alloc((-a.byteLength)&3));
  }
  return {vertices:pos.length/3,count:indices.length,rest:rig.joints.map(j=>j.rest.toArray().map(x=>x*.001))};
}
