import { readFileSync } from 'node:fs';

// Conservative decimal units. No provider requests and no changes to the NIC.
const stopAt = { cn: 160e9, global: 409.6e9 };
const day = 86400000;

// One queue per region, shared across connections. An idle period earns no
// burst credit. Keep the whole buffer charged until it is actually released.
export function downloadQueue(region,checkActive) {
  const interval=25, quantum=region==='cn'?3125:12500;
  const waiting=new Map();
  let held=0, timer, nextCheck=0;
  function release(res) {
    const item=waiting.get(res);
    if (!item) return;
    waiting.delete(res);
    held-=item.body.length;
  }
  function tick() {
    // Stop queued downloads when the baseline expires or another service uses
    // the remaining allowance. A committed write never waits in this queue.
    if (checkActive && Date.now()>=nextCheck) {
      nextCheck=Date.now()+1000;
      try { checkActive(); }
      catch {
        for (const res of waiting.keys()) { release(res); res.destroy(); }
        timer=undefined;
        nextCheck=0;
        return;
      }
    }
    let budget=quantum;
    for (const [res,item] of waiting) {
      if (res.destroyed) { release(res); continue; }
      if (res.writableNeedDrain) continue;
      const end=Math.min(item.body.length,item.offset+budget);
      const chunk=item.body.subarray(item.offset,end);
      budget-=chunk.length;
      if (end===item.body.length) {
        release(res);
        res.end(chunk);
      } else {
        item.offset=end;
        waiting.delete(res);
        waiting.set(res,item);
        res.write(chunk);
      }
      if (!budget) break;
    }
    timer=waiting.size ? setTimeout(tick,interval) : undefined;
  }
  return {
    check(size) {
      if (waiting.size>=160 || held+size>16*1024**2)
        throw Object.assign(Error('请求太频繁，请稍后重试'),{status:429});
    },
    send(res,body) {
      held+=body.length;
      waiting.set(res,{body,offset:0});
      res.once('close',()=>release(res));
      timer??=setTimeout(tick,interval);
    },
  };
}
const valid = n => Number.isSafeInteger(n) && n>=0;
const deviceName = s => typeof s==='string' && s!=='lo' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}$/.test(s);
function pause() {
  throw Object.assign(Error('整机流量保护已暂停工作室，请保留本机草稿'),{status:503});
}

function linuxStats(device) {
  if (!deviceName(device)) pause();
  const file = path => readFileSync(path,'utf8').trim();
  const counter = path => {
    const value=file('/sys/class/net/'+device+'/'+path);
    if (!/^\d+$/.test(value)) pause();
    return Number(value);
  };
  return {boot:file('/proc/sys/kernel/random/boot_id'),index:counter('ifindex'),tx:counter('statistics/tx_bytes')};
}

export function hostGuard({region,baseline,read=linuxStats,now=Date.now}) {
  const {device,boot,index,tx,usedBytes,measuredAt,resetAt}=baseline??{};
  if (!Object.hasOwn(stopAt,region) || baseline?.region!==region || !deviceName(device) ||
      typeof boot!=='string' || !boot.trim() || !valid(index) || !index ||
      ![tx,usedBytes,measuredAt,resetAt].every(valid) || resetAt<=measuredAt || resetAt-measuredAt>32*day) pause();
  let previous=tx, lastTime=measuredAt, estimate=usedBytes, invalid=false;
  return {
    region,
    check(bytes) {
      if (invalid || !valid(bytes)) pause();
      const time=now();
      if (!valid(time) || time<lastTime || time>=resetAt || time-measuredAt>=day) pause();
      lastTime=time;
      let sample;
      try { sample=read(device); } catch { pause(); }
      if (sample?.boot!==boot || sample.index!==index || !valid(sample.tx) || sample.tx<previous) {
        invalid=true;
        pause();
      }
      previous=sample.tx;
      // Count admitted payloads immediately, but don't add them again once the
      // kernel reports the same traffic. Never let delayed readings refund bytes.
      estimate=Math.max(estimate,usedBytes+(previous-tx));
      if (estimate+bytes>=stopAt[region]) pause();
    },
    spend(bytes) { estimate+=bytes; },
  };
}

export function capture(region,device,usedGB,reset,read=linuxStats,now=Date.now) {
  if (!deviceName(device) || !/^\d+$/.test(usedGB) || !/(Z|[+-]\d\d:\d\d)$/.test(reset)) pause();
  const measuredAt=now();
  const baseline={region,device,...read(device),usedBytes:Number(usedGB)*1e9,measuredAt,resetAt:Date.parse(reset)};
  hostGuard({region,baseline,read,now}).check(0);
  return baseline;
}

if (import.meta.main) {
  try {
    if (process.argv.length!==6) pause();
    console.log(JSON.stringify(capture(...process.argv.slice(2))));
  } catch {
    console.error('无法生成基线，请检查区域、网卡、已用流量、重置时间和套餐余量。用法 node online/traffic.mjs <cn|global> <网卡> <已用GB向上取整> <含时区的重置时间>');
    process.exitCode=1;
  }
}
