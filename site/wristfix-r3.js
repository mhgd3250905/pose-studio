/* wristfix.js r3b+ft1（ft1：2026-12-06 twist-fix2：前臂旋前 φ 的份额可由模型节点 extras 给出（GLTFLoader 放进骨的 userData）：
 *    xxForearm.userData.twistShare0 = s0、.twistGate = [f0, f1]（°），xxForearmTwistK.userData.twistShare = s_k。g = 1 − smoothstep(f0, f1, 屈肘摆角 = 前臂静止轴 a 经 q_f 后与 a 的夹角)；
 *    代理骨 = T(a, −φ·(1 − g·s0))、ForearmTwistK = T(a, −φ·(1 − s_k'))·T(a, θh·k/NT)，s_k' = (1 − g)·k/NT + g·s_k；手自身扭转 θh、腕弯骨、手不变。
 *    直臂时把一部分旋前放进肘带（s0）并按权重拟合重排扭转链份额（twist-fix2/tools/ftfit.mjs），屈肘时连续退回 r3b。节点无这些 extras 时与 r3b 逐行为相同。）
 * wristfix.js r3b（2026-12-04，W-B：在 W-A 上改「轴分离」）：
 *  W-A 把前臂扭转 φ（绕 ah）并进手再求绕骨轴 a 的扭转 θ，链 = T(ah,−φ)·T(a,θk/NT)：ah 与 a 差 3.1°，两个轴的旋转相乘后每节多出几度「摆动」
 *  （纯旋前 90° 时腕弯骨相对扭转链末节约 4–5°，腕口两层互穿 0→7–11 对；也是前臂各节截面的轻微晃动）。
 *  r3b：φ 只绕 ah 分摊、手自身扭转 θh 仍按 r2 绕 a：ForearmTwistK = T(ah, −φ·(1−k/NT))·T(a, θh·k/NT)，WristBendK = r2 原式（不含 φ）。
 *  → 链末端（k=NT）与腕弯骨、手 = r2 逐值相同；纯旋前旋后时整条链只绕 ah 一个轴转，没有附加摆动；φ = 0 时与 r2 逐值相同；手的世界位姿不变。
 *  r3b-2：φ 仍绕 ah 量取（纯屈肘 φ≡0、常规姿势不变），但绕骨轴 a 施加：代理骨 = T(a,−φ)、ForearmTwistK = T(a, −φ·(1−k/NT))·T(a, θh·k/NT)。
 *  这样代理骨的轴向 = 真前臂轴向（绕 ah 施加时差约 4°），整条链只绕 a 一个轴转；几何上前臂截面比略好（纯旋前 90° 最小 0.973→0.978）。
 *  （W-A 报告里「右侧旋前 +90° 前臂上段短弧线」经定位在肘下 0–2 cm、手背侧的肘部轮廓：静止姿势下把绑在前臂骨上的扫描机位绕前臂转同样角度也出现同一条线，
 *   是机位随前臂转、而肘部皮肤不再随之转造成的视角变化，不是变形缺陷；见 wrist-wb/README.md。）
 *  φ 也像 θ 一样沿上一帧连续展开（|φ|>270° 回落、一步 >90° 取主值），否则链中段在 ±180° 处会跳。
 * 以下为 W-A 原说明。
 * wristfix.js r3（2026-12-04，W-A：前臂旋前旋后改由扭转链分摊；只给 v6j/r3 模型用，V5/v3r3 仍走 wristfix-r2.js 原样）。
 * 在 r2 之上只加一件事（其余逐行同 r2：连续展开 ±270°、一步 >90° 取主值、hub wrist-twist 撤回都在原处）：
 *  W-A) 每次驱动时把前臂局部旋转 q_f 拆成 摆动·扭转（右乘：q_f = swing·T(ah,φ)，ah = 前臂静止轴 a 去掉肘铰链轴 y 分量后归一，纯屈肘时 φ≡0），φ 是 q_f 的连续函数。
 *       蒙皮里前臂骨只用摆动：在 xxForearm 下挂一根同名代理骨 xxForearm（局部 = T(ah,−φ)、位置 0），并在各 Skeleton 的骨骼表里用它替换前臂骨
 *       （GPU 蒙皮矩阵、CPU getVertexPosition、toon/拾取按骨名查都一致）；真前臂骨的四元数/世界矩阵、手骨、关节列表、分享码、gizmo、IK 都不动。
 *       扭转 φ 并进「手相对前臂」的扭转：有效手旋转 q_h' = T(ah,φ)·q_h，θ = q_h' 绕 a 的扭转（照 r2 连续展开），
 *       ForearmTwistK = T(ah,−φ)·T(a,θ·k/NT)、WristBendK = T(ah,−φ)·slerp(I, sw, k/NB)·T(a,θ)（都相对真前臂骨）→ 等价于「前臂 = 摆动、手 = q_h'」再按 r2 驱动：
 *       肘端（k=0）不带扭转，扭转从肘到腕按 k/NT 线性分摊；手的世界位姿逐值不变。φ = 0 时与 r2 逐值相同。
 *       hub hands-native 层把前臂绕自身轴转 φh、手反转 φh：撤回逻辑照旧；即便不撤回，拆分后效果也互相抵消，不会双算。
 * 以下为 r2 原说明。
 * wristfix.js r2（2026-11-16，v3r8b 候选）：coach-v3r3-wristfix.glb 的腕部辅助骨驱动。算法与 r1 相同，只加了两件事：
 *  1) 防重复（与 hub hands-native r5/r6 wrist-twist 同时开）：hub 那层会在 render 前把前臂整根绕自身轴转 φ=share·θ、手反转 φ，
 *     render 后再还原。两者都开时，扭转要么被算两遍（wristfix 先算 → 腕口又捏 5–12%），要么前臂被刚性拧（肘部捏 5–11%）。
 *     r2 把驱动挪到 scene.onBeforeRender（所有 render 包装层之后、蒙皮矩阵计算之前），并在那里把 hub 改过的前臂/手撤回原值，
 *     再按完整 θ 驱动扭转链 → 只有扭转链起作用；hub 的 finally 照常把骨骼还原。没有 hub 时与 r1 逐帧一致。
 *  2) 展开分支放宽：θ 沿上一帧连续展开，|θ|>270° 才回落主值（r1 是 225°）。hub 弯举类动作的手相对前臂扭转本身就到 219°
 *     （静止就带 109°），r1 只剩 6° 余量；从动作中段开始播放/拖进度条时会走到 −251°，r1 会在每次弯举中途把前臂扭转骨回绕一圈。
 *     270° 覆盖了 249 个动作任意起播位置下的展开范围。回落次数记在 stats.wraps。
 *     另外：相邻两次驱动之间展开后的 θ 一步变化 >90°（拖进度条、切动作；连续播放时 30fps 下最大约 40°）就直接取主值，
 *     不再把旧分支带过去（否则 seek 后可能落在 +260° 这种远分支上，腕口多缩 5%）。次数记在 stats.seeks。
 * 模型每侧多 NT+NB-1 根骨（NT=6、NB=3，共 8 根；都挂在 xxForearm 下，不进关节列表、不进分享码）：
 *   xxForearmTwist1..NT：前臂轴上 k/NT 处，转手相对前臂扭转 θ 的 k/NT；xxWristBend1..NB-1：腕枢轴，转「θ + 腕摆动 s 的 k/NB」。
 * 手骨本身、手在世界中的位置与朝向完全不变（撑地落点不变）。
 * 用法：installWristFix({ bones, renderer }) → null（模型没有辅助骨时什么都不做）或 { update, stats } */
