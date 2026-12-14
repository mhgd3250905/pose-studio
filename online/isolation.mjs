import { readFileSync } from 'node:fs';

// Check what the kernel actually applied. The application never writes to cgroups.
export function checkCnLimits(read) {
  const group='/system.slice/pose-studio-cn.service';
  const status=read('/proc/self/status');
  if (read('/proc/self/cgroup').trim()!=='0::'+group ||
      !/^Uid:\s+[1-9]\d*\s+[1-9]\d*\s+[1-9]\d*\s+[1-9]\d*$/m.test(status) ||
      !/^NoNewPrivs:\s+1$/m.test(status) || !/^CapEff:\s+0+$/m.test(status))
    throw Error('需要独立的非特权服务');
  const value=file=>read('/sys/fs/cgroup'+group+'/'+file).trim();
  const positive=x=>/^\d+$/.test(x) && Number.isSafeInteger(Number(x)) && Number(x)>0;
  const cpu=value('cpu.max').split(/\s+/);
  if (cpu.length!==2 || !cpu.every(positive) || Number(cpu[0])>Number(cpu[1])/2)
    throw Error('CPU 上限无效');
  for (const [file,limit] of [['memory.high',384*1024**2],['memory.max',512*1024**2],['pids.max',48]]) {
    const n=value(file);
    if (!positive(n) || Number(n)>limit) throw Error('资源上限无效 '+file);
  }
  if (value('memory.swap.max')!=='0') throw Error('未禁用服务交换空间');
}

export function requireCnIsolation() {
  try {
    checkCnLimits(file=>readFileSync(file,'utf8'));
  } catch {
    throw Error('上海站主试用需要已生效的独立 CPU、内存、交换空间及任务限制，拒绝启动');
  }
}
