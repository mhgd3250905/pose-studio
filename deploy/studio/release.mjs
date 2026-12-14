import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { directory, regular, checkId, verifyRelease } from './verify.mjs';
import { previewRoute } from './routes.mjs';

const root=fileURLToPath(new URL('../../out/',import.meta.url));
const exists=path=>lstatSync(path,{throwIfNoEntry:false});
const validate=id=>{ if (id!=='off') checkId(id); };

export function controller(region,out=root) {
  if (!['cn','global'].includes(region)) throw Error('Invalid region');
  const control=join(directory(out),'studio-control');
  const state=join(control,region+'.json');
  function show() {
    if (exists(control)) directory(control);
    if (!exists(state)) return {region,current:'off',previous:null};
    const row=JSON.parse(readFileSync(regular(state),'utf8'));
    if (row.region!==region) throw Error('Region mismatch');
    validate(row.current);
    if (row.previous!==null) validate(row.previous);
    return row;
  }
  function verify(id) {
    checkId(id);
    const dir=join(directory(join(out,'studio-releases')),id);
    verifyRelease(dir,id);
    return dir;
  }
  // Call only with the corresponding application stopped. Never rewind data.
  function select(expected,id) {
    validate(expected);
    if (id!==undefined) checkId(id);
    directory(control,true);
    const lock=state+'.lock';
    writeFileSync(lock,String(process.pid),{flag:'wx',mode:0o600});
    try {
      const {current,previous}=show();
      if (current!==expected) throw Error('Current version changed');
      const next=id===undefined ? previous : id;
      if (!next || next===current) throw Error('No different version to select');
      if (next!=='off') verify(next);
      const row={region,current:next,previous:current};
      const temp=state+'.'+randomUUID();
      writeFileSync(temp,JSON.stringify(row)+'\n',{flag:'wx',mode:0o600,flush:true});
      try { renameSync(temp,state); } finally { if (exists(temp)) unlinkSync(temp); }
      return row;
    } finally { unlinkSync(lock); }
  }
  async function load(file,id=show().current) {
    if (!['local','server','regions','traffic'].includes(file)) throw Error('Invalid module');
    if (id==='off') throw Error('Region disabled');
    return import(pathToFileURL(join(verify(id),'online',file+'.mjs')));
  }
  async function plan(id) {
    const {regions}=await load('regions',id);
    const target=regions[region];
    const header='# '+region+' '+show().current+' -> '+id+'\n';
    if (region!=='cn') return header+previewRoute(target);
    const draft=readFileSync(new URL('./cn-preview.caddy',import.meta.url),'utf8');
    if (!draft.includes('https://'+target.host+':18971 {') ||
        !draft.includes('reverse_proxy 127.0.0.1:'+target.port+' {')) throw Error('CN gateway does not match release');
    return header+draft;
  }
  async function serve() {
    const {local}=await load('local');
    const dir=directory(join(directory(join(out,'studio-data')),region));
    // A pre-pilot package will reject this command instead of opening its gallery.
    return local([region==='cn'?'start-cn-pilot':'start-proxy',region],dir);
  }
  return {show,select,load,plan,serve};
}

if (import.meta.main) {
  const [command,region,...args]=process.argv.slice(2);
  const ctl=controller(region);
  if (command==='plan' && args.length===1) console.log(await ctl.plan(args[0]));
  else if (command==='show' && !args.length) console.log(ctl.show());
  else if (command==='activate' && args.length===2) console.log(ctl.select(args[1],args[0]));
  else if (command==='rollback' && args.length===1) console.log(ctl.select(args[0]));
  else if (command==='serve' && !args.length) console.log(await ctl.serve());
  else throw Error('Expected plan REGION ID | show REGION | activate REGION ID EXPECTED | rollback REGION EXPECTED | serve REGION');
}
