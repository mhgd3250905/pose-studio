// Local coordinates travel with the head. X is across a section of hair,
// Y follows the comb from roots to tips, Z varies per lock, W faces out.
export const hairFinish = /* glsl */`
float hairHash(float n) {
  float f = fract(n*.1031);
  f *= f+33.33;
  return fract(f*(f+f));
}
// Irregular groups of bristles. Feather below one pixel to avoid shimmer.
vec2 brushRow(float coord, float t, float seed, float density) {
  float q = density*coord + 13.*seed;
  float fw = max(.012, fwidth(q));
  float id = floor(q);
  float rnd = hairHash(id + 41.*seed);
  float d = fract(q) - mix(.28,.72,rnd);
  float peak = .24 + .51*hairHash(id + 97.*seed);
  float envelope = max(0.,1.-abs(t-peak)*mix(1.48,3.2,rnd));
  float width = (.059+.113*rnd)*envelope;
  float filterWidth = min(.28,fw*.48);
  float coverage = min(1.,2.*width/fw) * (1.-smoothstep(.38,.83,fw));
  float stroke = 1.-smoothstep(width-filterWidth,width+filterWidth,abs(d));
  float glint = 1.-smoothstep(width*.68-filterWidth,width*.68+filterWidth,abs(d-.18));
  return vec2(stroke,glint)*coverage;
}
vec3 brushedHair(vec3 lit, float nl, vec3 light, vec3 viewDir) {
  float x = vGroom.x, u = vGroom.y, seed = vGroom.z;
  // The liner and gathered hair use one mirrored, continuous angular field.
  // A full alpha byte marks that field. Locks keep their own 0..1 span.
  float liner = step(.998,vGroom.w);
  float coord = x*floor(20.*seed+.5);
  x = mix(x, .5-.5*cos(6.2831853*coord), liner);
  float outer = smoothstep(.24,.72,vGroom.w);
  float taper = 4.*u*(1.-u);
  float curve = .08*taper*(seed-.5)+.055*(u-.5);
  float s = x + curve + .025*sin(x*10.+u*3.+seed*6.28);
  vec2 strokes = brushRow(s,u,seed,4.3);
  vec2 fine = brushRow(x-curve*.57,u,seed+.27,11.);
  float wide = 1.-smoothstep(.12,.34,abs(s-.44-.12*seed));
  float root = 1.-smoothstep(.04,.36,u);
  float tip = smoothstep(.69,.97,u);
  float face = smoothstep(.035,.40,x) * (1.-smoothstep(.65,1.,x));
  float width = max(.001, fwidth(x));
  float wedge = smoothstep(.15+width,.19+2.*width,taper) *
                (1.-smoothstep(.045,.13,abs(s-.68+.08*seed)));
  // Reconstruct the local tangent in view space. Only the component of the
  // light perpendicular to a strand contributes to its silk-like reflection.
  vec3 T = dFdx(vV)*dFdy(x) - dFdy(vV)*dFdx(x);
  T *= inversesqrt(max(dot(T,T),1.e-18));
  float along = abs(dot(T,normalize(light+viewDir)));
  float glint = 1.-smoothstep(.07,.53,along);
  float sun = smoothstep(-.29,.63,nl);
  float height = vL.y + .020*pow(abs(vL.x)*9.,2.) - .006*normalize(vNL).x;
  float ridge = height - .159 + .010*(seed-.5) + .012*(x-.5);
  float band = .007 + .007*seed + .003*wide;
  float aa = max(.0009, .65*fwidth(ridge));
  float ribbon = 1.-smoothstep(band-aa,band+aa,abs(ridge+.003*strokes.y));
  float broken = smoothstep(.10,.56,taper) * (.35+.65*face);
  float sheen = (.37*glint+.56*ribbon+.21*wide)*sun;
  // Longer, lighter slivers among short dark strokes. All styling stays
  // relative to the selected dye, including platinum and pale colours.
  float shade = .79 + .25*face + .12*(seed-.5) - .25*root - .09*tip;
  float ink = .58*strokes.x + .49*fine.x;
  float shine = (.31*strokes.y + .32*fine.y + .15*wedge) * (.39+sheen)
                + (.11*wide+.14*face)*sheen;
  vec3 tint = uHi*clamp(uKeyCol,.76,1.24);
  #if ART_STYLE == 10
    tint = mix(tint,vec3(.67,.47,.29),.19);
    shine = shine*(.74+.46*sun) + .055*ribbon*sun*face;
  #elif ART_STYLE == 11
    tint = mix(tint,vec3(.49,.68,1.),.26);
    shine += .48*ribbon*sun*(.70+.30*strokes.y);
  #elif ART_STYLE == 3 || ART_STYLE == 4
    tint = vec3(.94,.90,.82);
    shine *= .42;
  #elif ART_STYLE == 7 || ART_STYLE == 8
    ink *= .62;
    shine *= .62;
  #elif ART_STYLE == 13
    tint = vec3(0.888, 0.503, 0.168);
    ink *= .32;
    shine = 0.0;
  #elif ART_STYLE == 14
    tint = vec3(0.905, 0.863, 0.776);
    ink *= .34;
    shine = 0.0;
  #elif ART_STYLE == 15
    tint = uHi;
    ink *= .28;
    shine = 0.0;
  #elif ART_STYLE == 16
    tint = uHi;
    ink *= .24;
    shine = 0.0;
  #elif ART_STYLE == 17
    tint = uHi;
    ink *= .22;
    shine = 0.0;
  #elif ART_STYLE == 18
    tint = uHi;
    ink *= .44;
    shine = 0.0;
  #else
    shine += .16*ribbon*sun*(.56+.44*wide);
  #endif
  float mask = smoothstep(.01,.25,vGroom.w);
  shade = mix(shade, .86 + .16*face, liner);
  vec3 paint = lit*mix(.85,shade,outer)*(1.-min(.74,ink));
  paint = mix(paint,tint,min(.86,shine*broken*(.46+.54*outer)*(1.-liner*.44)));
  return mix(lit,paint,mask);
}
`;
