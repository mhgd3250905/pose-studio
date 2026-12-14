// Fetch exposes decoded bytes. With br/gzip the HTTP Content-Length instead
// describes compressed bytes. Both PSB1 and raw GLB carry the original length
// at byte 8 of the embedded GLB header, even when split across chunks.
async function readModel(response,progress) {
  if (!response.ok) throw Object.assign(Error('HTTP '+response.status),{status:response.status});
  if (!response.body?.pipeThrough || !globalThis.TransformStream) return response.arrayBuffer();
  let prefix=new Uint8Array(12),start,received=0,total=0,last=-1;
  const stream=response.body.pipeThrough(new TransformStream({
    transform(chunk,controller) {
      const before=received;
      received+=chunk.byteLength;
      if (start===undefined && received>=8) {
        prefix.set(chunk.subarray(0,8-before),before);
        const view=new DataView(prefix.buffer);
        start=view.getUint32(0)===0x50534231?40+12*view.getUint32(4,true):0;
        // Ignore invalid offsets here. The decoder validates the actual file.
        if (start>65536) start=Infinity;
        if (start && Number.isFinite(start)) prefix=new Uint8Array(start+12);
      }
      if (!total && before<prefix.length) {
        prefix.set(chunk.subarray(0,prefix.length-before),before);
        if (received>=start+12) {
          const header=new DataView(prefix.buffer,start);
          if (header.getUint32(0)===0x676c5446) total=start+header.getUint32(8,true);
        }
      }
      if (total && received<=total) {
        const percent=Math.floor(received*100/total);
        if (percent!==last && percent<100) {
          last=percent;
          progress(percent);
        }
      }
      controller.enqueue(chunk);
    }
  }));
  return new Response(stream).arrayBuffer();
}

// One controller for the initial load. Subsequent wardrobe changes keep
// their existing UI and never reopen the startup panel.
export function startLoading() {
  if (window.__studioLoad) return window.__studioLoad;
  const el=id=>document.getElementById(id);
  const panel=el('studioBoot'),editor=window.__STUDIO_ONLINE__;
  const label=el('bootLabel'),meter=el('bootProgress'),number=el('bootPercent'),detail=el('bootDetail');
  const t=(zh,en)=>document.documentElement.lang==='en'?en:zh;
  let phase='model',percent,items,done=0,failed=false,closed=false,modelReady=false;
  const states={
    model:['正在读取人体模型','Loading body model'],
    verify:['正在校验人体模型','Verifying body model'],
    outfit:['正在载入服装','Loading outfit'],
    scene:['正在准备三维场景','Preparing 3D scene'],
    project:['正在恢复工程','Restoring project'],
    editor:['正在准备工作台','Preparing the editor'],
    import:['正在打开导入工具','Opening import tools'],
    error:['加载失败，请检查网络后重试。','Loading failed. Check your connection and retry.'],
    limit:['服务暂时不可用，请稍后重试。','Service unavailable. Try again later.'],
    invalid:['人体模型校验失败，请刷新重试。','Model verification failed. Reload to retry.'],
  };
  function draw() {
    if (closed || !panel?.isConnected) return;
    const title=t(...states[phase]);
    if (label.textContent!==title) label.textContent=title;
    const show=phase==='model' && percent!==undefined;
    number.textContent=show?percent+'%':'';
    meter.hidden=failed || (phase!=='model' && phase!=='outfit');
    if (show) meter.value=percent;
    else if (phase==='outfit' && items) {
      meter.max=items;
      meter.value=done;
    } else meter.removeAttribute('value');
    const info=failed?'':items && ['model','outfit','verify'].includes(phase)
      ? t('服装已载入 '+done+' / '+items,'Outfit pieces loaded: '+done+' / '+items)
      : phase==='model'?t('首次打开需要一些时间','First load may take a moment'):'';
    if (detail.textContent!==info) detail.textContent=info;
    if (editor) {
      el('bootBack').textContent=t('返回工作室','Back to My Studio');
      const button=el('bootLanguage');
      button.textContent=t('English','中文');
      button.lang=t('en','zh-CN');
      el('bootRetry').textContent=t('重试','Retry');
      el('bootRetry').hidden=!failed;
    }
  }
  if (editor && panel) {
    el('bootLanguage').onclick=()=>{
      const language=el('language');
      if (language) { language.click(); return; }
      const lang=t('en','zh');
      document.documentElement.lang=lang==='en'?'en':'zh-CN';
      const secure=location.protocol==='https:';
      document.cookie=(secure?'__Host-':'')+'studio_lang='+lang+'; Path=/; Max-Age=31536000; SameSite=Lax'+(secure?'; Secure':'');
      const url=new URL(location.href);
      if (url.searchParams.has('lang')) {
        url.searchParams.delete('lang');
        history.replaceState(history.state,'',url);
      }
      document.title=t('Pose Studio V4 · 创作工作台','Pose Studio V4 · Editor');
      draw();
    };
  }
  const controller=window.__studioLoad={
    translate:draw,
    stage(next) { if (!closed && !failed) { phase=next; draw(); } },
    outfit(count) {
      items=count;
      if (modelReady) controller.stage(items?'outfit':'scene');
      else draw();
    },
    piece() {
      done++;
      if (modelReady && done===items) controller.stage('scene');
      else draw();
    },
    fail(error) {
      if (closed || failed) return;
      failed=true;
      phase=error?.status===503?'limit':error?.message?.includes('人体模型校验失败')?'invalid':'error';
      draw();
    },
    finish() {
      closed=true;
      panel?.close?.();
      panel?.remove();
      delete window.__studioLoad;
    },
    async read(request) {
      const bytes=await readModel(await request,n=>{percent=n;draw();});
      controller.stage('verify');
      const glb=await restoreBody(bytes);
      modelReady=true;
      controller.stage(items>done?'outfit':'scene');
      return glb;
    }
  };
  draw();
  if (editor?.bodyRequest) {
    controller.body=controller.read(editor.bodyRequest);
    delete editor.bodyRequest;
    controller.body.catch(error=>controller.fail(error));
  }
  return controller;
}

// Shared with garments. Identity responses carry the original GLB.
export async function restoreBody(buffer, garment=false) {
  const bytes=new Uint8Array(buffer), header=new DataView(buffer);
  const fail=()=>{ throw Error(garment?'服装模型校验失败，请重试':'人体模型校验失败，请刷新重试'); };
  if (bytes.length<12) fail();
  if (header.getUint32(0)===0x676c5446 && header.getUint32(8,true)===bytes.length) return buffer;
  if (bytes.length<40 || header.getUint32(0)!==0x50534231) fail(); // PSB1
  const blocks=header.getUint32(4,true), start=40+12*blocks;
  if (start+12>bytes.length) fail();
  const glb=bytes.slice(start);
  let end=0;
  for (let i=0;i<blocks;i++) {
    const offset=header.getUint32(40+i*12,true);
    const size=header.getUint32(44+i*12,true);
    const stride=header.getUint32(48+i*12,true);
    if (offset<end || !size || !stride || stride>64 || size%stride || offset+size>glb.length) fail();
    end=offset+size;
    let src=start+offset;
    for (let column=0;column<stride;column++) {
      let value=0;
      for (let pos=offset+column;pos<end;pos+=stride) {
        value=(value+bytes[src++])&255;
        glb[pos]=value;
      }
    }
  }
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',glb));
  if (!digest.every((value,i)=>value===bytes[8+i])) fail();
  return glb.buffer;
}
