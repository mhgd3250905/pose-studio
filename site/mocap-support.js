// Damped least-squares IK on the active Studio proxy skeleton. All distances
// are metres. Contact geometry comes from the posed character, not the bind.
function solveSPD(rows, rhs, damping) {
  // Cholesky of J J^T + D. At most four targets (12 rows).
  const L = [];
  for (let i = 0; i < rows.length; ++i) {
    L.push(new Float64Array(i + 1));
    for (let j = 0; j <= i; ++j) {
      let v = i === j ? damping[i] ** 2 : 0;
      for (let k = 0; k < rows[i].length; ++k) v += rows[i][k] * rows[j][k];
      for (let k = 0; k < j; ++k) v -= L[i][k] * L[j][k];
      L[i][j] = i === j ? Math.sqrt(v) : v / L[j][j];
    }
    for (let j = 0; j < i; ++j) rhs[i] -= L[i][j] * rhs[j];
    rhs[i] /= L[i][i];
  }
  for (let i = rows.length-1; i >= 0; --i) {
    for (let j = i+1; j < rows.length; ++j) rhs[i] -= L[j][i] * rhs[j];
    rhs[i] /= L[i][i];
  }
  return rows[0].map((_,k) => rhs.reduce((v, x, j) => v + x * rows[j][k], 0));
}

export function fitSupports(ps, goals) {
  const { THREE, bones } = ps.mob;
  const { Vector3: V, Quaternion: Q } = THREE;
  const root = bones.pelvis;
  const pos = bone => bone.getWorldPosition(new V());
  const orientation = bone => bone.getWorldQuaternion(new Q());
  // Scale the Jacobian columns by permitted movement. Keep the original
  // elbow/knee bend plane by favouring shoulder and hip adjustments.
  const dofs = [
    ['pelvis', .041], ['spineLower', .067], ['spineUpper', .058],
    ...['left','right'].flatMap(s => [
      [s+'Scapula', .08], [s+'UpperArm', .10], [s+'Forearm', .036],
      [s+'Thigh', .09], [s+'Shin', .045],
    ]),
  ].map(([id, gain]) => ({ bone: bones[id], gain }));
  const translation = [.025,.055,.025];
  const targets = goals.map(({id, point, weight, pin}) => {
    const bone = bones[id], ancestors = new Set();
    for (let b = bone.parent; b; b = b.parent) ancestors.add(b);
    return {bone, point, pin, weight, ancestors, rotation: orientation(bone)};
  });
  const start = pos(root);
  for (let step = 0; step < 6; ++step) {
    const rows = [], rhs = [], damp = [];
    const origins = dofs.map(({bone}) => pos(bone));
    for (const t of targets) {
      const p = pos(t.bone), e = t.point.clone().sub(p);
      const jac = [[translation[0],0,0], [0,translation[1],0], [0,0,translation[2]]];
      for (const [i, d] of dofs.entries()) {
        const {x,y,z} = p.clone().sub(origins[i]).multiplyScalar(t.ancestors.has(d.bone) ? d.gain : 0);
        jac[0].push(0,z,-y);
        jac[1].push(-z,0,x);
        jac[2].push(y,-x,0);
      }
      rows.push(...jac);
      rhs.push(...e.toArray());
      const h = t.pin ? .011 : .075;
      damp.push(h, .009/t.weight, h);
    }
    if (rhs.every(x => Math.abs(x) < .0006)) break;
    const dx = solveSPD(rows,rhs,damp);
    const shift = pos(root).sub(start);
    shift.add(new V(...dx.slice(0,3).map((v,i)=>v*translation[i])).clampLength(0,.035));
    root.position.copy(root.parent.worldToLocal(shift.clampLength(0,.14).add(start)));
    // Child updates are world-space increments, expressed in parent space.
    for (const [i, {bone,gain}] of dofs.entries()) {
      const v = new V().fromArray(dx,3+3*i).multiplyScalar(gain).clampLength(0,gain*.54);
      const angle = v.length();
      if (angle < 1e-7) continue;
      v.applyQuaternion(orientation(bone.parent).invert()).normalize();
      bone.quaternion.premultiply(new Q().setFromAxisAngle(v,angle)).normalize();
    }
    for (const t of targets) {
      t.bone.quaternion.copy(orientation(t.bone.parent).invert().multiply(t.rotation)).normalize();
    }
    root.updateWorldMatrix(true,true);
  }
}
