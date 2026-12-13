// Print and animation treatments shared by the model, wardrobe and hair.
// Colours are linear. Use the material region, not brightness, to decide
// what is skin, fabric or hair. Keep large strokes in the bind pose, with
// only paper grain and nib marks in image space.
export const mediaFunctions = /* glsl */ `
#if ART_STYLE == 2 || ART_STYLE == 3 || ART_STYLE == 7 || ART_STYLE == 9 || ART_STYLE == 10 || ART_STYLE == 11 || ART_STYLE == 12
#define PAINT_MEDIA
float cutTone(float v, float edge, float softness) {
  float w = max(softness, min(.07, fwidth(v)*.65));
  return smoothstep(edge-w,edge+w,v);
}
#if ART_STYLE == 3
// A pen stroke is darker in the middle, tapers off across the sheet
// and has a different phase/length than its neighbours.
float penLine(vec2 p, vec2 axis, float pitch, float coverage, float seed) {
  vec2 st = vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x))) / pitch;
  float x = st.x+.13*vnoise2(st*.48+seed)+.12*sin(st.y*.46+seed);
  float lane = floor(x);
  float run = vnoise2(vec2(lane*4.1+seed,st.y*.195));
  x += (vnoise2(vec2(lane,seed))-.5)*.24;
  float width = coverage * (.33+1.04*run);
  float d = abs(fract(x)-.5)*2.;
  float aa = clamp(fwidth(x)*.78,.04,.52);
  float stroke = 1.-smoothstep(width-aa,width+aa,d);
  return stroke * smoothstep(.11,.36,run) * smoothstep(.0,.185,coverage);
}
#endif
#if ART_STYLE == 7 || ART_STYLE == 9
// Overlapping short, angled strokes with a shared bristle direction.
// Paint coordinates are derived from the unposed surface, including depth.
vec3 brushLoad(vec3 p) {
  // Three-dimensional strokes keep their size around shoulders and legs.
  vec3 q = vec3(.82*p.x+.57*p.y,.82*p.y-.57*p.x,p.z);
  float load = vnoise3(q*vec3(12.,43.,31.));
  float scuff = vnoise3(q*vec3(24.,147.,64.)+.6*load);
  float dab = vnoise3(vec3(.91*p.x-.41*p.y,.41*p.x+.91*p.y,p.z)*vec3(38.,15.,29.));
  return vec3(load,dab,scuff)-.5;
}
#endif

vec3 printColor(vec3 alb, vec3 shade, vec3 n, float nl, vec3 p, vec3 key, vec3 ambient, int region) {
  bool skin = region == 0;
  bool hair = region == 4;
  float value = sqrt(dot(alb,vec3(.2126,.7152,.0722)));
  vec2 px = gl_FragCoord.xy;
  float tooth = vnoise2(px*.54)-.5;
  vec3 light = clamp(key,vec3(.65),vec3(1.25));
  vec3 sky = clamp(ambient,vec3(.60),vec3(1.36));
  #if ART_STYLE == 2
    // Broad cel shadows with a narrow warm transfer at the terminator.
    float wash = fbm3(p*12.)-.5;
    float l = nl + wash*.11 + tooth*.021;
    float lit = cutTone(l,skin?.12:.19,.024);
    float low = cutTone(l,-.48,.045);
    vec3 base = satBoost(alb,.94)*vec3(1.015,.985,.955);
    base += mix(vec3(.012,.019,.038),vec3(.015,.008,.003),value);
    if (skin) base = mix(base,vec3(1.,.745,.578),.48);
    if (hair) base = alb*vec3(1.26,1.18,1.25)+vec3(.025,.020,.034);
    vec3 dark = mix(shade*vec3(.82,.89,1.12),base*vec3(.53,.65,.86),.63);
    dark += vec3(.007,.012,.025);
    if (skin) dark = base*vec3(.92,.624,.618);
    if (hair) dark = base*vec3(.51,.53,.70);
    vec3 paper = mix(dark*mix(vec3(.68,.68,.84),vec3(.87,.75,.76),float(skin)),dark,low);
    vec3 color = mix(paper*mix(vec3(1.),sky,.24),base*mix(vec3(1.),light,.31),lit);
    float edge = 1.-smoothstep(.0,.056,abs(l-(skin?.12:.19)));
    color *= 1.-edge*(skin?vec3(.02,.18,.18):vec3(.10,.08,.05));
    float glint = cutTone(nl+.24*wash,.76,.024);
    if (hair) color += vec3(.085,.059,.046)*glint;
    return clamp(color*(1.+tooth*.045+wash*.055),0.,1.);
  #elif ART_STYLE == 3
    // Leave the lights open and build the local values with ink.
    float patchTone = fbm3(p*9.)-.5;
    float v = nl+.32*patchTone;
    float shadeW = 1.-smoothstep(-.10,.36,v);
    float black = 1.-smoothstep(.14,.86,value);
    float tone = black*.46 + shadeW*.59 + patchTone*.23;
    if (hair) tone = .40+.46*black+.27*shadeW+.31*patchTone;
    if (skin) tone = .42*shadeW+.11*patchTone;
    // Fine lines carry the mid-tones. The second angle only appears in deep shade.
    vec2 axis = hair ? vec2(.934,.357) : vec2(.54,.842);
    vec2 hatch = px+vec2(.53,-.44)*vnoise2(px*.066);
    float fine = penLine(hatch,axis,hair?3.5:4.6,clamp(tone*.8,0.,.79),2.1);
    float crossH = penLine(hatch,vec2(-.91,.414),6.4,clamp((tone-.53)*1.09,0.,.62),8.4);
    float mass = smoothstep(hair?.65:.75,1.,tone+.22*patchTone);
    if (hair) mass *= .81+.19*vnoise2(hatch*.048);
    float ink = max(fine,crossH);
    vec3 page = vec3(.991,.982,.948)*(1.+tooth*.032);
    float press = max(ink*(.96+.06*tooth),mass*.92);
    // Work in optical density to keep fine strokes visible after reduction.
    vec3 reflectance = mix(sqrt(page),vec3(.085,.094,.13),press);
    return reflectance*reflectance;
  #elif ART_STYLE == 7
    // Scumbled paint. Light pigment stays related to the local colour
    // so dark fabric doesn't acquire pale patches under a bright key.
    vec3 brush = brushLoad(p);
    float l = (.69*nl+.31*dot(n,vec3(-.57,.45,.66))) + dot(brush,vec3(.20,.12,.065));
    float sun = cutTone(l,.16,.19);
    float halfTone = cutTone(l,-.28,.15);
    float lightStroke = cutTone(l,.69,.12);
    vec3 base = satBoost(alb,.98);
    vec3 lit = base*vec3(1.08,.97,.83)*mix(vec3(1.),light,.57) + vec3(.024,.019,.018);
    vec3 dark = mix(base*.46,shade*.82,.62)*vec3(.75,.83,1.16)*mix(vec3(1.),sky,.51);
    dark += vec3(.012,.019,.033);
    if (skin) {
      lit = base*vec3(1.03,.93,.79)*mix(vec3(1.),light,.36);
      dark = base*vec3(.63,.47,.53) + vec3(.04,.024,.06);
    }
    vec3 mid = mix(lit,dark,skin?.46:.64)*vec3(1.08,.91,.91);
    vec3 paint = mix(mix(dark,mid,halfTone),lit,sun);
    vec3 tint = vec3(1.,.814,.596);
    paint += (.006+.079*value)*lightStroke*tint;
    paint += (.23+.67*value)*(brush.x*vec3(.034,.015,-.013)+brush.y*vec3(-.017,.018,.044));
    paint *= 1.+dot(brush,vec3(.13,.11,.081))+.033*tooth;
    return clamp(paint,0.,1.);
  #elif ART_STYLE == 9
    // Broad shadow planes with painted warm accents and a selective
    // turquoise counterlight. No all-around glossy rim.
    vec3 brush = brushLoad(p);
    float cut = floor(brush.x*4.+.5)*.25;
    float planes = .56*nl+dot(n,vec3(-.42,.146,-.078));
    float l = planes+(.22*cut+.143*brush.y+.05*brush.z)*(skin?.62:1.);
    float sun = cutTone(l,.12,.018);
    float turn = cutTone(l,-.20,skin?.038:.021);
    float high = cutTone(l,.62,.025);
    float low = cutTone(l,-.53,.021);
    vec3 base = satBoost(alb,1.12);
    vec3 warm = base*vec3(1.09,.807,.615)*mix(vec3(1.),light,.42) + vec3(.017,.009,.012);
    vec3 cold = mix(shade,base,.48)*vec3(.19,.32,.50)*mix(vec3(1.),sky,.35)+vec3(.005,.014,.033);
    vec3 middle = mix(cold,warm,.43)*vec3(1.16,.82,.89);
    if(skin) {
      cold = vec3(.115,.090,.158) + base*vec3(.044,.044,.058);
      middle = base*vec3(.79,.42,.342);
    }
    vec3 paint = mix(mix(cold*vec3(.49,.64,.78),cold,low),middle,turn);
    paint = mix(paint,warm,sun);
    paint += vec3(1.,.69,.36)*high*(hair?.046:.008+.088*value);
    float reflected = dot(n,vec3(.91,.28,-.11))+.24*brush.y+.09*cut;
    float blue = cutTone(reflected,.64,.018)*(1.-sun);
    paint = mix(paint,vec3(.018,.295,.346)+base*vec3(.10,.19,.24),.70*blue);
    float dry = smoothstep(.17,.34,brush.z+.45*brush.x);
    paint += vec3(.072,.038,.018)*dry*sun*(.16+.84*value);
    return clamp(paint*(1.+.15*cut+.16*brush.y+.043*tooth),0.,1.);
  #elif ART_STYLE == 10
    // Painted animation. Keep the lit planes open, shift reflected light
    // towards the sky and reserve the warmest colour for skin.
    float wash = fbm3(p*14.)-.5;
    float l = .74*nl + dot(n,vec3(-.107,.17,.14)) + .055*wash;
    float backlight = smoothstep(.01,.84,-normalize(uLight).z);
    l = mix(l, dot(n,vec3(-.44,.44,.66)),backlight*.87);
    float sun = cutTone(l,skin?.055:.135,.042);
    float bounce = cutTone(l,-.47,.095);
    vec3 base = satBoost(alb,1.055)*vec3(1.025,1.015,.931);
    vec3 lit = base + vec3(.017,.022,.017);
    vec3 dark = mix(base*vec3(.46,.60,.74),shade*vec3(.68,.83,.93),.34) + vec3(.012,.034,.041);
    if (skin) {
      lit = mix(alb,vec3(1.,.645,.422),.74);
      dark = mix(shade,vec3(.725,.322,.243),.72);
    }
    if (hair) {
      lit = alb*vec3(1.52,1.28,1.05) + vec3(.038,.019,.009);
      dark = alb*vec3(.71,.65,.78) + vec3(.009,.008,.010);
    }
    dark = mix(dark*vec3(.68,.74,.88), dark, bounce);
    vec3 paint = mix(dark*mix(vec3(1.),sky,.40), lit*mix(vec3(1.),light,.45),sun);
    float top = cutTone(l+.06*wash,.815,.023);
    paint += vec3(1.,.905,.667)*top*(hair?.037:.018+.029*value);
    // Narrow honey-coloured light on the sunward edge, never a full rim.
    float edge = cutTone(dot(n,vec3(-.80,.56,-.13)),.818,.032);
    paint += vec3(.18,.133,.058)*edge*(hair?.61:.63+.33*value);
    return clamp(paint*(1.+wash*.042+tooth*.024),0.,1.);
  #elif ART_STYLE == 11
    // Opaque cel paint. A hard key divides the base, shadow and accent
    // colours, preserving the selected dyes even in shadow.
    float l = .68*nl + dot(n,vec3(-.245,.12,.01));
    // A painted fill keeps the face legible with the sunset behind it.
    float backlight = smoothstep(.01,.84,-normalize(uLight).z);
    l = mix(l,dot(n,vec3(-.56,.39,.62)),backlight*.92);
    float sun = cutTone(l,.175,.007);
    float halfLight = cutTone(l,-.24,.012);
    float spec = cutTone(l,.654,.012);
    vec3 base = satBoost(alb,1.27);
    vec3 lit = base*vec3(1.07,1.03,1.04)+vec3(.006,.011,.025);
    vec3 dark = mix(base*vec3(.30,.35,.63),shade*vec3(.48,.58,.88),.34)+vec3(.006,.012,.040);
    vec3 accent = vec3(.036,.065,.12)*(.43+value);
    if (skin) {
      lit = mix(alb,vec3(1.,.661,.492),.82);
      dark = vec3(.836,.314,.239);
      accent = vec3(.052,.126,.114);
    }
    if (hair) {
      lit = base*1.14+vec3(.014,.016,.058);
      dark = base*.41+vec3(.003,.004,.013);
      accent = vec3(.022,.041,.082);
    }
    vec3 deep = dark*(skin?vec3(.60,.49,.72):vec3(.40,.42,.61));
    vec3 color = mix(mix(deep,dark,halfLight)*mix(vec3(1.),sky,.24),
                     lit*mix(vec3(1.),light,.34),sun);
    color += spec*accent;
    float strip = cutTone(dot(n,vec3(-.864,.491,-.096)),.88,.008);
    strip = max(strip,backlight*cutTone(nl,.19,.012));
    color = mix(color,vec3(1.,.954,.794),strip*(skin?.87:.45));
    return clamp(color,0.,1.);
  #elif ART_STYLE == 12
    // Paint the lit side, shadow and bounce as continuous planes. Keep
    // occlusion near the terminator free of outlines and screen patterns.
    float f = dot(n,vec3(-.39,.43,.477));
    float l = mix(nl,.58*nl+f,.61);
    l = mix(l,f*1.16,smoothstep(0.,.84,-normalize(uLight).z)*.83);
    float keyMask = cutTone(l,skin?.31:.25,.024);
    float bounce = cutTone(l,-.27,.042);
    float highlight = cutTone(l,skin?.91:.96,.048);
    vec3 base = satBoost(alb,1.035);
    vec3 top = base*vec3(1.01,.972,.943)+vec3(.006,.005,.005);
    vec3 mid = mix(base*vec3(.53,.48,.54),shade*.76,.27);
    vec3 low = mid*vec3(.53,.51,.67);
    if (skin) {
      top = mix(alb,vec3(.829,.535,.395),.88);
      mid = vec3(.511,.278,.21);
      low = vec3(.287,.157,.143);
    } else if (hair) {
      top = alb*vec3(.83,.74,.61);
      mid = top*vec3(.53,.48,.58);
      low = mid;
    }
    vec3 shadow = mix(low,mid,bounce)*mix(vec3(1.),sky,.29);
    vec3 color = mix(shadow,top*mix(vec3(1.),light,.39),keyMask);
    color += vec3(.94,.89,.84)*highlight*(skin?.097:hair?0.:.069*value);
    return clamp(color,0.,1.);
  #endif
}
#endif
`;

