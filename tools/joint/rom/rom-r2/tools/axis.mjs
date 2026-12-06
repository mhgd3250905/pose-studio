// 逐关节逐轴方向核对（页面里）：每个关节每轴 ±25° 单轴摆一次（限位关，其余 T 字），记远端/正面向量的变化，
// 按解剖判据推出「+ 方向是什么动作」，与滑块标签 (+)/(-) 对照；每次截一张小图存 qa/axis/。
// 用法：node tools/axis.mjs <站点> <输出目录> （需 HARNESS 指向 tests/harness.mjs）
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [site, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const H = await import(pathToFileURL(process.env.HARNESS).href);
const PORT = +(process.env.PORT || 8966); const srv = await H.serve(site, PORT); const b = await H.browser();
try {
  const { p, errs } = await H.open(b, `http://127.0.0.1:${PORT}/?clean=1&anim=bboy-stand&rom=0`, { width: 900, height: 700 });
  const res = await p.evaluate(async () => {
    const S = window.__poseStudio, B = S.bones, V = B.pelvis.position.constructor, Qc = B.pelvis.quaternion.constructor;
    const CH = { spineLower: 'spineUpper', spineUpper: 'torso', torso: 'neck', neck: 'head', leftScapula: 'leftForearm', leftUpperArm: 'leftForearm', leftForearm: 'leftHand', leftThigh: 'leftShin', leftShin: 'leftFoot' };
    const TIP = { head: [0, 0.2, 0], leftHand: [0.09, 0, 0], leftFoot: [0, -0.04, 0.12] };
    // 解剖判据（左侧/中轴）：轴 → [证据函数(Δd, front, up, Δtip) > 0 表示 + 转动 = 某动作, 该动作名]
    const RULE = {
      spine: [[r => r.dd[2], '前屈'], [r => r.fr[0], '左转'], [r => -r.dd[0], '右侧屈']],
      neck: [[r => r.dd[2], '低头'], [r => r.fr[0], '左转'], [r => -r.dd[0], '右侧歪']],
      head: [[r => r.dd[2], '点头'], [r => r.fr[0], '左转'], [r => -r.dd[0], '右侧歪']],
      Scapula: [[null, '旋转'], [r => -r.dd[2], '后缩'], [r => r.dd[1], '耸肩']],
      UpperArm: [[r => -r.fr[1], '内旋'], [r => -r.dd[2], '后伸'], [r => r.dd[1], '上举']],
      Forearm: [[r => -r.fr[1], '旋前'], [r => -r.dd[2], '过伸'], [null, '侧偏']],
      Hand: [[r => -r.fr[1], '旋前'], [r => -r.dd[2], '尺偏'], [r => r.dd[1], '背伸']],
      Thigh: [[r => -r.dd[2], '后伸'], [r => r.fr[0], '外旋'], [r => r.dd[0], '外展']],
      Shin: [[r => -r.dd[2], '屈膝'], [r => r.fr[0], '外旋'], [r => r.dd[0], '外翻']],
      Foot: [[r => -r.dd[1], '跖屈'], [r => r.dd[0], '外展'], [r => -r.up[0], '外翻']],
    };
    const kind = id => /^spine|torso/.test(id) ? 'spine' : id === 'neck' ? 'neck' : id === 'head' ? 'head' : id.replace(/^(left|right)/, '');
    const plusWord = lab => { const [a, b2] = lab.split('/'); if (/\(\+\)/.test(lab)) return (/\(\+\)/.test(a) ? a : b2).replace(/\(.\)/g, ''); if (/\(-\)/.test(lab)) return (/\(-\)/.test(a) ? b2 : a)?.replace(/\(.\)/g, '') ?? null; return null; };
    const ids = ['spineLower', 'spineUpper', 'torso', 'neck', 'head', 'leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand', 'leftThigh', 'leftShin', 'leftFoot', 'rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand', 'rightThigh', 'rightShin', 'rightFoot'];
    const rows = [], shots = {};
    const st0 = S.getState(); S.fitView('q34');
    const probe = (id, e) => { const s = JSON.parse(JSON.stringify(st0)); for (const k in s.q) s.q[k] = [0, 0, 0, 1]; s.q[id] = new Qc().setFromEuler(new (B.pelvis.rotation.constructor)(e[0] * Math.PI / 180, e[1] * Math.PI / 180, e[2] * Math.PI / 180, 'XYZ')).toArray(); S.setState(s); B.pelvis.updateWorldMatrix(true, true);
      const right = id.startsWith('right'), lid = right ? 'left' + id.slice(5) : id, ch = CH[lid] ? (right ? 'right' + CH[lid].slice(4) : CH[lid]) : null;
      const pj = new V().setFromMatrixPosition(B[id].matrixWorld); let dp; if (ch) dp = new V().setFromMatrixPosition(B[ch].matrixWorld); else { const t = TIP[lid].slice(); if (right) t[0] = -t[0]; dp = new V(...t).applyMatrix4(B[id].matrixWorld); }
      const q = B[id].getWorldQuaternion(new Qc()); const fr = new V(0, 0, 1).applyQuaternion(q), up = new V(0, 1, 0).applyQuaternion(q);
      const m = v => right ? [-v.x, v.y, v.z] : [v.x, v.y, v.z];   // 右侧证据镜像回左侧
      return { d: m(dp.sub(pj).normalize()), fr: m(fr), up: m(up) }; };
    for (const id of ids) {
      const r0 = probe(id, [0, 0, 0]), right = id.startsWith('right');
      for (let i = 0; i < 3; i++) {
        const lab = S.mob.J[id].ax[i], rule = RULE[kind(id)][i], pw = plusWord(lab);
        const ev = {};
        for (const sgn of [1, -1]) { const e = [0, 0, 0]; e[i] = 25 * sgn; const r = probe(id, e); r.dd = r.d.map((v, k) => v - r0.d[k]);
          ev[sgn] = rule[0] ? rule[0](r) : null; shots[`${id}_${'XYZ'[i]}${sgn > 0 ? 'p' : 'm'}`] = S.snap(220, 260); }
        // 证据已镜像回左侧解剖坐标，所以右侧直接按同一判据读（右侧 Y/Z 的 + 应当是左侧同名轴的反向动作，标签 (+)/(-) 也已翻转）
        const plusIs = rule[0] ? (Math.sign(ev[1]) > 0 ? rule[1] : '反向:' + rule[1]) : rule[1];
        const okSym = rule[0] ? Math.sign(ev[1]) === -Math.sign(ev[-1]) && Math.abs(ev[1]) > 1e-3 : true;
        const okLab = rule[0] ? (pw == null ? null : plusIs === rule[1] ? pw.includes(rule[1]) : !pw.includes(rule[1])) : null;
        rows.push({ id, ax: 'XYZ'[i], label: lab, plusWord: pw, evidencePlus: ev[1] == null ? null : +ev[1].toFixed(3), evidenceMinus: ev[-1] == null ? null : +ev[-1].toFixed(3), plusIs, okSym, okLab });
      }
    }
    S.setState(st0); return { rows, shots };
  });
  for (const [k, v] of Object.entries(res.shots)) fs.writeFileSync(path.join(out, k + '.png'), Buffer.from(v.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(out, 'axis.json'), JSON.stringify(res.rows, null, 1));
  const lines = ['| 关节 | 轴 | 滑块标签 | 标签里的 + | 实测 + 方向 | 证据(+25/−25) | 对称 | 标签一致 |', '|---|---|---|---|---|---|---|---|'];
  for (const r of res.rows) lines.push(`| ${r.id} | ${r.ax} | ${r.label} | ${r.plusWord ?? '—'} | ${r.plusIs} | ${r.evidencePlus ?? '—'} / ${r.evidenceMinus ?? '—'} | ${r.okSym ? '✓' : '✗'} | ${r.okLab == null ? '—（标签无正负）' : r.okLab ? '✓' : '✗'} |`);
  fs.writeFileSync(path.join(out, 'axis.md'), lines.join('\n'));
  const bad = res.rows.filter(r => !r.okSym || r.okLab === false);
  console.log(lines.join('\n')); console.log('errs', errs); console.log(`SUMMARY axis ${res.rows.length - bad.length}/${res.rows.length} ok`, bad.length ? JSON.stringify(bad) : '');
} finally { await b.close(); srv.close(); }
