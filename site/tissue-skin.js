import { Vector3, Quaternion, Matrix3, Matrix4 } from 'three';

const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const vec=()=>new Vector3();
export function createSkinDifferential(mesh){
  const {skeleton:sk,geometry:{attributes:{skinIndex,skinWeight}}}=mesh;
  const inv=new Matrix3(),tmp=vec();
  // Position corrections are vectors. Cache the rotational derivative per
  // bone, then blend it using the same DQS weight as jointfix.js. The
  // translation (including the dual part) cancels when applying a vector.
  const basis=sk.bones.map(()=>({linear:new Matrix3(),rot:new Quaternion(),scale:1}));
  const transform=new Matrix4(),blend=new Quaternion(),rotation=new Matrix3();
  const post=new Matrix3(),pre=new Matrix3().setFromMatrix4(mesh.bindMatrix).invert();
  function prepareSkin(){
    post.setFromMatrix4(transform.multiplyMatrices(mesh.matrixWorld,mesh.bindMatrixInverse)).invert();
    for(const [i,m] of basis.entries()){
      transform.multiplyMatrices(sk.bones[i].matrixWorld,sk.boneInverses[i]);
      m.linear.setFromMatrix4(transform);
      m.scale=tmp.setFromMatrixColumn(transform,0).length();
      m.rot.setFromRotationMatrix(transform.extractRotation(transform)).normalize();
    }
  }
  function invertSkin(n,delta,root){
    const u=inv.elements, first=basis[skinIndex.getX(n.id)],dq=n.dq;
    u.fill(0);
    blend.set(0,0,0,0);
    for(let k=0;k<4;k++){
      const w=skinWeight.getComponent(n.id,k);
      if(!w)continue;
      const {linear,rot}=basis[skinIndex.getComponent(n.id,k)];
      for(let j=0;j<9;j++)u[j]+=linear.elements[j]*w;
      if(dq){
        const s=first.rot.dot(rot)<0?-w:w;
        blend.x+=s*rot.x;blend.y+=s*rot.y;blend.z+=s*rot.z;blend.w+=s*rot.w;
      }
    }
    if(dq) {
      rotation.setFromMatrix4(transform.makeRotationFromQuaternion(blend.normalize()));
      for(let j=0;j<9;j++)u[j]=u[j]*(1-dq)+dq*first.scale*rotation.elements[j];
    }
    const det=Math.abs(inv.determinant())/first.scale**3;
    if(!(det>.001))return false;
    if(root)delta.applyQuaternion(root);
    delta.applyMatrix3(post).applyMatrix3(inv.invert()).applyMatrix3(pre)
      .multiplyScalar(smooth((det-.001)/.01));
    return true;
  }
  return {prepareSkin,invertSkin};
}
