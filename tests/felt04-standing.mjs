// Run from the project root: node tests/felt04-standing.mjs [output-directory]
// A fixed long-lens turntable. Only the root yaw changes between views.
import {serve} from './harness.mjs';
import {chromium} from 'playwright';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const out=process.argv[2]||'out/felt04-v2';
mkdirSync(out,{recursive:true});
const server=await serve('site',0);
const url='http://127.0.0.1:'+server.address().port+'/?studio=next&trial=1&felt04=1&anim=base-tpose&mobile=0&gldebug=1';
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync(chrome)?chrome:undefined),
    args:process.platform==='win32'?['--use-angle=d3d11','--ignore-gpu-blocklist']:['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1500,height:930}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(url);
  await page.waitForFunction(()=>window.felt04?.puppet,null,{timeout:60000});
  const reports=await page.evaluate(async()=>{
    const s=window.__poseStudio, lab=window.felt04;
    const w=1344,h=1920;
    const reports=[];
    s.viewOverlay.setClean(true,{silent:true});
    const wall=lab.room.getObjectByName('studio-wall');
    wall.scale.set(.735,.862,.92);
    const frame=(height,y)=>{
      const z=7.8, fov=2*Math.atan(height/(2*z))*180/Math.PI;
      const cam=new s.mob.THREE.PerspectiveCamera(fov,w/h,.02,50);
      cam.position.set(0,y+.13,z);
      cam.lookAt(0,y,0);
      cam.updateMatrixWorld(true);
      return cam;
    };
    const full=frame(2.21,.86), close=frame(1,1.365);
    // Measure the real meshes, including the separately skinned hands.
    function framing(cam) {
      const {Vector3,Box3}=s.mob.THREE;
      const point=new Vector3(), bounds=new Box3();
      const measure=mesh=>{
        if (!mesh.isMesh) return;
        const pos=mesh.geometry.attributes.position;
        for (let i=0;i<pos.count;i++) {
          if (mesh.isSkinnedMesh) mesh.getVertexPosition(i,point);
          else point.fromBufferAttribute(pos,i);
          bounds.expandByPoint(point.applyMatrix4(mesh.matrixWorld).project(cam));
        }
      };
      lab.puppet.doll.traverseVisible(measure);
      measure(s.bones.pelvis.parent.getObjectByName('CoachV3r3_3'));
      const {min,max}=bounds;
      return {height:(max.y-min.y)/2,border:Math.min(1+min.x,1-max.x,1+min.y,1-max.y)/2};
    }
    const shots={};
    // The lab is opened on its own temporary origin. All changes below are in-memory.
    for (const base of ['bboy-stand','base-apose']){
      await lab.load(base==='bboy-stand'?3:4);
      if(s.PS.base!==base)throw Error('Unexpected standing base: '+s.PS.base);
      s.setOutline(false);
      const views=base==='base-apose'?[['apose',0]]:[
        ['front',0],['portrait',0],['quarter',-45],['side',-90],['back',180]
      ];
      for (const [name,yaw] of views) {
        if(yaw)s.setJointEuler('pelvis',[0,yaw,0]);
        const {minY,contacts,inside,margin}=s.analyze();
        const cam=name==='portrait'?close:full;
        wall.scale.y=cam===close?1:.862;
        const {canvas}=s.renderView({w,h,cam,transparent:false,anno:false});
        shots[name]=canvas;
        reports.push({name,base,minY,contacts,inside,margin,over:s.rom.over().length,
          ...(cam===full?framing(cam):{})});
      }
    }
    function sheet(id,names) {
      const canvas=document.createElement('canvas');
      canvas.width=3*w;
      canvas.height=h;
      const ctx=canvas.getContext('2d');
      names.forEach((name,i)=>ctx.drawImage(shots[name],i*w,0));
      ctx.fillStyle='rgba(23,32,36,.50)';
      for(const i of [1,2])ctx.fillRect(i*w-1,0,2,h);
      shots[id]=canvas;
      const small=document.createElement('canvas');
      small.width=canvas.width/3;
      small.height=h/3;
      const g=small.getContext('2d');
      g.imageSmoothingQuality='high';
      g.drawImage(canvas,0,0,small.width,small.height);
      shots[id+'-small']=small;
    }
    sheet('standing',['front','apose','quarter']);
    sheet('details',['portrait','side','back']);
    window.standingShots=shots;
    return reports;
  });
  console.table(reports);
  for (const id of await page.evaluate(()=>Object.keys(window.standingShots))) {
    const img=await page.evaluate(id=>window.standingShots[id].toDataURL(),id);
    writeFileSync(out+'/'+id+'.png',Buffer.from(img.split(',')[1],'base64'));
  }
  writeFileSync(out+'/report.json',JSON.stringify({reports,errors},null,2));
  for(const row of reports) {
    assert.ok(row.inside && Math.abs(row.minY)<.001,row.name+' ground contact');
    assert.ok(['左脚','右脚'].every(id=>row.contacts.includes(id)),row.name+' both feet');
    assert.equal(row.over,0,row.name+' joint limits');
    if(row.name!=='portrait') {
      assert.ok(row.border>.025,row.name+' uncropped');
      assert.ok(row.height>.74 && row.height<.87,row.name+' full length framing');
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS felt04 standing',out);
} finally {
  await browser?.close();
  server.close();
}
