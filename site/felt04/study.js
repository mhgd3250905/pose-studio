import * as T from 'three';
import {fabric} from './fabric.js';
import {surfacePile} from './plush.js';
import {mannequinGeometry,shoulderParts} from './mannequin.js';

export function study(split=false,hips=false,segments=null){
  const mannequin=new T.Group();
  mannequin.name='Next04.Mannequin';
  mannequin.userData.split=split;
  mannequin.userData.hips=hips;
  mannequin.userData.segmented=!!segments;
  const forms=segments?segments():split?shoulderParts(hips):[mannequinGeometry()];
  for(const [i,g] of forms.entries()){
    const felt=fabric(0xe9cfaa,.8);
    felt.vertexColors=true;
    const body=new T.Mesh(g,felt);
    body.name=g.userData.bone||['Felt04.Form','Felt04.LeftArm','Felt04.RightArm','Felt04.LeftLeg','Felt04.RightLeg'][i];
    body.castShadow=body.receiveShadow=true;
    const pile=surfacePile(body,3.55,.53);
    pile.geometry.userData={...g.userData};
    body.add(pile);
    mannequin.add(body);
  }
  mannequin.scale.setScalar(.001);
  return mannequin;
}