import * as THREE from 'three';
export function installWristFix({ bones, renderer, wa = true }) {
  const sides = ['left', 'right'].filter(s => bones[s + 'ForearmTwist1'] && bones[s + 'Hand'] && bones[s + 'Forearm']);
  if (!sides.length) return null;
  const S = {};
  for (const s of sides) {
    const fa = bones[s + 'Forearm'], h = bones[s + 'Hand'];
    const tw = [], bd = []; for (let k = 1; bones[s + 'ForearmTwist' + k]; k++) tw.push(bones[s + 'ForearmTwist' + k]); for (let k = 1; bones[s + 'WristBend' + k]; k++) bd.push(bones[s + 'WristBend' + k]);
    for (const b of [...tw, ...bd]) if (b.parent !== fa) fa.attach(b);
    S[s] = { a: h.position.clone().normalize(), fa, hand: h, tw, bd, prev: null, prevPhi: null, snapF: new THREE.Quaternion(), snapH: new THREE.Quaternion(), px: null };
    // W-A 扭转轴 ah = 前臂静止轴去掉肘铰链轴（局部 y，界面「屈肘」轴）分量：纯屈肘（绕 y）的扭转恰为 0 → 只屈肘不旋前的姿势与 r2 逐值相同。
    //   （前臂静止轴与 y 不垂直（a_y ≈ −0.054），若直接绕 a 拆，屈肘 135° 会被当成 15° 扭转、150° 当成 23°。）
    { const a = S[s].a; S[s].ah = new THREE.Vector3(a.x, 0, a.z).normalize(); }
    { const u = fa.userData || {}, sk = tw.map(b => b.userData && b.userData.twistShare); if (typeof u.twistShare0 === 'number' && Array.isArray(u.twistGate) && sk.every(x => typeof x === 'number')) S[s].ft = { s0: u.twistShare0, s: sk, gate: u.twistGate }; }   // ft1
    if (wa) {   // W-A 代理骨：同名、挂真前臂骨下、静止时局部 = 单位（boneInverse 不用改），替换各 Skeleton 里的前臂骨
      const px = new THREE.Bone(); px.name = fa.name; px.userData.waProxy = true; fa.add(px); px.updateMatrixWorld(true); S[s].px = px;
      let R = fa; while (R.parent) R = R.parent; const sks = new Set(); R.traverse(o => { if (o.isSkinnedMesh && o.skeleton) sks.add(o.skeleton); });
      for (const sk of sks) { const i = sk.bones.indexOf(fa); if (i >= 0) sk.bones[i] = px; }
      S[s].nSk = sks.size;
    }
  }
  const t = new THREE.Quaternion(), ti = new THREE.Quaternion(), sw = new THREE.Quaternion(), q = new THREE.Quaternion(), I = new THREE.Quaternion(), r = new THREE.Quaternion();
  const stats = { theta: {}, swing: {}, phi: {}, ftGate: {}, wraps: 0, seeks: 0, hubUndone: 0, wa, rev: sides.some(s => S[s].ft) ? 'r3b+ft1' : 'r3b' }; const fu = new THREE.Vector3();
  const tf = new THREE.Quaternion(), tfi = new THREE.Quaternion(), qf = new THREE.Quaternion();
  const LIM = 1.5 * Math.PI, SEEK = Math.PI / 2;
  const unwrap = (raw, prev, st) => { let v = raw; if (prev == null) return v;   // 沿上一帧分支展开（r2 同规则）
    while (v - prev > Math.PI) v -= 2 * Math.PI; while (v - prev < -Math.PI) v += 2 * Math.PI;
    if (Math.abs(v - prev) > SEEK) { v = raw; stats.seeks++; } else if (Math.abs(v) > LIM) { v = raw; stats.wraps++; } return v; };
  function drive() {
    for (const s of sides) {
      const st = S[s], a = st.a; let phi = 0;
      if (st.px) {   // r3b：φ = 前臂局部旋转绕 ah 的扭转（右乘分解 q_f = swing·T(ah,φ)），连续展开；代理骨 = T(ah,−φ)
        qf.copy(st.fa.quaternion).normalize(); if (qf.w < 0) qf.set(-qf.x, -qf.y, -qf.z, -qf.w);
        const ah = st.ah; phi = unwrap(2 * Math.atan2(qf.x * ah.x + qf.y * ah.y + qf.z * ah.z, qf.w), st.prevPhi, st); st.prevPhi = phi;
        let s0e = 0; st.ske = null; if (st.ft) { fu.copy(a).applyQuaternion(qf); const swg = Math.acos(Math.max(-1, Math.min(1, fu.dot(a)))) * 180 / Math.PI; const x = Math.min(1, Math.max(0, (swg - st.ft.gate[0]) / (st.ft.gate[1] - st.ft.gate[0]))); const gg = 1 - x * x * (3 - 2 * x);   // ft1
          s0e = gg * st.ft.s0; const NTf = st.tw.length; st.ske = st.ft.s.map((v, k) => (1 - gg) * (k + 1) / NTf + gg * v); stats.ftGate[s] = +gg.toFixed(3); }
        tfi.setFromAxisAngle(a, -phi * (1 - s0e)); st.px.quaternion.copy(tfi);   // φ 绕 ah 量取、绕骨轴 a 施加（见文件头 r3b-2）
      }
      q.copy(st.hand.quaternion).normalize();
      if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      const th = unwrap(2 * Math.atan2(q.x * a.x + q.y * a.y + q.z * a.z, q.w), st.prev, st);   // 手相对前臂的扭转（r2：连续播放沿上一帧分支，避免 ±180° 处甩一圈）
      st.prev = th;
      t.setFromAxisAngle(a, th); ti.copy(t).invert(); sw.copy(q).multiply(ti);
      const NT = st.tw.length, NB = st.bd.length + 1;
      if (st.px) st.tw.forEach((b, k) => b.quaternion.setFromAxisAngle(a, -phi * (1 - (st.ske ? st.ske[k] : (k + 1) / NT))).multiply(r.setFromAxisAngle(a, th * (k + 1) / NT)));
      else st.tw.forEach((b, k) => b.quaternion.setFromAxisAngle(a, th * (k + 1) / NT));
      st.bd.forEach((b, k) => b.quaternion.copy(I).slerp(sw, (k + 1) / NB).multiply(t));
      stats.phi[s] = +(phi * 180 / Math.PI).toFixed(1);
      stats.theta[s] = +(th * 180 / Math.PI).toFixed(1); stats.swing[s] = +(2 * Math.acos(Math.min(1, Math.abs(sw.w))) * 180 / Math.PI).toFixed(1);
    }
  }
  // hub hands-native r5/r6 wrist-twist 是否在场（它会在 window 上留下 __wristTwistStats，并在 __drill 上留标记）
  const hubOn = () => { const E = window.__drill; return !!(E && (E.__wristTwistR5 || E.__wristTwistR6) && window.__wristTwistStats); };
  function undoHub() {   // 在所有 render 包装层之后执行：把 hub 本帧对前臂/手的改动撤回
    for (const s of sides) {
      const st = S[s];
      if (!st.fa.quaternion.equals(st.snapF) || !st.hand.quaternion.equals(st.snapH)) {   // wristfix 在外层：hub 在我们快照之后改过 → 直接还原快照
        st.fa.quaternion.copy(st.snapF); st.hand.quaternion.copy(st.snapH); stats.hubUndone++;
      } else {   // wristfix 在内层（hub 先改、我们后快照）：按 hub 本帧记录的 φ 反转回去
        const phi = (window.__wristTwistStats.applied?.[s] || 0) * Math.PI / 180; if (!phi) continue;
        r.setFromAxisAngle(st.a, phi); st.fa.quaternion.multiply(ti.copy(r).invert()); st.hand.quaternion.premultiply(r); stats.hubUndone++;
      }
    }
  }
  let armed = false;
  function hook(scene) {   // scene.onBeforeRender：three 在 updateMatrixWorld 之后、蒙皮矩阵（skeleton.update）之前调用
    const prevHook = scene.onBeforeRender;
    scene.onBeforeRender = function (...args) {
      scene.onBeforeRender = prevHook;   // 一次性
      try { if (armed) { armed = false; if (hubOn()) undoHub(); drive(); for (const s of sides) S[s].fa.updateMatrixWorld(true); } }   // W-A 也在这里（撤回 hub 之后），代理骨随 fa 一起更新
      finally { return prevHook.apply(this, args); }
    };
  }
  let enabled = true;
  const render = renderer.render.bind(renderer);
  renderer.render = function (scene, camera) {
    if (!enabled || scene.userData?.__ssPost) return render(scene, camera);
    if (!hubOn()) { drive(); return render(scene, camera); }   // 无 hub：与 r1 完全一致（render 前驱动）
    for (const s of sides) { S[s].snapF.copy(S[s].fa.quaternion); S[s].snapH.copy(S[s].hand.quaternion); }
    armed = true; hook(scene);
    try { return render(scene, camera); } finally { armed = false; }
  };
  return { update: drive, setEnabled(v) { enabled = !!v; }, stats, sides, wa: wa ? Object.fromEntries(sides.map(s => [s, { proxy: !!S[s].px, skeletons: S[s].nSk || 0 }])) : null };
}
