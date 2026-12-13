// Large, head-locked highlight shapes in the colour of the chosen dye.
export const streetFinish = /* glsl */`
vec3 animeHair(vec3 lit, float nl) {
  float light = smoothstep(.38,.64,nl);
  vec3 hi = uHi;
  #if ART_STYLE == 3 || ART_STYLE == 4
    hi = vec3(.81);
  #elif ART_STYLE == 10 || ART_STYLE == 12
    hi = mix(hi,vec3(dot(hi,vec3(.3,.59,.11))),.64)*vec3(1.02,.94,.83);
  #endif
  #if defined(STREET_CUT)
    float lock = step(.05,vGroom.w);
    // Use each lock's own comb direction. A short brush highlight rides
    // the exposed ridge and a tapered dark stroke separates a few tips.
    float t = vGroom.y, face = vGroom.w, seed = vGroom.z;
    float x = vGroom.x-.51+.11*sin(t*3.5+seed*3.);
    float stroke = .37+.27*seed;
    float arc = x-.29*(t-stroke);
    float width = max(0.,.093-.42*abs(t-stroke));
    float aa = clamp(.62*fwidth(x),.006,.081);
    float mark = (1.-smoothstep(width-aa,width+aa,abs(arc)))*smoothstep(.0,.05,width);
    float dark = 1.-smoothstep(.51,.61,face);
    float plane = smoothstep(.73,.81,face)*smoothstep(.14,.47,t);
    vec3 base = lit*(.96-.38*dark+.16*plane);
    float glint = (.21*mark*smoothstep(.29,.56,seed)+.033*plane)*light*smoothstep(.51,.8,face);
    return mix(lit*.84,mix(base,hi,glint),lock);
  #elif defined(CLOUD_CUT)
    vec3 q = normalize(vL-vec3(0.,.158,-.012));
    float spot = dot(q,normalize(vec3(-.52,.71,.48)))+.036*vGroom.z;
    float mark = smoothstep(.962,.977,spot);
    float edge = smoothstep(.002,.018,vGroom.y);
    return mix(lit*.24,mix(lit,hi,.174*light*mark),edge);
  #else
    return lit;
  #endif
}
`;
