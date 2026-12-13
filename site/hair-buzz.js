// Distances to the hairline and temple are stored in head space. Scale
// the stroke in pixels while zooming out, but never widen the shaved panel.
export const buzzFinish = /* glsl */`
vec3 buzzHair(vec3 lit, vec3 skin) {
  float edge = (vGroom.y-.5)*24.;
  // A few angular breaks in the swept fringe. The buzz stays straight.
  float x = vL.x*1000.+.51*edge;
  float fringe = max(0.,max(2.65-.52*abs(x-21.),1.96-.67*abs(x+14.)));
  edge += fringe*vGroom.w*smoothstep(.04,.08,vL.z);
  float cut = (vGroom.z-.5)*72.;
  float aa = clamp(.55*fwidth(edge),.11,2.3);
  float ac = clamp(.55*fwidth(cut),.12,2.3);
  float width = max(.72,aa*1.04);
  float side = 1.-smoothstep(-ac,ac,cut);
  vec3 crop = mix(lit,skin,.135*side);
  // Sparse short tufts only inside the clipped panel. This is hair
  // detail in local coordinates, independent of the light and shadow.
  vec2 scalp = vec2(atan(abs(vL.x),vL.z-.008)*91.,vL.y*1000.);
  vec2 uv = vec2(scalp.x*.82+scalp.y*.58,scalp.y*.82-scalp.x*.58)/vec2(7.7,4.7);
  vec2 cell = floor(uv);
  vec2 q = fract(uv)-.5;
  float seed = hairHash(dot(cell,vec2(37.,113.)));
  q.y += (seed-.5)*.46 + (.24-seed*.51)*q.x + q.x*q.x*.39;
  float nib = abs(q.y)*5.6+abs(q.x)*1.8;
  float fw = clamp(length(fwidth(uv)),.014,1.);
  float tuft = (1.-smoothstep(.64-fw,.64+fw,nib))*(1.-smoothstep(.24,.64,fw));
  crop *= 1.-.59*tuft*side*smoothstep(.15,.43,seed)*smoothstep(1.,4.,edge);
  // Trace the two colour boundaries, including the corner above each ear.
  vec3 ink = mix(lit*.16,vec3(.009,.006,.008),.71);
  float temple = 1.-smoothstep(-ac,ac,abs(cut)-max(.68,ac*.91));
  crop = mix(crop,ink,temple*.85);
  float outer = smoothstep(-width-aa,-width+aa,edge);
  float inner = smoothstep(width-aa,width+aa,edge);
  return mix(mix(skin,ink,outer),crop,inner);
}
`;
