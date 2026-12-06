// 站点自带动作（anim/*.json）逐帧顺序播放时的总扭转 θ（W-A：前臂扭转 φ 并进手）与 r2 θ 对比：展开后最大 |θ|、回落（>270°）次数、单步最大变化。node tools/wa-animcheck.mjs
import fs from 'node:fs'; import * as T from 'three';
import { loadModel } from '../lib/rig.mjs';
const M = await loadModel('site/model/coach-v6j.glb'); const LIM = 1.5 * Math.PI, SEEK = Math.PI / 2;
const tw = (q, a) => { q = q.clone().normalize(); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); return 2 * Math.atan2(q.x * a.x + q.y * a.y + q.z * a.z, q.w); };
for (const f of fs.readdirSync('site/anim').filter(f => f.endsWith('.json')).sort()) { const d = JSON.parse(fs.readFileSync('site/anim/' + f, 'utf8')); if (!d.frames) continue; const out = [];
  for (const s of ['left', 'right']) { const a = M.restW[s + 'Hand'].clone().sub(M.restW[s + 'Forearm']).normalize(), ah = new T.Vector3(a.x, 0, a.z).normalize();
    for (const wa of [false, true]) { let prev = null, mx = 0, wraps = 0, seeks = 0, step = 0, mphi = 0;
      for (const fr of [...d.frames, ...d.frames]) { const qh = new T.Quaternion(...(fr.q[s + 'Hand'] || [0, 0, 0, 1])), qf = new T.Quaternion(...(fr.q[s + 'Forearm'] || [0, 0, 0, 1])); let q = qh;
        if (wa) { const phi = tw(qf, ah); mphi = Math.max(mphi, Math.abs(phi)); q = new T.Quaternion().setFromAxisAngle(ah, phi).multiply(qh); }
        const raw = tw(q, a); let th = raw;
        if (prev != null) { while (th - prev > Math.PI) th -= 2 * Math.PI; while (th - prev < -Math.PI) th += 2 * Math.PI; if (Math.abs(th - prev) > SEEK) { th = raw; seeks++; } else if (Math.abs(th) > LIM) { th = raw; wraps++; } step = Math.max(step, Math.abs(th - prev)); }
        prev = th; mx = Math.max(mx, Math.abs(th)); }
      out.push(`${s[0]}${wa ? ' W-A' : ' r2 '} |θ|max ${(mx * 180 / Math.PI).toFixed(0)}° 步max ${(step * 180 / Math.PI).toFixed(0)}° wraps ${wraps} seeks ${seeks}${wa ? ' |φ|max ' + (mphi * 180 / Math.PI).toFixed(0) + '°' : ''}`); } }
  console.log(f, d.frames.length + '帧（循环播 2 遍）', out.join(' ｜ ')); }