// Local coordinates share the face rig's origin, including after a head turn.
export const portrait = /* glsl */ `
#ifdef PAINT_MEDIA
if (r == 0) {
  vec3 headPt = (uFaceLocal*vec4(vObjPos,1.)).xyz;
  vec2 cheek = (vec2(abs(headPt.x),headPt.y)-vec2(.042,.046))/vec2(.022,.011);
  float front = smoothstep(.028,.062,headPt.z);
  float blush = front*(1.-smoothstep(.23,1.22,length(cheek)));
  #if ART_STYLE == 2
    float dash = dot(cheek,vec2(3.15,-.94));
    float line = (1.-smoothstep(.05,.16,abs(fract(dash)-.5)))*(1.-smoothstep(.24,.45,abs(cheek.y)));
    lit = mix(lit,vec3(.99,.30,.19),blush*(.29+.40*line));
  #elif ART_STYLE == 7
    lit = mix(lit,vec3(.91,.25,.16),blush*.22);
  #elif ART_STYLE == 9
    float facet = (1.-smoothstep(.38,.43,abs(cheek.y-.41*cheek.x)));
    lit *= 1.-blush*facet*vec3(.085,.23,.225);
  #elif ART_STYLE == 10
    // The wash follows the face as it turns, never the camera.
    lit = mix(lit,vec3(1.,.251,.147),.42*blush);
    vec2 nose = (headPt.xy-vec2(.001,.048))/vec2(.005,.00275);
    float noseMark = 1.-smoothstep(.24,1.1,length(nose+vec2(0.,.36*nose.x)));
    lit = mix(lit,vec3(.479,.158,.098),noseMark*front*.69);
  #elif ART_STYLE == 11
    // Tapered nose shadow and two short diagonal accents under each eye.
    vec2 a = (headPt.xy-vec2(.001,.049))/vec2(.0039,.0046);
    float nose = max(abs(a.x+.51*a.y)-.45+.29*a.y, abs(a.y)-1.);
    float tick = (1.-smoothstep(.04,.19,abs(abs(cheek.x-.16*cheek.y)-.18)))
                 * (1.-smoothstep(.19,.42,abs(cheek.y)));
    lit = mix(lit, vec3(.625,.141,.138), front*.62*(1.-smoothstep(-.10,.24,nose)));
    lit *= 1.-tick*blush*vec3(.07,.41,.36);
  #elif ART_STYLE == 12
    // Two tapered marks and a broken trail of sweat anchored on the cheek.
    vec2 q = (headPt.xy-vec2(.001,.047))/vec2(.0044,.006);
    float side = 1.-smoothstep(.04,.24,abs(q.x+.18*q.y-.17));
    float bridge = side*(1.-smoothstep(.15,1.13,abs(q.y-.32)));
    float nostril = 1.-smoothstep(.09,.36,length((q+vec2(.21,.49))*vec2(.58,1.)));
    float nose = (1.-smoothstep(.22,.93,length(q+vec2(.1,.27))))*.24;
    lit *= 1.-front*(nose+.46*nostril+.30*bridge)*vec3(.78,.94,.91);
    lit *= 1.-blush*vec3(.032,.086,.076);
    vec2 drop = (vec2(abs(headPt.x),headPt.y)-vec2(.059,headPt.x>0.?.054:.075))/vec2(.0015,.0031);
    float dew = 1.-smoothstep(.23,.89,length(drop+vec2(drop.y*.25,0.)));
    lit = mix(lit,vec3(1.,.96,.83),dew*front*.84);
  #endif
}
#endif
`;
