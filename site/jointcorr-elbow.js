import { BufferAttribute, MathUtils, Matrix3, Matrix4, Vector3 } from 'three';

// Next 03 only. Add one inner-elbow shape per side to the existing E1 group.
// The same group drives body and outline clones, and CPU surface queries read
// the same morph weights. Joint transforms and bind positions stay untouched.
export function installElbowContact(group, bones, json) {
  const mesh = group?.meshes.values().next().value;
  if (json.extras?.nextBody?.version !== 3 || !mesh?.geometry.morphTargetsRelative) return [];
  const { skeleton, geometry } = mesh;
  const { position, normal } = geometry.attributes;
  const targets = geometry.morphAttributes;
  const smooth = MathUtils.smoothstep;
  const pads = [];
  for (const side of ['left', 'right']) {
    const sign = side === 'right' ? -1 : 1;
    const elbow = bones[side + 'Forearm'], hand = bones[side + 'Hand'];
    const joint = skeleton.bones.indexOf(bones[side + 'UpperArm']);
    if (joint < 0 || !elbow || !hand || !bones[side + 'ForearmTwist6']) continue;

    // Use the upper arm bind transform since the forearm may be a twist proxy.
    const pivot = elbow.position;
    const bind = new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z)
      .multiply(skeleton.boneInverses[joint]).multiply(mesh.bindMatrix);
    const back = new Matrix3().setFromMatrix4(bind).invert();
    const toNormal = new Matrix3().getNormalMatrix(bind), fromNormal = toNormal.clone().invert();
    const p = new Vector3(), d = p.clone(), n = p.clone();
    const shape = new BufferAttribute(new Float32Array(position.count * 3), 3);
    const normals = targets.normal?.length && new BufferAttribute(new Float32Array(normal.count * 3), 3);
    const radii = [0, 0], span = 31;

    // Millimetres in the bind frame. Mirror X down the arm, +Z into the fold.
    // Lift the crease and slide its flanks apart to avoid collapsing triangles.
    function profile(x, y, z, out) {
      const u = (x - 2) / 45;
      const k = smooth(z, 5, 34) * (1 - smooth(Math.abs(y), 14, 37));
      const mask = k * Math.max(0, 1 - u * u) ** 2;
      const height = (10.5 - 2.25 * u + u * u) * mask;
      const slide = (2.1 + 17 * u) * mask;
      return out.set(sign * slide, 0, height);
    }

    const du = p.clone(), dv = p.clone(), dw = p.clone(), tmp = p.clone();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(bind).multiplyScalar(1000);
      const x = sign * p.x, y = p.y, z = p.z;
      if (x < -44 || x > 48 || Math.abs(y) > 38 || z <= 5 || z > 78) continue;
      // Estimate each pad radius with a 16 mm probe 31 mm from the hinge.
      const flank = Number(x > 0);
      radii[flank] = Math.max(radii[flank], z - ((Math.abs(x) - span) ** 2 + y * y) / 32);
      profile(x, y, z, d).multiplyScalar(.001).applyMatrix3(back);
      shape.setXYZ(i, d.x, d.y, d.z);
      if (!normals) continue;

      // Inverse transpose of the local deformation, computed only at bind time.
      const h = .05;
      profile(x + h, y, z, du).sub(profile(x - h, y, z, tmp)).multiplyScalar(sign / (2 * h));
      profile(x, y + h, z, dv).sub(profile(x, y - h, z, tmp)).multiplyScalar(.5 / h);
      profile(x, y, z + h, dw).sub(profile(x, y, z - h, tmp)).multiplyScalar(.5 / h);
      p.fromBufferAttribute(normal, i);
      n.copy(p).applyMatrix3(toNormal);
      const det = (1 + du.x) * (1 + dw.z) - du.z * dw.x;
      const nx = ((1 + dw.z) * n.x - du.z * n.z) / det;
      const nz = ((1 + du.x) * n.z - dw.x * n.x) / det;
      n.set(nx, n.y - dv.x * nx - dv.z * nz, nz)
        .applyMatrix3(fromNormal).normalize().lerp(p, .35).normalize().sub(p);
      normals.setXYZ(i, n.x, n.y, n.z);
    }
    if (!radii.every(r => r > 23 && r < 60)) continue;
    shape.name = side + 'ElbowContact';
    const slot = targets.position.push(shape) - 1;
    if (normals) targets.normal.push(normals);
    const axis = hand.position.clone().normalize();
    pads.push(() => {
      d.copy(axis).applyQuaternion(elbow.quaternion);
      const cos = MathUtils.clamp(d.dot(axis), -1, 1);
      const gap = 2 * span * Math.sqrt(.5 + .5 * cos) - (radii[0] + radii[1]) * Math.sqrt(.5 - .5 * cos);
      // Fade back to E1 at deep flexion, where extra lift could trap skin.
      const load = (1 - smooth(gap, 11, 40)) * smooth(d.z, .20, .58) * smooth(cos, -.09, .30);
      for (const m of group.meshes) if (m.morphTargetInfluences) m.morphTargetInfluences[slot] = load;
    });
  }
  if (pads.length) for (const m of group.meshes) m.updateMorphTargets();
  return pads;
}
