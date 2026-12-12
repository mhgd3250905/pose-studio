// node tools/wardrobe/next02-report.mjs path/to/next02 [anim.json]
// Geometry, animation telemetry and thumbnails stay on the local machine.
// Next 04 compares the previous continuous body in baseline-timeline,
// pre-audit and ordered-next3 with timeline, poses and ordered-next4.
import fs from 'node:fs';
import LZ from 'lz-string';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=process.argv[2]||'out/next02';
const at=file=>path.join(root,file);
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const timeline=json(at('timeline/audit.json')), poses=json(at('poses/audit.json'));
const body=timeline.body||'next2';
const segmented=body==='next4';
const title=segmented?'Next 04':body==='next3'?'Next 03':'Next 02';
const baseline=fs.existsSync(at('baseline-timeline/audit.json'))?json(at('baseline-timeline/audit.json')):null;
const revision=body==='next3'&&baseline?.body===body;
const prior=segmented?'Next 03':revision?'Next 03 调整前':body==='next3'?'Next 02':'初筛';
const anim=json(process.argv[3]||'out/next02-audit/anim.json');
assert.ok(anim.complete && timeline.complete && poses.complete);
assert.equal(timeline.sha256,anim.model);
assert.equal(poses.sha256,anim.model);
assert.deepEqual(poses.runtime,timeline.runtime);
if(body==='next3'||segmented)assert.deepEqual(anim.runtime,timeline.runtime);
assert.equal(timeline.frames,anim.frames+anim.externalFrames+anim.seedFrames);
const priorPoses=fs.existsSync(at('pre-audit/audit.json'))?json(at('pre-audit/audit.json')):null;
const before=baseline?.results||[],old=priorPoses?.results||[];
if(segmented) {
  assert.equal(anim.body,body);
  assert.equal(poses.body,body);
  assert.equal(baseline?.body,'next3');
  assert.equal(priorPoses?.body,'next3');
  assert.deepEqual(old.map(r=>[r.source,r.name]),poses.results.map(r=>[r.source,r.name]));
  assert.deepEqual(poses.skin.joint,timeline.skin.joint);
}
if(revision||segmented) {
  assert.ok(baseline.complete);
  assert.deepEqual(before.map(r=>[r.file,r.frame]),timeline.results.map(r=>[r.file,r.frame]));
  if(priorPoses) {
    assert.ok(priorPoses.complete);
    assert.equal(priorPoses.sha256,baseline.sha256);
    assert.deepEqual(priorPoses.runtime,baseline.runtime);
  }
}
// A seek and a continuous shoulder turn may use different winding.
// Only replace a clip in the comparison if both bodies were replayed
// from its beginning, with matching hashes and the same complete range.
const ordered=new Set();
const currentDir='ordered-'+body;
if(segmented||(body==='next3' && fs.existsSync(at(currentDir+'/audit.json')))) {
  const baseDir=segmented?'ordered-next3':revision?'ordered-baseline':'ordered-next2';
  const a=json(at(baseDir+'/audit.json')), b=json(at(currentDir+'/audit.json'));
  assert.ok(a.complete && b.complete && a.sequential && b.sequential);
  assert.equal(a.body,segmented||revision?'next3':'next2');
  assert.equal(b.body,body);
  assert.equal(a.sha256,baseline.sha256);
  assert.equal(b.sha256,timeline.sha256);
  assert.deepEqual(a.runtime,revision||segmented?baseline.runtime:b.runtime);
  assert.deepEqual(b.runtime,timeline.runtime);
  if(segmented)assert.deepEqual(b.skin.joint,timeline.skin.joint);
  const id=b.results[0].file;
  for(const [dest,source] of [[before,a],[timeline.results,b]]) {
    const frames=dest.filter(r=>r.file===id);
    assert.equal(frames.length,source.results.length);
    frames.forEach((frame,i)=>{
      assert.equal(frame.frame,i);
      assert.equal(source.results[i].frame,i);
      assert.equal(source.results[i].file,id);
      if(segmented)delete frame.image;
      Object.assign(frame,source.results[i]);
    });
  }
  ordered.add(id);
}
const images={};
function image(key) {
  if(!images[key]) images[key]='data:image/png;base64,'+fs.readFileSync(at(key)).toString('base64');
  return key;
}
const short=g=>Object.entries(g).sort(([,a],[,b])=>b.pairs-a.pairs).map(([label,row])=>[label,row.pairs,row.lengthMm]);
function counts(full) {
  if(!segmented)return {};
  const {rawPairs,pairs,socket:{left,right}}=full;
  const socketPairs=left.pairs+right.pairs;
  assert.ok([rawPairs,pairs,left.pairs,right.pairs].every(n=>Number.isSafeInteger(n)&&n>=0));
  assert.equal(rawPairs,socketPairs+pairs);
  assert.equal(pairs,Object.values(full.groups).reduce((sum,g)=>sum+g.pairs,0));
  return {rawPairs,socketPairs,pairs};
}
function sumPairs(records) {
  if(!segmented)return {};
  const totals={rawPairs:0,socketPairs:0,pairs:0};
  for(const r of records)for(const key of Object.keys(totals))totals[key]+=r[key];
  return totals;
}
// Optional local replay links contain only motion channels. Omit annotations,
// reference photos, identity, camera, and animation navigation metadata.
const inputs=process.argv.slice(4).flatMap(file=>json(file));
if(inputs.length) assert.equal(inputs.length,poses.results.length);
function replay(i) {
  if(!inputs.length) return null;
  const {code,name}=inputs[i];
  assert.equal(name,poses.results[i].name);
  const data=JSON.parse(LZ.decompressFromEncodedURIComponent(code.slice(code.indexOf('.')+1)));
  const {q,p,h,fe}=data.pose||data;
  return 'PS1.'+LZ.compressToEncodedURIComponent(JSON.stringify({v:1,q,p,h,fe}));
}
const cards=poses.results.map(({name,source,file,full,overlay},i)=>{
  const first=old[i]?.source===source&&old[i].name===name?old[i]:null;
  const type=source.includes('本机')||source.includes('ps4-draft')?'本机保存':source.endsWith('.json')&&!source.includes('/')?'动画选帧':'项目留存';
  return {name,source,type,replay:replay(i),marked:overlay?image('poses/'+overlay):null,file:image('poses/'+file),prev:first?image('pre-audit/'+first.file):null,
    prevCount:first?.full.pairs,n:full.pairs,g:short(full.groups),...counts(full)};
});
const clips=[];
for(const row of anim.results) {
  const external=row.file==='external.json';
  const frames=timeline.results.filter(o=>external?!anim.results.some(r=>r.file===o.file):row.file===o.file);
  assert.equal(frames.length,row.count,row.file);
  const id=frames[0].file;
  let fixed=0,added=0;
  const list=frames.map(({frame,full,image:src})=>{
    const oldFrame=before.find(r=>r.file===id&&r.frame===frame);
    const prevCount=oldFrame?.full.pairs;
    if(prevCount&&!full.pairs) fixed++;
    if(prevCount===0&&full.pairs) added++;
    if(full.pairs)assert.ok(src,'Missing image '+id+' #'+frame);
    return {n:full.pairs,prevCount,f:frame,step:+row.rows[frame].maxMm.toFixed(2),g:short(full.groups),
      file:src?image((ordered.has(id)?currentDir+'/':'timeline/')+src):null,...counts(full)};
  });
  clips.push({name:id.replace(/\.json$/,''),list,fixed,added,count:list.filter(f=>f.n).length,old:list.filter(f=>f.prevCount).length,...sumPairs(list)});
}
const totals={ordered:[...ordered],hits:clips.reduce((n,c)=>n+c.count,0),n:timeline.frames,unique:timeline.unique,old:before.filter(o=>o.full.pairs).length,
  fixed:clips.reduce((n,c)=>n+c.fixed,0),added:clips.reduce((n,c)=>n+c.added,0),
  angle:Math.max(...anim.results.flatMap(r=>r.rows.map(o=>Math.max(o.inputErrorRad,o.outputErrorRad))))*180/Math.PI,
  drift:Math.max(timeline.resetMm,poses.resetMm,...anim.results.map(r=>r.restDriftMm)),skin:timeline.skin,
  model:timeline.sha256,...sumPairs(clips)};
