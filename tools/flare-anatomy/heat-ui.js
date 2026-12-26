// Injected in the offline player only for --heat.
{
  document.title='Flare · 全身肌群热力图';
  const style=document.createElement('style');
  style.textContent=`
  #legend,aside>div:not(#map){display:none!important}
  aside{padding:24px 28px;overflow-y:auto}
  #map{height:100%;display:flex;flex-direction:column;justify-content:center;gap:clamp(11px,2.1vh,26px)}
  #map h2{font-size:clamp(23px,3vh,36px);margin:7px 0 0}
  .heatrow{display:grid;grid-template-columns:1fr 6.5em 1fr;align-items:center;gap:5px;text-align:center;font-size:clamp(14px,1.92vh,21px);line-height:1.2}
  #bars{display:grid;gap:clamp(10px,1.85vh,21px)}
  .heatrow i{position:relative;height:12px;background:#1b3746;border-radius:3px;overflow:hidden}
  .heatrow i:after{content:'';position:absolute;top:0;left:0;width:var(--w);bottom:0;background:var(--c);border-radius:3px}
  .heatrow i:first-child{transform:scaleX(-1)}
  #sides{border-top:1px solid #2d4b5b;padding-top:18px;font-size:15px;color:#a7c5d2}
  #sides b{font-weight:500;color:#b8d3e2}
  #scale{display:flex;align-items:center;gap:14px;font-size:14px;color:#b2cbd6}
  #scale i{flex:1;height:9px;border-radius:5px;background:linear-gradient(90deg,${heat.palette.join(',')})}
  #warning{color:#a3bfce;font-size:14px;line-height:1.75}
  #stamp{margin-top:16px;color:#b4d1e5;font:16px Consolas}
  @media(min-width:1100px){main{grid-template-columns:1fr 31%}}
  @media(max-height:810px){#bars{gap:9px}.heatrow i{height:9px}#map{gap:12px}aside{padding:12px 22px}#sides{padding-top:9px}}
  @media(max-width:820px){#map{gap:12px}#bars{gap:10px}#stamp{font-size:12px;margin-top:4px}}
  .film header,.film footer,.film #view,.film #hint{display:none}
  .film main{height:100vh;grid-template-columns:1fr 31%}
  .film aside{padding:48px 42px 76px;background:linear-gradient(170deg,#112939,#081a28)}
  .film #map{gap:22px}
  .film #bars{gap:19px}
  .film .heatrow{font-size:20px}
  .film .heatrow i{height:15px}
  .film #sides{font-size:17px}
  .film #scale,.film #warning{font-size:17px}
  .film #stamp{font-size:20px;color:#99dfde}
  .film .eyebrow{font-size:16px}
  .film #stage{height:94vh}
  .film #stage .heading{top:6%;left:5%}
  #byline{display:none}
  .film #byline{display:flex;position:absolute;bottom:0;left:0;right:0;align-items:center;gap:25px;padding:16px 48px 20px;background:#081824;font:14px Arial;color:#97b4c3}
  #progress{position:absolute;top:-4px;left:0;height:4px;background:#6aebd6}
  #byline b{margin-left:auto;color:#aac8d7;font:16px Consolas;letter-spacing:2px}
  `;
  document.head.append(style);
  tabs('layers')[1].textContent='全身热力图';
  tabs('layers')[2].textContent='肌肉着色';
  $('info').querySelectorAll('p')[0].textContent='拖动人物旋转，空格播放或暂停，方向键逐帧查看。脚下圆环标示模型手掌接触，左右按人物自身。色阶和色条仅用于同一部位随时间的对照。';
  $('info').querySelectorAll('p')[1].textContent='17 组肌群分左右着色。支撑侧根据动作手锁平滑过渡，躯干和下肢根据开腿、高摆、回扫等动作阶段人工设计颜色。不同肌群间不可用色阶比较肌力。灰蓝外壳及未着色部位未做评估。';
  $('stage').querySelector('.eyebrow').textContent='全身肌群热力图   /   动作示意';
  $('stage').querySelector('.heading').insertAdjacentHTML('beforeend','<div id="stamp"></div>');
  document.querySelector('aside').insertAdjacentHTML('beforeend',`
  <div id="map">
    <div><div class="eyebrow">FLARE　 /　 支撑阶段</div><h2 id="support"></h2></div>
    <div id="sides" class="heatrow"><b>人物左侧</b><span>肌群</span><b>人物右侧</b></div>
    <div id="bars"></div>
    <div id="scale"><span>较低</span><i></i><span>较高</span></div>
    <div id="warning">颜色示意同一肌群的参与变化。<br>按动作阶段编排，无肌电实测。</div>
  </div>`);
  document.body.insertAdjacentHTML('beforeend','<div id="byline"><i id="progress"></i>BodyParts3D © The Database Center for Life Science　·　CC BY 4.0　/　Human Atlas　·　动作绑定与着色改编<b>POSE STUDIO　/　NEXT 04</b></div>');
  const stops=heat.palette.map(h=>new V(...h.slice(1).match(/../g).map(x=>parseInt(x,16)/255)));
  const rows=heat.regions.slice(0,12).map(([,name])=>{
    const row=document.createElement('div');
    row.className='heatrow';
    row.innerHTML='<i></i><span>'+name+'</span><i></i>';
    $('bars').append(row);
    return row.querySelectorAll('i');
  });
  let estimated=!!heat.estimate;
  if(heat.estimate){
    document.title='Flare · 逆动力学估算与人工编排';
    const heading=$('stage').querySelector('.eyebrow');
    heading.textContent='全身肌群热力图';
    $('stamp').insertAdjacentHTML('afterend','<div class="tabs" id="method"><button class="on">逆动力学估算</button><button>人工编排</button></div>');
    style.textContent+='#method{pointer-events:auto;margin-top:12px;width:fit-content}#method button{font-size:13px}@media(max-width:820px){#method button{padding:4px;font-size:11px}#stamp{display:none}}';
    tabs('method').forEach((b,i)=>b.onclick=()=>{estimated=i===0;select('method',i);render()});
    $('info').querySelectorAll('p')[1].textContent='点击左上方切换同帧的两种热力图。人工版依据动作阶段编排。估算版按分段惯性、重力和受约束的掌底反力计算净力矩，再按近似力臂分配肌群负荷。按同肌群左右合并的全圈参考值着色，不能据颜色比较不同肌群、版本之间的绝对力量。侧栏显示 12 组，模型着色 17 组。';
    $('info').querySelectorAll('p')[2].textContent='接触仅代表位置约束。双撑的左右分力并无唯一解。受力误差或力矩误差较大时，结果仅供观察。色阶不代表肌电、共同收缩或受伤风险。图谱经近似绑定与简化。';
  }
  heatUI=(f,m,lock)=>{
    const track=(estimated?heat.estimate:heat).curve[f],col=common.colours.value;
    if(heat.estimate){
      const flag=heat.estimate.flags[f];
      const note=flag&1?'平衡误差较大':flag&2?'对滤波敏感':flag&4?'双掌分力为估算':'模型相对负荷';
      $('warning').textContent=(estimated?note:'人工阶段示意')+' · 无肌电实测。仅比较同一肌群随时间的变化。';
      $('warning').style.color=estimated&&flag?'#ffca85':'';
    }
    track.forEach((v,i)=>{
      const p=v*(stops.length-1),a=Math.min(stops.length-2,Math.floor(p));
      col[i].lerpVectors(stops[a],stops[a+1],p-a);
    });
    rows.forEach((row,i)=>row.forEach((bar,side)=>{
      const k=1+i+heat.regions.length*side;
      bar.style.setProperty('--w',Math.round(100*track[k])+'%');
      bar.style.setProperty('--c','rgb('+col[k].toArray().map(v=>Math.round(255*v)).join(',')+')');
    }));
    $('support').textContent=lock[0]&&lock[1]?(f<7||f>=156?'背向双手支撑':'正面双手换撑'):lock[0]?'左手支撑':'右手支撑';
    $('progress').style.width=((f+1)/frames.length*100)+'%';
    $('stamp').textContent='F '+String(f).padStart(3,'0')+'　·　'+(document.body.dataset.shot||'');
    if(!document.body.dataset.shot)$('stamp').textContent=heat.estimate?'F '+String(f).padStart(3,'0')+'　'+$('support').textContent:$('support').textContent;
  };
}
