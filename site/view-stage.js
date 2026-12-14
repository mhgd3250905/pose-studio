import * as T from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { createViewBody } from './view-body.js';
import { createAgentWorld } from './agent-world.js';
import { createPhotoSceneEngine } from './photo-scenes.js';
import { artIndex } from './art-catalog.js';
import { decodeFrame, rigNames, validFrame } from './view-codec.js';

const tips = {head:[0,.2,0],leftHand:[.09,0,0],rightHand:[-.09,0,0],
  leftFoot:[0,-.04,.12],rightFoot:[0,-.04,.12]};

function bounds(bones) {
  const box=new T.Box3(), v=new T.Vector3();
  for (const id of rigNames) {
    if (!bones[id]) continue;
    box.expandByPoint(v.setFromMatrixPosition(bones[id].matrixWorld));
    if (tips[id]) box.expandByPoint(v.fromArray(tips[id]).applyMatrix4(bones[id].matrixWorld));
  }
  const center=box.getCenter(new T.Vector3());
  center.y=Math.max(.25,center.y);
  return {center,radius:Math.max(.85,box.getSize(v).length()*.62)};
}

export async function createStage(canvas,{frames,look,world,aspect:sourceAspect},ui) {
  if (!frames.every(validFrame)) throw Error('动作数据不完整');
  const scene=new T.Scene();
  const perspective=new T.PerspectiveCamera(35,1,.05,50);
  const ortho=new T.OrthographicCamera(-1,1,1,-1,-50,100);
  let camera=perspective;
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.debug.checkShaderErrors=false;
  const grid=new T.GridHelper(4,20,0x8a93a3,0xc3c8d2);
  const floor=new T.Mesh(new T.CircleGeometry(2,48).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0xdfe3ea,transparent:true,opacity:.5}));
  floor.position.y=-.001;
  const sun=new T.DirectionalLight(0xffffff,1.8),rim=new T.DirectionalLight(0xffffff,.6);
  sun.position.set(2,4,3);
  rim.position.set(-3,2,-3);
  scene.add(new T.HemisphereLight(0xffffff,0x8890a0,1.6),sun,rim,grid,floor);
  const body=await createViewBody({scene,renderer,camera,grid,floor,look});
  const props=createAgentWorld(scene,body.bones,()=>{});
  await props.load(world);
  const environment=createPhotoSceneEngine({scene,renderer});
  environment.setLiveScene(look.scene,{toonCtrl:body.toon});
  grid.visible=floor.visible=false;
  scene.background=props.background??null;
  const orbit=new OrbitControls(camera,canvas);
  orbit.enablePan=false;
  orbit.minDistance=.3;
  orbit.maxDistance=40;
  orbit.minZoom=.15;
  orbit.maxZoom=10;
  let authored,free=false,updating=false,aspect;
  function render() {
    if (updating || !authored || !aspect) return;
    props.update();
    // Scene lighting reads matrixWorldInverse before WebGLRenderer.render().
    camera.updateMatrixWorld();
    environment.updateLive({cam:camera,artIdx:artIndex(look.art),...bounds(body.bones),
      stageOrigin:props.origin??[0,0,0],toonCtrl:body.toon,supressed:!!props.background});
    props.render(renderer,camera,body.toon);
  }
  function projection() {
    if (camera===ortho) {
      const h=ortho.userData.h;
      ortho.top=h; ortho.bottom=-h;
      ortho.right=h*aspect; ortho.left=-h*aspect;
    } else perspective.aspect=aspect;
    camera.updateProjectionMatrix();
  }
  function authoredView() {
    camera=authored.o?ortho:perspective;
    orbit.object=camera;
    camera.position.fromArray(authored.p);
    orbit.target.fromArray(authored.t);
    // A portrait screen must still include the original horizontal movement.
    camera.zoom=Math.min(1,aspect/sourceAspect);
    perspective.fov=authored.f;
    ortho.userData.h=camera.position.distanceTo(orbit.target)*Math.tan(authored.f*Math.PI/360);
    projection();
    updating=true;
    orbit.update();
    updating=false;
  }
  function size() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w || !h) return;
    aspect=w/h;
    renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(3200000/(w*h))));
    renderer.setSize(w,h,false);
    if (authored) {
      if (!free) authoredView(); else projection();
      render();
    }
  }
  size();
  new ResizeObserver(size).observe(canvas);
  orbit.addEventListener('change',()=>{ if (!updating) { free=true; render(); } });
  function zoom(factor) {
    free=true;
    camera.zoom=T.MathUtils.clamp(camera.zoom*factor,.2,6);
    projection();
    render();
  }
  ui.in.onclick=()=>zoom(1.2);
  ui.out.onclick=()=>zoom(1/1.2);
  ui.reset.onclick=()=>{ free=false; authoredView(); render(); };
  canvas.dataset.renderer='next3';
  return index=>{
    const frame=decodeFrame(frames[index]);
    body.apply(frame);
    authored=frame.camera;
    if (!free) authoredView();
    environment.markLiveShadowDirty(true);
    render();
  };
}