const missing=fs.existsSync('out/next02-audit/repo-gaps.json')?json('out/next02-audit/repo-gaps.json').incomplete:[];
const data=JSON.stringify({clips,cards,images,totals,missing,body,prior}).replace(/</g,'\\u003c');
function app({clips,cards,images,totals:t,missing,body,prior}){
  const $=id=>document.getElementById(id);
  const text=(id,v)=>$(id).textContent=v;
  const el=(tag,value,cls)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(value!=null)x.textContent=value;return x;};
  const segmented=body==='next4';
  const pairText=c=>'原始相交 '+c.rawPairs.toLocaleString('zh-CN')+' 对，其中球头接口 '+c.socketPairs.toLocaleString('zh-CN')+' 对，剩余 '+c.pairs.toLocaleString('zh-CN')+' 对。';
  text('total',t.n.toLocaleString('zh-CN'));
  text('clear',(t.n-t.hits).toLocaleString('zh-CN'));
  text('hits',t.hits.toLocaleString('zh-CN'));
  text('methods','每帧回读网页渲染，检查原骨架、关节与网格。几何初筛合并相同的位置和旋转，共 '+t.unique+' 组输入。每组检查 '+t.skin.vertices.toLocaleString()+' 个顶点、'+t.skin.triangles.toLocaleString()+' 个三角面。最大关节偏差 '+t.angle.toFixed(6)+'°，复位偏差 '+t.drift.toFixed(5)+' mm。');
  if(t.ordered.length)$('methods').textContent+=' 其中 '+t.ordered.join('、')+' 的肩部辅助骨依赖播放顺序，两版都从第 0 帧连续重测，以连续回放结果为准。';
  const steps=clips.filter(c=>c.list.length>1).flatMap(c=>c.list.map(r=>({name:c.name,frame:r.f,step:r.step}))).sort((a,b)=>b.step-a.step);
  if(steps.length)text('step','相邻帧的弹性层最大变化出现在 '+steps[0].name+' 第 '+steps[0].frame+' 帧，约 '+steps[0].step+' mm。这是绑定空间的顶点变化，不代表画面上的实际移动距离。');
  text('gaps',missing.length?'仍缺完整原码的记录有 '+missing.map(m=>m.name).join('、')+'。未找到的库、已删除或无法读取的草稿不计入。':'');
  text('hash','GLB SHA-256　'+t.model);
  text('change',t.old?prior+' 有 '+t.old+' 帧相交。复测消除 '+t.fixed+' 帧，新增 '+t.added+' 帧，仍检出 '+t.hits+' 帧。':'复测仍检出 '+t.hits+' 帧相交。');
  if(segmented) {
    text('change','Next 03 检出相交 '+t.old+' 帧，Next 04 扣除接口后检出 '+t.hits+' 帧。其中 '+t.fixed+' 帧仅在旧版检出，'+t.added+' 帧仅在新版检出。');
    text('pair-count','全片逐帧累计，'+pairText(t));
    const {radiusMm,midlineMm}=t.skin.joint;
    text('socket-method','Next 03 使用连续皮肤，按旧版规则排除静立时已有的相交面对。Next 04 分开统计球头嵌入骨盆的交线。只有腿侧整片三角面属于标记的接口、骨盆侧三角面静立时的中心距同侧髋关节不超过 '+radiusMm+' 毫米、交线两端在当前姿势也都落在该范围且越过身体中线不超过 '+midlineMm+' 毫米，才计入接口。其余相交全部计入剩余对数，含静立时已存在的相交。');
  }
  const saved=cards.filter(c=>c.type!=='动画选帧');
  text('personal',saved.length);
  text('user-summary','按来源共有 '+saved.length+' 条记录，'+(segmented?'扣除接口后，':'')+'其中 '+saved.filter(c=>!c.n).length+' 条未检出相交。');
  const primary=clips.find(c=>c.name==='flare-arm8legs-v3r3')||clips[0];
  const badge=n=>el('b',segmented?'剩余 '+n+' 对':n?n+' 对':'无相交',n?'warn':'ok');
  const photo=(file,label)=>{
    const d=el('figure'); const x=el('img');x.src=images[file];x.alt=label;x.loading='lazy';d.append(x,el('figcaption',label));return d;
  };
  function show(c,name){
    text('title',name);text('source',c.source||'');
    $('open').hidden=!c.replay;
    if(c.replay) $('open').href='http://127.0.0.1:8989/?body='+body+'&inspect=1&clean=1&anim=base-tpose#p='+encodeURIComponent(c.replay);
    else $('open').removeAttribute('href');
    const box=$('photos');box.replaceChildren();
    if(c.prev)box.append(photo(c.prev,prior+' · '+c.prevCount+' 对'));
    if(c.file)box.append(photo(c.file,'复测 · '+c.n+' 对'));
    if(c.marked)box.append(photo(c.marked,'红色标出相交位置，含背面'));
    if(!c.file)box.append(el('p','这一帧没有保存截图，逐帧几何数据见下方。'));
    const area=$('detail');area.replaceChildren();
    if(segmented)area.append(el('div',pairText(c)));
    if(c.prevCount!=null&&!c.prev)area.append(el('p',prior+' '+c.prevCount+' 对，复测 '+c.n+' 对。'));
    if(c.step!=null)area.append(el('p','弹性层相对上一帧的最大顶点位移变化为 '+c.step+' mm。此项不包含骨骼运动。'));
    for(const [part,n,mm] of c.g)area.append(el('div',part+'　'+n+' 对　交线总长 '+mm.toFixed(1)+' mm'));
    if(!c.n)area.append(el('p',segmented?'扣除球头接口后，未检出其他严格相交的非相邻三角面。':'没有检测到严格相交的非相邻三角面。'));
    $('modal').showModal();
  }
  function refresh(){
    const type=$('type').value,keyword=$('keyword').value.toLowerCase();
    const rows=cards.filter(c=>(!type||c.type===type)&&(!$('issue').checked||c.n)&&c.name.toLowerCase().includes(keyword));
    text('counter',rows.length+' 条 · '+rows.filter(c=>c.n).length+' 条有相交');
    $('cards').replaceChildren();
    for(const c of rows){
      const b=el('button',null,'card');b.append(photo(c.marked||c.file,c.name),badge(c.n),el('small',c.type));
      b.onclick=()=>show(c,c.name);$('cards').append(b);
    }
  }
  ['type','issue','keyword'].forEach(k=>$(k).oninput=refresh);refresh();
  function choose(clip) {
    text('current',clip.name);
    text('summary',segmented?clip.list.length+' 帧，Next 03 检出 '+clip.old+' 帧，Next 04 扣除接口后检出 '+clip.count+' 帧。'+pairText(clip):
      clip.list.length+' 帧中 '+clip.count+' 帧相交'+(t.old?'　'+prior+' '+clip.old+' 帧，消除 '+clip.fixed+' 帧，新增 '+clip.added+' 帧':''));
    $('strip').replaceChildren();$('thumbs').replaceChildren();
    for(const c of clip.list){
      const title=clip.name+'  #'+c.f;
      const slot=el('button',null,'slot '+(c.n?(c.prevCount===0?'new':'red'):c.prevCount?'fixed':''));
      slot.title='#'+c.f+' · '+(segmented?pairText(c):c.n+' 对');slot.setAttribute('aria-label',slot.title);
      slot.onclick=()=>show(c,title);$('strip').append(slot);
      if(!c.file||($('hitsOnly').checked&&!c.n))continue;
      const b=el('button',null,'card');b.append(photo(c.file,'#'+c.f+'　'+(c.g[0]?.[0]||'')),badge(c.n));
      b.onclick=()=>show(c,title);$('thumbs').append(b);
    }
    for(const b of $('clips').children)b.classList.toggle('active',b.dataset.id===clip.name);
    $('hitsOnly').oninput=()=>choose(clip);
  }
  for(const c of clips){
    const b=el('button');b.dataset.id=c.name;
    b.append(el('span',c.name),el('b',c.count+' / '+c.list.length,c.count?'warn':'ok'));
    b.onclick=()=>choose(c);$('clips').append(b);
  }
  choose(primary);
  $('close').onclick=()=>$('modal').close();
}
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · 动作复测</title><style>
*{box-sizing:border-box}body{background:#f6f5ef;color:#193330;margin:0;font:15px/1.6 system-ui,"Microsoft YaHei UI",sans-serif}
main{margin:auto;max-width:1260px;padding:28px 35px}header,nav,.row{display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap}
h1,h2,h3,p,figure{margin:0}h1{font-size:32px}h2{font-size:23px}h3{font-size:18px}p,small{color:#516461}article{padding:25px 0;border-top:1px solid #b9c9c3}
strong{color:#097469;letter-spacing:2px;font-size:13px}a{color:#07695e;text-underline-offset:4px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:22px 0 16px}.stats div{padding:16px 21px;background:#fff;border-radius:12px}
em{display:block;font:600 37px/1.35 system-ui;color:#125850}em#hits{color:#a1432e}
button,input,select{font:inherit;color:inherit;border:1px solid #c9d6d0;border-radius:8px;background:white;padding:6px 11px}button{cursor:pointer}
button:hover,button:focus-visible{outline:2px solid #127668}label{display:flex;align-items:center;gap:4px}input{accent-color:#125850}
.row{justify-content:start;margin:14px 0}.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(182px,1fr));gap:13px}
.card{overflow:hidden;padding:0 0 10px;text-align:left;box-shadow:0 2px 5px #093a2a05}.card img{display:block;width:100%;aspect-ratio:1}
.card figcaption{font-size:14px;padding:8px 10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.card b{margin:0 10px}
b{display:inline-block;border-radius:5px;padding:2px 7px;font-size:13px;white-space:nowrap}.warn{background:#fce6da;color:#9a361e}.ok{background:#dcf2eb;color:#016050}
#cards{max-height:720px;overflow:auto;padding:3px}.board{display:grid;grid-template-columns:310px 1fr;gap:22px;margin:16px 0}.board section{min-width:0}
#clips{max-height:695px;overflow:auto;padding:3px}#clips button{width:100%;display:flex;align-items:center;justify-content:space-between;padding:8px 10px;margin-bottom:5px;font-size:14px}
#clips .active{background:#154c45;color:white}#strip{display:grid;grid-template-columns:repeat(auto-fit,minmax(8px,1fr));gap:2px;margin:15px 0}
.slot{background:#c4d2cd;border:0;border-radius:2px;padding:0;height:16px}.red{background:#c95539}.fixed{background:#0c8774}.new{background:#c17806}
#thumbs{max-height:536px;overflow:auto;padding:3px}dialog{width:min(1010px,94vw);background:#fbfaf6;border:0;border-radius:16px;padding:19px;color:inherit}dialog::backdrop{background:#112f2dcc}
#photos{display:flex;justify-content:center;gap:14px;margin:12px 0}#photos figure{min-width:0}#photos img{display:block;width:100%;max-width:470px}#detail{font-size:14px}#hash{overflow-wrap:anywhere}footer{margin-top:20px}#change{margin-bottom:18px}
@media(max-width:850px){main{padding:17px}.stats{grid-template-columns:1fr 1fr}.board{grid-template-columns:1fr}#clips{max-height:190px}.cards{grid-template-columns:1fr 1fr}.card{min-width:0}.stats div{padding:10px}h1{font-size:26px}}
</style><main><header><div><strong>POSE STUDIO　/　${title.toUpperCase()}</strong><h1>人体动作复测</h1></div><nav><a href="#play">逐帧结果</a><a href="#saved">保存的姿势</a><a href="#scope">检查范围</a></nav></header>
<section class="stats"><div><em id="total"></em>回放总帧数</div><div><em id="clear"></em>${segmented?'扣除接口后无相交的帧':'未检出相交的帧'}</div><div><em id="hits"></em>${segmented?'扣除接口后仍相交的帧':'检出相交的帧'}</div><div><em id="personal"></em>项目及本机记录</div></section>
${segmented?'<p><strong>两版的统计口径不同</strong>　Next 04 允许腿根球头嵌入同侧骨盆，帧数、标记与相交筛选只统计扣除设计接口后剩余的相交。Next 03 使用连续皮肤。两版的原始面对数不可直接比较。</p><p id="pair-count"></p>':''}
<p id="change"></p>
<article id="play"><h2>动画与底姿</h2><p>左侧为相交帧数与总帧数。点色块查看部位和帧号，从第 0 帧起。${segmented?'红色为两版都检出，金色仅新版检出，绿色仅旧版检出，灰色两版都没检出。':'红色仍相交，金色新增，绿色已消除，灰色两次都没检出。'}</p>
<div class="board"><aside id="clips"></aside><section><h3 id="current"></h3><p id="summary"></p><div id="strip"></div><div class="row"><label><input type="checkbox" id="hitsOnly">只看相交帧</label><small>保留了全部相交帧截图及部分正常帧。</small></div><div class="cards" id="thumbs"></div></section></div></article>
<article id="saved"><h2>保存的姿势与重点帧</h2><p id="user-summary"></p><p>点击缩略图查看前后对照。红点是每对相交面的交线中点，含被遮挡部分。项目、本机库与历史版本逐条列出，重复保存也保留。动画选帧按照姿势码的精度回放，逐帧统计使用原数据。</p>
<div class="row"><select id="type" aria-label="来源"><option value="">所有来源</option><option>项目留存</option><option>本机保存</option><option>动画选帧</option></select>
<input id="keyword" placeholder="搜索动作名" aria-label="搜索动作名"><label><input type="checkbox" id="issue">只看相交</label><small id="counter"></small></div><div id="cards" class="cards"></div></article>
<article id="scope"><h2>怎样读这组结果</h2><p id="methods"></p>${segmented?'<p id="socket-method"></p>':''}<p>相交数是互相穿过的非相邻三角面对数。一处褶皱可能涉及多对，交线长度也不等于穿入深度。接触、共面、共享顶点和完全包在内部的封闭部分可能不计入。区域按静止网格近似标注，边界需结合截图检查。</p>
<p>检查针对未被服装遮挡的人体。没有用限位裁剪关节。播放通过不保证形态美观，也不能证明人体生理或受力准确。历史版本有相同关键帧，帧数不能当作独立动作数。</p>
<p id="step"></p><p id="gaps"></p><footer><small id="hash"></small></footer></article></main>
<dialog id="modal"><header><h3 id="title"></h3><a id="open" target="_blank" rel="noreferrer noopener" hidden>在本机 3D 中查看 ↗</a><button id="close">关闭</button></header><small id="source"></small><div id="photos"></div><div id="detail"></div></dialog>
<script>(${app.toString()})(${data})</script></html>`;
fs.writeFileSync(at('motion-review.html'),html);
fs.writeFileSync(at('motion-summary.json'),JSON.stringify({totals,clips:clips.map(({list,...c})=>({...c,frames:list.length})),cards:cards.map(({file,prev,replay,...c})=>c)},null,2));
console.log('Motion report',totals);
