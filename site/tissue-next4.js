// Next 04 has three independent surfaces in the core mesh. There is no
// stretch bridge between either leg and the pelvis.
import { createArmTissue } from './tissue-arm.js';
import { createSupportTissue } from './tissue-foot.js';
import { createLegTissue } from './tissue-leg.js';
import { createTrunkTissue } from './tissue-trunk.js';
import { createWaistTissue } from './tissue-waist.js';
import { createNeckTissue } from './tissue-neck.js';
import { createSockets } from './tissue-sockets.js';

export function createTissue({version, bones, skinned, model, enabled=true, onChange}) {
  const {segments, hipInterface}=model;
  const context={version,bones,skinned,segments,model};
  const arms=createArmTissue(context), support=createSupportTissue(context);
  const waist=createWaistTissue(context), trunk=createTrunkTissue(context);
  const sockets=createSockets(context), knees=createLegTissue(context);
  const neck=createNeckTissue(context);
  const parts={arms,support,waist,trunk,sockets,knees,neck};
  function update(){
    if(!enabled)return;
    const changed=trunk.prepare();
    if(changed)waist.restore();
    arms.update();
    support.update();
    if(changed){
      waist.update();
      trunk.update();
      knees.prepareShaft(sockets.update);
      knees.update();
    }
    neck.update();
  }
  function setEnabled(value){
    if(enabled===!!value)return;
    enabled=!!value;
    for(const m of Object.values(parts).reverse())m.setEnabled(enabled);
    if(enabled)update();
    onChange?.();
  }
  if(!enabled)for(const m of Object.values(parts).reverse())m.setEnabled(false);
  return {version,segments,hipInterface,update,setEnabled,get enabled(){return enabled;},
    get report(){return Object.fromEntries(Object.entries(parts).map(([id,m])=>[id,m.report]));}};
}
