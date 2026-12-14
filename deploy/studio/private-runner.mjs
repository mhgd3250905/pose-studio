// The operator controls the release and the independently checked traffic baseline.
// Only the service's private state directory is writable. No automatic migrations.
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkId, verifyRelease } from './verify.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const [mode,id]=process.argv.slice(2);
if (!['setup','start','probe'].includes(mode)) throw Error('Unknown pilot command');
checkId(id);
const pkg=join(root,'out/studio-releases',id);
verifyRelease(pkg,id);
const moduleOf=name=>import(pathToFileURL(join(pkg,'online',name+'.mjs')));
const {requireCnIsolation}=await moduleOf('isolation');
requireCnIsolation();
const {hostGuard}=await moduleOf('traffic');
const baseline=JSON.parse(readFileSync(join(root,'cn.traffic.json'),'utf8'));
const guard=hostGuard({region:'cn',baseline});
guard.check(0);
const now=Date.now();
// This window is intentionally shorter than the provider cycle. Check a 2x
// margin against sustained 3 Mbps egress through reset, not just Studio traffic.
if (baseline.resetAt<=now || baseline.usedBytes+
    (baseline.resetAt-baseline.measuredAt)*750 >= 190e9) throw Error('当期整机余量不足，暂停服务');
if (mode==='probe') {
  if (process.env.RUNTIME_DIRECTORY!=='/run/pose-studio-cn-check' || process.env.STATE_DIRECTORY)
    throw Error('Expected a disposable runtime directory');
  const {studioServer}=await moduleOf('server');
  const dir=process.env.RUNTIME_DIRECTORY;
  const app=studioServer({region:'cn',filename:join(dir,'sample.sqlite'),guard,cnTunnel:true});
  const password=randomUUID();
  await app.auth.seedAdmin('trial@example.test',password);
  writeFileSync(join(dir,'test-login'),password,{mode:0o600,flag:'wx'});
  await app.listen(8971);
} else {
  if (process.env.STATE_DIRECTORY!=='/var/lib/pose-studio-cn') throw Error('Expected private service storage');
  const dir=join(process.env.STATE_DIRECTORY,'owner');
  if (!existsSync(dir)) mkdirSync(dir,{mode:0o700});
  if (!lstatSync(dir).isDirectory()) throw Error('Invalid owner directory');
  const {local}=await moduleOf('local');
  if (mode==='setup') {
    console.log('上海私有工作室 · 首次设置。请用英文键盘，邮箱和密码均不会回显。');
    console.log(await local(['init','cn'],dir));
  } else {
    const target=join(dir,'cn.traffic.json');
    if (!existsSync(target)) writeFileSync(target,JSON.stringify(baseline),{mode:0o600,flag:'wx'});
    if (!lstatSync(target).isFile() || JSON.stringify(JSON.parse(readFileSync(target)))!==JSON.stringify(baseline))
      throw Error('需要人工复核流量基线');
    await local(['start-cn-tunnel','cn'],dir);
  }
}
