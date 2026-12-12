// Flow 03. All distances travel with the cut panels, independent of skin
// corrections. Filter fine lines down to sub-pixel widths at editor zoom.
export const panelFunctions = /* glsl */`
#ifdef FLOW_PANELS
varying vec3 vCut;
float tape(float d, float width) {
  float aa = max(0.25, 0.6 * fwidth(d));
  return smoothstep(-width-aa, -width+aa, d) - smoothstep(width-aa, width+aa, d);
}
float span(float t, float a, float b) { return tape(t-(a+b)*0.5, (b-a)*0.5); }
#endif
`;

export const panelFinish = /* glsl */`
#ifdef FLOW_PANELS
  vec3 mm = vCut * 1000.0;
  vec2 hem = vEdgeDistance * 1000.0;
  float light = smoothstep(0.19,0.54,dot(alb,vec3(0.21,0.72,0.07)));
  vec3 ink = mix(vec3(0.73,0.70,0.61), vec3(0.046,0.074,0.12), light);
  float mark, accent, value;
  #if FLOW_PANELS == 1
    // Crew binding, raglan seam and two offset tabs on the left chest.
    float x = abs(mm.x), h = mm.y;
    #ifdef FLOW_TANK
    // A side insert curves up to the bound armhole.
    float seam = smoothstep(89.0,116.0,x) * span(mm.z-0.16*(h-1070.0),-27.0,25.0)
               * (1.0-smoothstep(1235.0,1285.0,h)) * smoothstep(21.0,25.0,hem.y);
    vec2 tag = mm.xy - vec2(66.0,1314.0);
    #else
    float armhole = x - 158.0 + 0.27*(h-1280.0) + 0.002*(h-1280.0)*(h-1280.0);
    float seam = tape(armhole,1.05) * smoothstep(1260.0,1290.0,h)
               * smoothstep(14.0,18.0,hem.x);
    vec2 tag = mm.xy - vec2(70.0,1328.0);
    #endif
    float cuff = smoothstep(248.0,275.0,x);
    float piping = tape(hem.x-4.0,2.5) + cuff*tape(hem.y-9.0,2.5);
    #ifdef FLOW_LONG
    // The sleeve tape runs along the outside, fading into the cuff rib.
    float sleeve = smoothstep(202.0,218.0,x)*smoothstep(1370.0,1384.0,h+0.07*(x-245.0))
                 * smoothstep(28.0,31.0,hem.y);
    piping += 0.66*sleeve*tape(mm.z-5.0+9.0*smoothstep(275.0,434.0,x),2.2);
    #endif
    tag.x -= tag.y*0.50;
    float front = smoothstep(54.0,82.0,mm.z);
    mark = piping + front*span(tag.x,-20.0,4.0)*tape(tag.y-2.0,5.0);
    accent = front*span(tag.x,9.0,18.0)*tape(tag.y-2.0,5.0);
    value = 1.0 - 0.29*seam - 0.08*cuff*band.y;
  #else
    // Outer side panel flows around the knee. The diagonal pocket
    // opening ends in a short reinforcing stitch at the side seam.
    float s = mm.x, h = mm.y;
    float side = smoothstep(92.0,118.0,mm.z)*smoothstep(26.0,32.0,hem.y);
    float panel = span(s,-22.0,21.0)*side;
    float slash = s-29.0-0.41*(h-848.0);
    float pocket = tape(slash,3.4)*span(h,848.0,960.0)*side;
    mark = tape(s-21.0,2.8)*side*0.70;
    accent = span(s,27.0,42.0)*tape(h-848.0,2.3)*side;
    value = 1.0 + 0.36*panel - 0.53*pocket - 0.18*band.y
          - 0.31*tape(s+22.0,1.3)*side;
  #endif
  alb = mix(alb*value,ink,mark);
  shc = mix(shc*value,ink*0.55,mark);
  alb = mix(alb,vec3(0.87,0.29,0.094),accent);
  shc = mix(shc,vec3(0.51,0.12,0.056),accent);
#endif
`;
