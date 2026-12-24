import * as T from 'three';
import {TransformControls} from '../vendor/addons/TransformControls.js';
import {hipPoses,floorFit} from './hips.js';
import {bindStudy} from './binding.js';

const $=key=>document.getElementById(key);
const rad=Math.PI/180;
const recipes=[
  ['肩部上举','leftUpperArm',18,{leftCollar:[0,0,19],leftUpperArm:[-10,0,126],leftForearm:[-21,0,0],rightUpperArm:[0,0,-48]}],
  ['屈肘转腕','leftForearm',52,{leftUpperArm:[-14,0,15],leftForearm:[-111,0,0],leftHand:[19,6,-24],rightUpperArm:[0,0,-14],rightForearm:[-48,0,0]}],
  ['抬腿屈膝','leftThigh',53,{leftThigh:[-82,0,6],leftShin:[102,0,0],leftFoot:[-12,0,0],rightUpperArm:[-32,0,-10],leftUpperArm:[29,0,14],rightForearm:[-58,0,0]}],
  ['膝踝试弯','leftShin',70,{leftThigh:[12,0,9],leftShin:[113,0,0],leftFoot:[26,0,0],leftToe:[-26,0,0],rightUpperArm:[-28,0,-12],leftUpperArm:[-13,0,26]}],
  ['躯干扭转','chest',0,{waist:[7,16,-11],chest:[3,22,-14],neck:[-6,-10,11],head:[0,-14,9],leftUpperArm:[-11,0,77],rightUpperArm:[0,0,-69]}],
  ['掌指弯曲','leftHand',42,{leftUpperArm:[-12,0,25],leftForearm:[-50,0,0],leftHand:[-8,0,-14],
    ...Object.fromEntries(Array.from({length:15},(_,i)=>['leftDigit'+Math.floor(i/3)+i%3,
      i>=12?[9,3,-10]:[12+i%3*3,0,-[19,33,17][i%3]]]))}],
];
const extension={leftUpperArm:[0,0,81],rightUpperArm:[0,0,-81],leftThigh:[65,-10,0]};
const jointStudies=[
  ['后伸腿','leftThigh',67,extension,'hip'],
  ['转头侧倾','neck',24,{neck:[-6,22,-15],head:[14,18,6]},.68],
  ['低头','head',68,{neck:[15,0,0],head:[22,0,0]},.52],
  ['屈肘','leftForearm',74,recipes[1][3],.49],
  ['转腕','leftHand',60,{leftUpperArm:[0,0,21],leftForearm:[-76,0,0],leftHand:[32,-16,-16]},.43],
  ['手指','leftHand',15,recipes[5][3],.39],
  ['屈膝','leftShin',83,recipes[3][3],.54],
  ['踝与前掌','leftFoot',62,{leftThigh:[-30,0,17],leftShin:[60,0,0],leftFoot:[15,0,0],leftToe:[-42,0,0]},.43],
  ['脊柱前弯','waist',69,{pelvis:[18,0,0],leftThigh:[-18,0,0],rightThigh:[-18,0,0],
    waist:[22,0,0],chest:[19,0,0],neck:[7,0,0],leftUpperArm:[-44,0,15],rightUpperArm:[-44,0,-15]}],
  ['脊柱扭转','chest',20,recipes[4][3]]
];
const xyz=['x','y','z'];
const ns='http://www.w3.org/2000/svg';
export function makeEditor({scene,camera,model,canvas,queue,show,updateFrame,updateShadows,shoulderView,hipView}){
  const rig=bindStudy(model),{joints,byName}=rig;
  const fit=model.userData.hips?floorFit(rig,model):null;
  scene.add(rig.root);
  const transform=new TransformControls(camera,canvas);
  transform.setMode('rotate');transform.setSpace('local');transform.setSize(.72);
  const helper=transform.getHelper();
  scene.add(helper);
  const stage=$('stage'),select=$('joint'),panel=$('inspector');
  const graph=document.createElementNS(ns,'svg');
  graph.id='links';stage.append(graph);
  const groups={};
  let joint=byName.leftForearm,editing=false,markers=true,focus=false,activeDrag=false;
  const undo=[],redo=[];
  const dots=joints.map(j=>{
    if(!groups[j.group]){
      const el=document.createElement('optgroup');el.label=j.group;
      groups[j.group]=el;select.append(el);
    }
    groups[j.group].append(new Option(j.label,j.id));
    const dot=document.createElement('button');
    dot.title=j.label;dot.setAttribute('aria-label',j.label);
    dot.className='joint'+(j.finger?' digit':'');
    dot.onclick=()=>choose(j);
    stage.append(dot);
    const line=document.createElementNS(ns,'line');graph.append(line);
    return {dot,line,v:new T.Vector3()};
  });
  const controls=xyz.map((key,k)=>{
    const label=document.createElement('label');
    const name=document.createElement('span'),slider=document.createElement('input'),out=document.createElement('output');
    name.textContent=['X 屈伸','Y 旋转','Z 侧摆'][k];
    name.style.color=['#a43828','#287344','#275f9a'][k];
    slider.type='range';slider.min=-180;slider.max=180;slider.step=1;
    slider.setAttribute('aria-label',key.toUpperCase()+' 轴角度');
    label.append(name,slider,out);$('sliders').append(label);
    slider.onpointerdown=begin;slider.onpointerup=slider.onpointercancel=finish;
    slider.onkeydown=e=>{if(!activeDrag&&e.key!=='Tab')begin();};
    slider.onkeyup=slider.onblur=finish;
    slider.oninput=()=>{
      if(!activeDrag)save();
      joint.bone.rotation[key]=Number(slider.value)*rad;
      change();
    };
    return {slider,out,key};
  });
  function snapshot(){
    return joints.map(j=>j.bone.rotation.toArray().slice(0,3));
  }
  function save(){
    undo.push(snapshot());if(undo.length>60)undo.shift();
    redo.length=0;buttons();
  }
  function buttons(){
    $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
    $('opposite').disabled=!opposite();
  }
  function restore(from,to){
    if(!from.length)return;
    to.push(snapshot());
    from.pop().forEach((values,i)=>joints[i].bone.rotation.set(...values));
    change();buttons();
  }
  function opposite(){
    if(!/^(left|right)/.test(joint.id))return null;
    return byName[joint.id.replace(/^(left|right)/,s=>s==='left'?'right':'left')];
  }
  function sync(){
    for(const {key,slider,out} of controls){
      const d=Math.round(joint.bone.rotation[key]/rad);
      slider.value=d;out.textContent=d+'°';
    }
    select.value=joint.id;buttons();
    $('markers').textContent=markers?'隐藏骨骼':'显示骨骼';
  }
  function begin(){
    if(activeDrag)return;
    activeDrag=true;save();
    if(!model.userData.split)rig.setPile(false);
    queue();
  }
  function finish(){
    if(!activeDrag)return;
    activeDrag=false;rig.setPile(!parts);
    change();
  }
  function change(){
    rig.update();
    if(!activeDrag||!transform.dragging)fit?.();
    rig.updateSeat?.();
    updateShadows(rig,!activeDrag);
    sync();queue();
  }
  function choose(j){
    joint=j;transform.attach(j.bone);sync();
    for(const [i,entry] of dots.entries())entry.dot.setAttribute('aria-pressed',String(j===joints[i]));
    if(focus||j.finger)closeup();
    queue();
  }
  function closeup(){
    const span=joint.finger?.192:/Foot|Toe|Hand/.test(joint.id)?.49:.78;
    focus=true;updateFrame(joint.world,span);
  }
  function reset(values={}){
    for(const j of joints){
      const angles=values[j.id]||[0,0,0];
      j.bone.rotation.set(...angles.map(d=>d*rad));
    }
    change();
  }
  function example(recipe){
    const [,target,turn,pose]=recipe;
    save();focus=false;reset(pose);choose(byName[target]);
    show('full',turn);
    if(target==='leftHand')closeup();
  }
  for(const recipe of recipes){
    const btn=document.createElement('button');btn.textContent=recipe[0];
    btn.onclick=()=>example(recipe);$('examples').append(btn);
  }
  let parts=false;
  function shoulder(angle,record=true){
    if(record)save();
    else markers=false;
    focus=false;
    reset({leftUpperArm:[0,0,angle]});
    choose(byName.leftUpperArm);
    shoulderView();
  }
  function hip(i,record=true){
    if(record)save();
    else markers=false;
    const [,turn,pose]=hipPoses[i];
    focus=false;reset(pose);choose(byName.leftThigh);
    show('full',turn);
  }
  function study(index,record=true){
    if(record)save();
    else markers=false;
    const [,id,turn,pose,span]=jointStudies[index];
    focus=false;reset(pose);choose(byName[id]);
    if(typeof span==='number'){
      updateFrame(joint.world,span,turn);
    }else show(span||'full',turn);
  }
  if(model.userData.segmented){
    const section=$('shoulderTools');
    section.querySelector('h2').textContent='关节试弯';
    const nav=document.createElement('nav');nav.className='examples';
    for(const [index,[title]] of jointStudies.entries()){
      const button=document.createElement('button');button.textContent=title;
      button.onclick=()=>study(index);nav.append(button);
    }
    section.querySelector('.bar').after(nav);
    const other=document.createElement('section');
    other.innerHTML='<h2>髋部分件</h2>';
    other.append($('hipPoses'));
    section.after(other);
  }
  if(model.userData.hips){
    const section=$('shoulderTools');
    if(!model.userData.segmented)section.querySelector('h2').textContent='髋部分件';
    section.querySelector('.note').textContent='点「臀部随动」切换固定效果。按 X 切换骨骼。';
    if(model.userData.segmented)section.querySelector('.note').textContent='按 X 显示骨骼。躯干连续，指节可单独调整。';
    $('lift').hidden=true;
    const nav=$('hipPoses');
    nav.hidden=false;
    for(const [i,[label]] of hipPoses.entries()){
      const btn=document.createElement('button');btn.textContent=label;
      btn.onclick=()=>hip(i);nav.append(btn);
    }
    const detail=document.createElement('button');detail.textContent='髋部特写';
    detail.onclick=hipView;nav.append(detail);
    const rear=document.createElement('button'),follow=document.createElement('button');
    rear.textContent='后侧特写';
    rear.onclick=()=>show('hip',132,.07,1.2);
    function syncFollow(){
      follow.textContent=rig.follow?'臀部随动':'臀部固定';
      follow.setAttribute('aria-pressed',String(rig.follow));
    }
    follow.onclick=()=>{rig.follow=!rig.follow;syncFollow();change();};
    syncFollow();
    nav.append(rear,follow);
  }
  if(model.userData.split){
    $('shoulderTools').hidden=false;
    for(const btn of $('lift').querySelectorAll('button[value]')){
      btn.onclick=()=>shoulder(Number(btn.value));
    }
    $('shoulderView').onclick=()=>show('shoulder');
    const colors=model.children.map(m=>m.material.color.clone());
    $('parts').onclick=()=>{
      parts=!parts;
      $('parts').setAttribute('aria-pressed',String(parts));
      $('parts').textContent=parts?'恢复毛毡':'分色检查';
      const palette=[0x439882,0xde6750,0xde6750,0xde6750,0x5084b8];
      const jointColors=[0x439882,0xde6750,0x5084b8,0xd8aa53,0x8568a5];
      model.children.forEach((m,i)=>{
        const color=model.userData.segmented?jointColors[m.geometry.userData.tone]:palette[i];
        m.material.color.set(parts?color:colors[i]);
      });
      rig.setPile(!parts&&!activeDrag);queue();
    };
  }
  function toggleMarkers(){markers=!markers;sync();queue();}
  $('markers').onclick=toggleMarkers;
  $('stand').onclick=()=>{save();focus=false;reset();show();};
  $('undo').onclick=()=>restore(undo,redo);
  $('redo').onclick=()=>restore(redo,undo);
  $('opposite').onclick=()=>{if(opposite())choose(opposite());};
  $('focus').onclick=()=>{if(focus){focus=false;show();}else closeup();};
  $('clearJoint').onclick=()=>{save();joint.bone.rotation.set(0,0,0);change();};
  select.onchange=()=>choose(byName[select.value]);
  transform.addEventListener('mouseDown',begin);
  transform.addEventListener('objectChange',change);
  transform.addEventListener('mouseUp',finish);
  window.addEventListener('keydown',e=>{
    if(!editing||e.repeat||e.target.tagName==='SELECT')return;
    if(e.code==='KeyX'&&!e.ctrlKey&&!e.metaKey)toggleMarkers();
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){
      e.preventDefault();
      if(e.shiftKey)restore(redo,undo);else restore(undo,redo);
    }
  });
  function toggle(value){
    editing=value;panel.hidden=!value;
    $('edit').textContent=editing?'收起编辑':'骨骼编辑';
    if(value)choose(joint);
    queue();
  }
  function before(compare,view){
    const active=editing&&markers&&!compare;
    transform.enabled=helper.visible=active;
    graph.style.display=active?'':'none';
    focus=view==='detail';
    $('focus').textContent=focus?'返回全身':'关节特写';
    if(!active)for(const {dot} of dots)dot.hidden=true;
  }
  function project(){
    if(!transform.enabled)return;
    const w=stage.clientWidth,h=stage.clientHeight;
    for(let i=0;i<joints.length;i++){
      const j=joints[i],{v,dot,line}=dots[i];
      v.copy(j.world).project(camera);
      v.set((v.x+1)*w*.5,(1-v.y)*h*.5,v.z);
      const visible=!j.finger||(focus&&j.group[0]===joint.label[0]&&(joint.finger||joint.id.endsWith('Hand')));
      dot.hidden=!visible||v.z>1||v.z<-1;
      dot.style.transform='translate('+v.x+'px,'+v.y+'px) translate(-50%,-50%)';
      line.style.display=j.parent&&visible?'':'none';
      if(!j.parent||!visible)continue;
      const p=dots[j.parent.index].v;
      line.setAttribute('x1',p.x);line.setAttribute('y1',p.y);line.setAttribute('x2',v.x);line.setAttribute('y2',v.y);
    }
  }
  return {toggle,before,project,shoulder,hip,study,get editing(){return editing;},get dragging(){return transform.dragging;}};
}
