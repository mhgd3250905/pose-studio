// Print and animation treatments shared by the model, wardrobe and hair.
// Colours are linear. Use the material region, not brightness, to decide
// what is skin, fabric or hair. Keep large strokes in the bind pose, with
// only paper grain and nib marks in image space.
import { ART_PRIMITIVES_GLSL } from './art-primitives.js';

export const mediaFunctions = /* glsl */ `
#if ART_STYLE == 2 || ART_STYLE == 3 || ART_STYLE == 7 || ART_STYLE == 9 || ART_STYLE == 10 || ART_STYLE == 11 || ART_STYLE == 12 || ART_STYLE == 13 || ART_STYLE == 14 || ART_STYLE == 15 || ART_STYLE == 16 || ART_STYLE == 17 || ART_STYLE == 18
#define PAINT_MEDIA
#if ART_STYLE == 13 || ART_STYLE == 14 || ART_STYLE == 15 || ART_STYLE == 16 || ART_STYLE == 17 || ART_STYLE == 18
${ART_PRIMITIVES_GLSL}
#endif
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

vec3 printColor(vec3 alb, vec3 shade, vec3 n, vec3 geoN, vec3 v, float nl, vec3 p, vec3 key, vec3 ambient, vec3 upDir, vec3 rimCol, vec2 rimDir, int region) {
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
    float penLit = nl+.32*patchTone;
    float shadeW = 1.-smoothstep(-.10,.36,penLit);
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
      #ifdef ATHLETE_06
        top = alb*vec3(1.025,1.076,1.)+vec3(.021,.012,.008);
        mid = alb*vec3(.76,.575,.62)+vec3(.024,.006,.003);
        low = alb*vec3(.51,.341,.50)+vec3(.028,.004,.005);
      #else
        top = mix(alb,vec3(.829,.535,.395),.88);
        mid = vec3(.511,.278,.21);
        low = vec3(.287,.157,.143);
      #endif
    } else if (hair) {
      top = alb*vec3(.83,.74,.61);
      mid = top*vec3(.53,.48,.58);
      low = mid;
    }
    vec3 shadow = mix(low,mid,bounce)*mix(vec3(1.),sky,.29);
    vec3 color = mix(shadow,top*mix(vec3(1.),light,.39),keyMask);
    color += vec3(.94,.89,.84)*highlight*(skin?.097:hair?0.:.069*value);
    return clamp(color,0.,1.);
  #elif ART_STYLE == 13
    // Editorial Graphic / Pop-Noir Poster (Robert Valley / Spider-Verse):
    // True 3D directional front-side chiaroscuro key (~50/50 lit/shadow split that
    // preserves fair skin & white cloth on lit planes while shifting shadow planes
    // into cool mauve-violet/periwinkle, paired with a broad opposite coral split-rim).
    vec3 gn = hair ? normalize(mix(n, geoN, 0.14)) : normalize(mix(n, geoN, skin ? 0.46 : 0.56));
    vec3 sL = normalize(uLight);
    // Dramatic front-left elevated 3/4 key: naturally splits standing faces/torsos ~50/50
    // and drops tilted-down/turned-away portraits deeper into moody chiaroscuro shadow.
    vec3 keyDir = normalize(mix(vec3(-0.64, 0.56, 0.52), vec3(sL.x, max(sL.y, 0.32), max(sL.z, 0.18)), 0.25));
    vec3 hairKeyDir = normalize(mix(keyDir, vec3(-0.28, 0.86, 0.42), 0.35));
    vec3 sideRimDir = normalize(vec3(0.84, 0.16, -0.50));
    vec3 navyFoldDir = normalize(vec3(-0.58, 0.22, 0.78));

    float kKey = dot(gn, hair ? hairKeyDir : keyDir);
    float kFold = dot(geoN, navyFoldDir);
    // Lock obsidian, jet, stealth, navy, slate & black hair cleanly into graphic noir + navy.
    float darkMask = 1.0 - smoothstep(0.22, 0.30, value);
    float brightMask = smoothstep(0.58, 0.70, value);

    // Anisotropic swept tuft breakup strictly on hair crowns; razor-hard cuts on skin & cloth.
    float litCut = skin ? 0.16 : (hair ? 0.30 : 0.18);
    float kKeyS = hair ? (scallopTerminator(kKey - litCut, p, 17.5, 0.24) + litCut) : kKey;
    float litMask = hardStepAA(kKeyS, litCut, 0.005);
    float crownHi = hardStepAA(kKeyS, skin ? 0.74 : 0.76, 0.006);

    // Broad, flat geometric coral-vermilion side-light ribbon on the shadow side.
    float rimW = mix(skin ? 0.52 : (hair ? 0.50 : 0.48), 0.26, darkMask);
    vec3 rimN = hair ? normalize(gn + vec3(0.0, 0.04, 0.0)) : gn;
    float rimRaw = splitRimPlane(rimN, v, sideRimDir, kKey, rimW, 0.005);
    if (hair) {
      float sideDot = dot(rimN, sideRimDir);
      float sSide = scallopTerminator(sideDot - (1.0 - rimW), p + vec3(3.1, 1.7, 5.3), 17.5, 0.16) + (1.0 - rimW);
      float grazeH = 1.0 - clamp(dot(rimN, v), 0.0, 1.0);
      rimRaw = hardStepAA(sSide + 0.15 * pow(grazeH, 1.35) - 0.08 * max(kKey, 0.0), 1.0 - rimW, 0.005);
    }
    float rimMask = rimRaw * (1.0 - litMask * 0.85);
    float rimHot = splitRimPlane(rimN, v, sideRimDir, kKey, rimW * 0.42, 0.005) * rimMask;

    // Linear palette anchors (exact sRGB->linear conversions):
    vec3 C_GOLD      = vec3(0.904, 0.515, 0.144); // #F4BE6A warm editorial amber-gold
    vec3 C_CORAL     = vec3(0.823, 0.112, 0.102); // #EA5E5A broad coral-vermilion rim
    vec3 C_VERM      = vec3(0.807, 0.072, 0.062); // #E64A45 hot outer coral rim
    vec3 C_TERM_WARM = vec3(0.738, 0.178, 0.168); // #DF7572 crisp skin terminator bounce
    vec3 C_PERI_MID  = vec3(0.195, 0.210, 0.565); // #7A7EC6 periwinkle-lavender cloth mid-shadow
    vec3 C_PERI_DEEP = vec3(0.112, 0.122, 0.422); // #5E62AE periwinkle-indigo deep shadow
    vec3 C_SKIN_SH   = vec3(0.266, 0.114, 0.238); // #8E5F86 fair-skin cool mauve-violet shadow
    vec3 C_SKIN_DEEP = vec3(0.106, 0.040, 0.104); // #5C385B deep velvety plum core shadow
    vec3 C_PLUM_DEEP = vec3(0.036, 0.019, 0.052); // #352541 deep chromatic cloth shadow
    vec3 C_INK       = vec3(0.0018, 0.0036, 0.0060); // #060C12 graphic noir black
    vec3 C_HAIR_INK  = vec3(0.0024, 0.0038, 0.0075); // #080C14 black hair ink anchor
    vec3 C_HAIR_IND  = vec3(0.018, 0.030, 0.095);    // #243056 cool slate-indigo black-hair crown
    vec3 C_NAVY_DEEP = vec3(0.0085, 0.025, 0.064);   // #162B47 crisp midnight-navy fold
    vec3 C_NAVY_LIT  = vec3(0.014, 0.040, 0.108);    // #1F385C cool midnight-navy lit plane
    vec3 C_SLATE     = vec3(0.015, 0.044, 0.112);    // #203B5E restrained dark-garment rim
    vec3 C_SPEC      = vec3(1.0, 0.905, 0.672);      // #FFF4D6 crisp specular glint (shoes only)

    vec3 envKey = mix(vec3(1.0), light, 0.22);
    vec3 envSky = mix(vec3(1.0), sky, 0.18);
    vec3 satAlb = satBoost(alb, 1.18);
    vec3 color;

    if (skin) {
      // Luminous fair skin on lit planes (~50%), hard-cut cool mauve-violet shadow on
      // turned-away planes + razor-crisp warm coral-rose terminator edge & broad coral rim.
      vec3 litSkin = mix(alb * vec3(1.03, 0.96, 0.87), vec3(0.92, 0.64, 0.41), 0.18) * envKey;
      litSkin = mix(litSkin, mix(litSkin, C_GOLD, 0.42), crownHi * 0.55);
      vec3 midShSkin = mix(alb * vec3(0.29, 0.17, 0.44), C_SKIN_SH, 0.72) * envSky;
      vec3 deepShSkin = C_SKIN_DEEP * envSky;
      color = chromaticRamp3(kKeyS, vec2(-0.28, litCut), 0.005, deepShSkin, midShSkin, litSkin);
      // Tight warm subsurface coral edge strictly at the shadow terminator.
      float termEdge = hardStepAA(kKeyS, litCut - 0.06, 0.005) * (1.0 - litMask);
      color = mix(color, C_TERM_WARM * envKey, termEdge * 0.72);
      vec3 skinRim = mix(C_CORAL, C_VERM, 0.30 + 0.40 * rimHot) * envKey;
      color = mix(color, skinRim, rimMask * 0.90);
    } else if (hair) {
      // Hair: blonde/silver splits ~45/55 golden-amber crown vs periwinkle-indigo shadow;
      // black hair locks to ink black + cool slate-indigo crown (zero warm brown/grey).
      vec3 shLight = mix(satAlb * vec3(0.32, 0.34, 0.72), vec3(0.123, 0.133, 0.456), 0.74);
      vec3 shMid   = mix(satAlb * 0.20 + C_PLUM_DEEP * 0.35, C_PLUM_DEEP, 0.62);
      vec3 shDark  = mix(C_HAIR_INK, C_NAVY_DEEP, hardStepAA(kFold, 0.38, 0.008));
      vec3 shHair  = mix(mix(shMid, shLight, brightMask), shDark, darkMask) * envSky;

      vec3 topLight = mix(alb * 1.04, C_GOLD, 0.60);
      vec3 topMid   = mix(satAlb * vec3(1.05, 0.86, 0.60), C_GOLD, 0.44);
      vec3 topDark  = C_HAIR_IND;
      vec3 topHair  = mix(mix(topMid, topLight, brightMask), topDark, darkMask) * envKey;

      color = mix(shHair, topHair, litMask);
      vec3 rimHair = mix(mix(C_CORAL, C_VERM, 0.30 + 0.35 * rimHot), mix(C_SLATE, C_CORAL * 0.76, 0.58), darkMask) * envKey;
      color = mix(color, rimHair, rimMask * mix(0.86, 0.74, darkMask));
    } else {
      // Arbitrary wardrobe & shoes: crisp white stays crisp ivory-white on lit planes,
      // vivid colors keep hue identity, darks lock to noir ink + midnight-navy folds.
      float foldMask = hardStepAA(kFold, 0.34, 0.006);
      vec3 deepDark  = C_INK;
      vec3 deepMid   = mix(satAlb * 0.15, C_PLUM_DEEP, 0.68);
      vec3 deepLight = mix(alb * vec3(0.26, 0.28, 0.66), C_PERI_DEEP, 0.70);
      vec3 deepCloth = mix(mix(deepMid, deepLight, brightMask), deepDark, darkMask) * envSky;

      vec3 shDark  = mix(C_INK, C_NAVY_DEEP, foldMask);
      vec3 shMid   = mix(satAlb * vec3(0.32, 0.22, 0.48), vec3(0.095, 0.048, 0.145), 0.48);
      vec3 shLight = mix(alb * vec3(0.28, 0.30, 0.68), C_PERI_MID, 0.72);
      vec3 shCloth = mix(mix(shMid, shLight, brightMask), shDark, darkMask) * envSky;

      vec3 litDark  = C_NAVY_LIT;
      vec3 litMid   = satAlb * vec3(1.03, 0.99, 0.94);
      litMid = mix(litMid, mix(litMid, C_GOLD, 0.36), crownHi * 0.75);
      vec3 litLight = mix(alb * vec3(1.02, 1.00, 0.96), vec3(0.95, 0.84, 0.64), 0.14);
      litLight = mix(litLight, mix(litLight, C_GOLD, 0.34), crownHi * 0.70);
      vec3 litCloth = mix(mix(litMid, litLight, brightMask), litDark, darkMask) * envKey;

      color = chromaticRamp3(kKeyS, vec2(-0.26, litCut), 0.005, deepCloth, shCloth, litCloth);
      vec3 rimBright = mix(alb * 0.24 + C_CORAL * 0.80, mix(C_CORAL, C_VERM, 0.30 + 0.35 * rimHot), 0.72);
      vec3 rimDark   = mix(C_SLATE, C_CORAL * 0.66, 0.34 + 0.44 * rimHot);
      vec3 rimCloth  = mix(rimBright, rimDark, darkMask) * envKey;
      color = mix(color, rimCloth, rimMask * mix(0.84, 0.70, darkMask));
    }

    // Hair, skin & matte cloth are 100% matte; reserve razor-tight glint ONLY for footwear/hard trim.
    if (region == 3) {
      float spec = graphicSpec(geoN, v, keyDir, 0.966, 0.005) * litMask * (1.0 - darkMask * 0.55);
      color = mix(color, C_SPEC, spec * 0.78);
    }
    return clamp(color, 0.0, 1.0);
  #elif ART_STYLE == 14
    // Japanese Indie-Zine Risograph Print:
    // Warm cream paper stock, 3-ink overprint (golden ochre, fluorescent coral,
    // cobalt blue + deep indigo anchor) with rotated circular halftone dot breakup.
    vec3 gn = hair ? normalize(mix(n, geoN, 0.16)) : normalize(mix(n, geoN, skin ? 0.42 : 0.50));
    vec3 sL = normalize(uLight);
    vec3 rKey = normalize(mix(vec3(-0.36, 0.78, 0.51), vec3(sL.x, max(sL.y, 0.38), max(sL.z, 0.22)), 0.40));
    vec3 rRimDir = normalize(vec3(0.84, 0.22, -0.46));

    float rL = dot(gn, rKey);
    float darkMask = 1.0 - smoothstep(0.22, 0.30, value);
    float brightMask = smoothstep(0.58, 0.70, value);

    // Linear Risograph ink primaries:
    vec3 R_PAPER  = vec3(0.905, 0.863, 0.776); // #F4EFE4 warm uncoated paper
    vec3 R_OCHRE  = vec3(0.807, 0.445, 0.042); // #E8B23A golden ochre ink
    vec3 R_CORAL  = vec3(0.888, 0.107, 0.056); // #F25C43 fluorescent coral-vermilion
    vec3 R_COBALT = vec3(0.014, 0.076, 0.366); // #1F4EA3 cobalt blue shadow ink
    vec3 R_INDIGO = vec3(0.006, 0.017, 0.076); // #12234E deep indigo ink anchor

    // Finer halftone dot spacing on skin/face so full-body faces stay crisp.
    float dotSpacing = skin ? 3.2 : 4.6;
    float shadeBand = skin ? (1.0 - smoothstep(-0.20, 0.24, rL)) : (1.0 - smoothstep(-0.22, 0.30, rL));
    float dots = halftoneBreakup(px, shadeBand * 0.90, dotSpacing, 0.5236);
    float coreShadow = 1.0 - hardStepAA(rL, -0.22, 0.008);
    float inkCoverage = max(coreShadow, dots * (1.0 - hardStepAA(rL, skin ? 0.26 : 0.32, 0.010)));
    float topMask = hardStepAA(rL, 0.56, 0.008);
    float rimMask = splitRimPlane(gn, v, rRimDir, rL, mix(0.46, 0.28, darkMask), 0.008) * (1.0 - topMask * 0.65);

    vec3 envKey = mix(vec3(1.0), light, 0.20);
    vec3 satAlb = satBoost(alb, 1.24);
    vec3 litCol, shCol, rimInk;

    if (skin) {
      litCol = mix(R_PAPER, mix(alb, R_OCHRE, 0.16), 0.52);
      vec3 topSkin = mix(R_PAPER, R_OCHRE, 0.30);
      litCol = mix(litCol, topSkin, topMask * 0.48);
      shCol = mix(mix(R_COBALT, R_CORAL, 0.34), R_PAPER, 0.20);
      rimInk = mix(litCol, R_CORAL, 0.72);
    } else if (hair) {
      vec3 litBright = mix(R_PAPER, mix(alb, R_OCHRE, 0.40), 0.68);
      vec3 litDark   = R_COBALT;
      litCol = mix(mix(mix(satAlb, R_OCHRE, 0.26), litBright, brightMask), litDark, darkMask);
      shCol  = mix(mix(R_COBALT, R_COBALT * 0.85 + satAlb * 0.25, 0.35), R_INDIGO, darkMask);
      rimInk = mix(R_CORAL, mix(R_COBALT, R_CORAL, 0.55), darkMask);
    } else {
      vec3 litLight = mix(R_PAPER, alb * 1.04, 0.48);
      vec3 litMid   = mix(satAlb, R_PAPER, 0.16);
      vec3 litDark  = mix(R_INDIGO, R_COBALT, 0.68);
      litCol = mix(mix(litMid, litLight, brightMask), litDark, darkMask);
      litCol = mix(litCol, mix(litCol, R_OCHRE, 0.56), topMask * (1.0 - darkMask));

      vec3 shLight = mix(R_COBALT, R_PAPER, 0.22);
      vec3 shMid   = mix(satAlb * vec3(0.24, 0.32, 0.78), R_COBALT, 0.66);
      shCol = mix(mix(shMid, shLight, brightMask), R_INDIGO, darkMask);
      rimInk = mix(mix(R_CORAL, satAlb * 0.35 + R_CORAL * 0.72, 0.35), mix(R_COBALT * 1.35, R_CORAL, 0.42), darkMask);
    }

    vec3 color = mix(litCol * envKey, shCol, inkCoverage);
    float rimDot = halftoneBreakup(px, rimMask * 0.85, skin ? 3.2 : 4.2, 1.0472);
    color = mix(color, rimInk * envKey, max(rimMask * 0.86, rimDot * 0.30 * rimMask));

    // Matte print finish: reserve razor-tight paper glint ONLY for footwear/hard trim.
    if (region == 3) {
      float spec = graphicSpec(geoN, v, rKey, 0.966, 0.006) * topMask * (1.0 - darkMask * 0.5);
      color = mix(color, R_PAPER, spec * 0.65);
    }
    return clamp(color, 0.0, 1.0);
  #elif ART_STYLE == 15
    // Concept Paint (Blender NPR Matte Gouache + Broken Grease-Pencil Sketch):
    // 3D surface-locked flat-brush gouache facets on cloth & hair (zero orbit swimming),
    // clean sculptural warm-blooded skin, cool lilac-grey shadows on whites, and 100% matte finish.
    float darkMask = 1.0 - smoothstep(0.22, 0.30, value);
    float brightMask = smoothstep(0.62, 0.76, value);
    vec3 gn = hair ? normalize(mix(n, geoN, 0.18)) : normalize(mix(n, geoN, skin ? 0.36 : mix(0.52, 0.18, brightMask)));
    vec3 sL = normalize(uLight);
    // Natural elevated front-side 3/4 studio key (~55% lit / 45% shadow).
    vec3 cKeyDir = normalize(mix(vec3(-0.56, 0.58, 0.59), vec3(sL.x, max(sL.y, 0.34), max(sL.z, 0.24)), 0.32));
    vec3 skyBounceDir = normalize(vec3(0.64, 0.54, -0.54));

    float kL = dot(gn, cKeyDir);
    float kSky = dot(gn, skyBounceDir);
    float graze = 1.0 - clamp(dot(gn, v), 0.0, 1.0);
    bool cloth = region == 1 || region == 2;

    // Linear palette anchors calibrated to Sup_(3d) daylight concept-art swatches:
    vec3 C_SKY_BOUNCE = vec3(0.716, 0.807, 0.905); // #DCE8F4 airy daylight sky bounce
    vec3 C_SKIN_TERM  = vec3(0.728, 0.270, 0.168); // #DE8E72 warm terracotta subsurface edge
    vec3 C_SKIN_SH    = vec3(0.314, 0.141, 0.084); // #986952 warm caramel-umber shadow
    vec3 C_SKIN_CORE  = vec3(0.209, 0.084, 0.049); // #7E523F deep warm umber crevice
    vec3 C_WHITE_LIT  = vec3(0.888, 0.922, 0.947); // #F2F6F9 crisp cool-daylight white
    vec3 C_WHITE_SH   = vec3(0.371, 0.342, 0.434); // #A49EB0 muted cool lilac-grey shadow
    vec3 C_WHITE_DEEP = vec3(0.262, 0.238, 0.328); // #8C869B cool lavender-taupe core
    vec3 C_DARK_CORE  = vec3(0.003, 0.0035, 0.006); // #0B0C12 matte obsidian crevice
    vec3 C_DARK_MID   = vec3(0.007, 0.007, 0.014);  // #15151F matte charcoal-obsidian
    vec3 C_DARK_LIT   = vec3(0.020, 0.034, 0.068);  // #26344A cool-slate matte brush plane

    vec3 envKey = mix(vec3(1.0), light, 0.26);
    vec3 envSky = mix(vec3(1.0), sky, 0.22);
    vec3 satAlb = satBoost(alb, 1.16);
    vec3 color;

    if (skin) {
      // Skin is 100% clean, warm-blooded & sculptural (ZERO blotchy brush noise on faces).
      vec3 litSkin = mix(alb * vec3(1.01, 0.96, 0.91), vec3(0.88, 0.62, 0.44), 0.14) * envKey;
      vec3 midSh = mix(alb * vec3(0.36, 0.22, 0.16), C_SKIN_SH, 0.62) * envSky;
      vec3 coreSh = mix(alb * vec3(0.24, 0.13, 0.09), C_SKIN_CORE, 0.65) * envSky;
      color = chromaticRamp3(kL, vec2(-0.34, 0.10), 0.008, coreSh, midSh, litSkin);
      // Warm terracotta-peach subsurface step right along the shadow terminator.
      float sssBand = hardStepAA(kL, 0.03, 0.008) * (1.0 - hardStepAA(kL, 0.11, 0.008));
      color = mix(color, C_SKIN_TERM * envKey, sssBand * 0.56);
      // Whisper of cool daylight sky-bounce only on extreme shadow-side grazing edges.
      float skyEdge = splitRimPlane(gn, v, skyBounceDir, kL, 0.28, 0.012) * (1.0 - hardStepAA(kL, 0.12, 0.010));
      color = mix(color, mix(color, C_SKY_BOUNCE, 0.34), skyEdge * 0.36);
    } else if (hair) {
      // Crisp 2-3 tone flat-painted lock planes locked in 3D head space (100% matte).
      vec2 hb = brushFacet3D(p, gn, vec3(14.0, 6.0, 14.0));
      float hL = kL + hb.x * 0.28;
      vec3 litBright = mix(alb * 1.05, vec3(0.92, 0.82, 0.66), 0.18);
      vec3 litDark = mix(C_DARK_LIT, satAlb * 1.15, 0.32);
      vec3 litHair = mix(mix(satAlb * 1.06, litBright, brightMask), litDark, darkMask) * envKey;

      vec3 midHair = mix(mix(satAlb * vec3(0.60, 0.54, 0.62), alb * vec3(0.56, 0.52, 0.64), brightMask), C_DARK_MID, darkMask) * envSky;
      vec3 deepHair = mix(mix(satAlb * vec3(0.32, 0.28, 0.38), alb * vec3(0.34, 0.32, 0.46), brightMask), C_DARK_CORE, darkMask) * envSky;

      color = chromaticRamp3(hL, vec2(-0.26, 0.16), 0.007, deepHair, midHair, litHair);
      float skyLock = hb.y * hardStepAA(kSky + 0.18 * graze, 0.34, 0.012) * (1.0 - darkMask * 0.45);
      color = mix(color, mix(color, C_SKY_BOUNCE, 0.28), skyLock * 0.38);
    } else {
      // Cloth & footwear: strong vertical-drape 3D flat-brush gouache facets (rock-solid on 1s).
      vec3 stretch = cloth ? vec3(10.5, 2.7, 10.5) : vec3(13.0, 11.0, 13.0);
      vec2 br = brushFacet3D(p, gn, stretch);
      // White tees stay pure & airy on lit chest, breaking gently ONLY along the lilac-grey shadow edge;
      // colored/denim cloth gets bold multi-value gouache flat-brush strokes!
      float whiteTermEnv = exp(-pow((kL - 0.12) / 0.16, 2.0));
      float brushAmp = mix(cloth ? 0.50 : 0.20, 0.14 * whiteTermEnv, brightMask);
      float bL = kL + br.x * brushAmp;

      // 3-step matte gouache planes (deep shadow -> mid painted plane -> lit plane):
      vec3 deepLight = mix(alb * vec3(0.34, 0.32, 0.44), C_WHITE_DEEP, 0.66);
      vec3 deepMid   = satAlb * vec3(0.24, 0.34, 0.52);
      vec3 deepDark  = C_DARK_CORE;
      vec3 deepCloth = mix(mix(deepMid, deepLight, brightMask), deepDark, darkMask) * envSky;

      vec3 midLight = mix(alb * vec3(0.52, 0.50, 0.60), C_WHITE_SH, 0.64);
      vec3 midMid   = satAlb * vec3(0.56, 0.64, 0.78);
      vec3 midDark  = C_DARK_MID;
      vec3 midCloth = mix(mix(midMid, midLight, brightMask), midDark, darkMask) * envSky;

      vec3 litLight = mix(alb * vec3(1.02, 1.03, 1.04), C_WHITE_LIT, 0.48);
      vec3 litMid   = satAlb * vec3(1.06, 1.05, 1.03);
      vec3 litDark  = C_DARK_LIT;
      vec3 litCloth = mix(mix(litMid, litLight, brightMask), litDark, darkMask) * envKey;

      color = chromaticRamp3(bL, vec2(-0.26, 0.14), 0.006, deepCloth, midCloth, litCloth);

      // Bold multi-value flat-brush gouache strokes inside colored/denim cloth (disabled on white tees).
      float colorCloth = (1.0 - brightMask) * (1.0 - darkMask * 0.55) * (cloth ? 1.0 : 0.45);
      float strokeHi = hardStepAA(br.x, 0.14, 0.008);
      float strokeLo = hardStepAA(-br.x, 0.14, 0.008);
      vec3 hiFacet = color * 1.38 + vec3(0.025, 0.055, 0.105) * (0.35 + value);
      vec3 loFacet = color * vec3(0.66, 0.72, 0.82);
      color = mix(color, hiFacet, strokeHi * 0.58 * colorCloth);
      color = mix(color, loFacet, strokeLo * 0.52 * colorCloth);

      // Harmonized matte cool cerulean-slate sky-bounce gouache dabs (capped lift, zero harsh white shard).
      float foldSky = hardStepAA(kSky + 0.22 * graze, 0.20, 0.012);
      float dabMask = br.y * foldSky * (1.0 - brightMask * 0.90);
      vec3 dabCol = mix(
        mix(litMid * 1.24 + vec3(0.032, 0.068, 0.125), vec3(0.105, 0.265, 0.495), 0.32),
        C_DARK_LIT * 1.48,
        darkMask
      );
      color = mix(color, dabCol * envKey, dabMask * (cloth ? 0.58 : 0.28));

      // Subtle cool sky-bounce grazing whisper on shadowed cloth (restrained matte edge).
      float softRim = splitRimPlane(gn, v, skyBounceDir, kL, 0.20, 0.014) * (1.0 - hardStepAA(kL, 0.12, 0.010));
      color = mix(color, mix(color, C_SKY_BOUNCE, 0.24), softRim * mix(0.24, 0.14, darkMask));
    }

    // 100% matte skin, hair & cloth; tiny restrained matte-rubber edge highlight ONLY on footwear.
    if (region == 3) {
      float spec = graphicSpec(geoN, v, cKeyDir, 0.968, 0.008) * hardStepAA(kL, 0.16, 0.008) * (1.0 - darkMask * 0.65);
      color = mix(color, C_WHITE_LIT, spec * 0.38);
    }
    return clamp(color, 0.0, 1.0);
  #elif ART_STYLE == 16
    // Fashion Ink (Editorial 2D Lookbook / Moebius / Modern Comic Lineart):
    // Pure 2-step flat matte cel with desaturated olive-taupe/cool-greige shadows,
    // razor-thin shadow-boundary ink ("阴影色指线"), comic spotting blacks, zero shine.
    float darkMask = 1.0 - smoothstep(0.20, 0.28, value);
    float brightMask = smoothstep(0.64, 0.76, value);
    vec3 gn = hair ? normalize(mix(n, geoN, 0.18)) : normalize(mix(n, geoN, skin ? 0.44 : mix(0.52, 0.26, brightMask)));
    vec3 sL = normalize(uLight);
    // Elevated front-side 3/4 editorial key (~58% lit / ~42% shadow).
    vec3 fKeyDir = normalize(mix(vec3(-0.54, 0.56, 0.63), vec3(sL.x, max(sL.y, 0.34), max(sL.z, 0.28)), 0.28));
    // Smooth low-frequency 3D bind-space warp for sculpted 2D character-sheet shadow shapes.
    float sculpt = (vnoise3(p * 4.2) - 0.5) * 0.075;
    float nlW = dot(gn, fKeyDir) + sculpt;
    float faceGate = smoothstep(0.10, 0.28, abs(dot(gn, v)));

    // Linear palette anchors (exact sRGB->linear conversions):
    vec3 F_PEN        = vec3(0.012, 0.010, 0.009);   // #1D1A18 shadow-boundary ink
    vec3 F_SPOT_BLK   = vec3(0.0028, 0.0038, 0.0042); // #0A0D0E comic spotting black
    vec3 F_TUCK_BLK   = vec3(0.0056, 0.0065, 0.0070); // #121415 skin crevice black tuck
    vec3 F_SKIN_SH    = vec3(0.275, 0.216, 0.171);   // #8F8073 fresh editorial cool-taupe
    vec3 F_SKIN_DEEP  = vec3(0.205, 0.162, 0.127);   // #7D7064 deeper warm-taupe shadow
    vec3 F_WHITE_LIT  = vec3(0.888, 0.880, 0.839);   // #F2F1EC matte warm-ivory white
    vec3 F_WHITE_SH   = vec3(0.381, 0.392, 0.371);   // #A6A8A4 cool editorial stone-grey
    vec3 F_SUIT_MAIN  = vec3(0.028, 0.032, 0.033);   // #2E3233 matte charcoal-slate suit
    vec3 F_SUIT_FOLD  = vec3(0.048, 0.064, 0.066);   // #3E4748 cool-teal-slate upper fold
    vec3 F_HAIR_BLOND = vec3(0.776, 0.701, 0.597);   // #E4DACB pale champagne-cream hair
    vec3 F_HAIR_SH    = vec3(0.413, 0.376, 0.328);   // #ACA59B flat cool greige-taupe hair
    vec3 F_HAIR_CHAR  = vec3(0.023, 0.027, 0.031);   // #2A2E31 matte charcoal-slate dark hair
    vec3 F_HAIR_BLK   = vec3(0.0030, 0.0040, 0.0050); // #0B0E10 solid ink-black hair shadow

    vec3 envKey = mix(vec3(1.0), light, 0.16);
    vec3 envSky = mix(vec3(1.0), sky, 0.14);
    vec3 edAlb = satBoost(alb, 0.80);
    vec3 color;

    if (skin) {
      float litCut = 0.05;
      vec3 litSkin = mix(satBoost(alb, 0.88) * vec3(0.96, 0.90, 0.84), vec3(0.804, 0.527, 0.356), 0.28) * envKey;
      vec3 shSkin = mix(F_SKIN_DEEP, F_SKIN_SH, hardStepAA(nlW, -0.26, 0.006)) * envSky;
      color = chromaticRamp3(nlW, vec2(-0.52, litCut), 0.005, F_TUCK_BLK, shSkin, litSkin);
      float inkEdge = shadowEdgeInk(nlW - litCut, 0.85) * faceGate;
      color = mix(color, F_PEN, inkEdge * 0.72);
    } else if (hair) {
      float litCut = 0.08;
      vec3 litLight = mix(satBoost(alb, 0.72), F_HAIR_BLOND, 0.62);
      vec3 litMid   = edAlb * vec3(0.98, 0.96, 0.94);
      vec3 litHair  = mix(mix(litMid, litLight, brightMask), F_HAIR_CHAR, darkMask) * envKey;

      vec3 shLight  = mix(satBoost(alb, 0.50) * 0.56, F_HAIR_SH, 0.68);
      vec3 shMid    = satBoost(alb, 0.52) * vec3(0.36, 0.37, 0.39) + vec3(0.018, 0.019, 0.020);
      vec3 shHair   = mix(mix(shMid, shLight, brightMask), F_HAIR_BLK, darkMask) * envSky;

      color = mix(shHair, litHair, hardStepAA(nlW, litCut, 0.005));
      float inkEdge = shadowEdgeInk(nlW - litCut, 0.85) * faceGate * (1.0 - darkMask);
      color = mix(color, F_PEN, inkEdge * 0.65);
    } else {
      float litCut = 0.06;
      // Dark tailored suit / obsidian / jet / navy: matte charcoal + cool-teal upper fold (lit side only) + spotting black.
      float darkLit = hardStepAA(dot(n, fKeyDir), 0.18, 0.008);
      float darkFold = hardStepAA(nlW, 0.52, 0.005) * darkLit;
      vec3 darkBase = mix(F_SPOT_BLK, F_SUIT_MAIN * envSky, hardStepAA(nlW, -0.14, 0.005));
      vec3 darkCol = mix(darkBase, F_SUIT_FOLD * envKey, darkFold);

      // White / bright & colored editorial flat matte cel:
      vec3 litLight = mix(satBoost(alb, 0.82), F_WHITE_LIT, 0.56) * envKey;
      vec3 litMid   = edAlb * vec3(0.99, 0.98, 0.96) * envKey;
      vec3 litCloth = mix(litMid, litLight, brightMask);

      vec3 shLight  = mix(satBoost(alb, 0.55) * 0.45, F_WHITE_SH, 0.68) * envSky;
      vec3 shMid    = (satBoost(alb, 0.52) * vec3(0.36, 0.37, 0.40) + vec3(0.018, 0.020, 0.022)) * envSky;
      vec3 shCloth  = mix(shMid, shLight, brightMask);

      vec3 deepCloth = mix(F_SPOT_BLK, vec3(0.022, 0.025, 0.027), brightMask);
      vec3 nonDark = chromaticRamp3(nlW, vec2(-0.54, litCut), 0.005, deepCloth, shCloth, litCloth);
      float inkEdge = shadowEdgeInk(nlW - litCut, 0.85) * faceGate;
      nonDark = mix(nonDark, F_PEN, inkEdge * mix(0.66, 0.68, brightMask));

      color = mix(nonDark, darkCol, darkMask);
    }
    // 100% pure matte 2D editorial cel — ZERO specular blobs anywhere.
    return clamp(color, 0.0, 1.0);
  #elif ART_STYLE == 17
    // Fine Japanese Miniature Needle-Felted Wool (日系微缩手工羊毛毡 · R5):
    // Clean R3 fine merino aesthetic with smoothed toonN base (masking raw 3D mesh
    // ripples cleanly without blotchiness) and a tasteful +18% boost in tactile wool
    // fibers, fibrous terminator feathering, and plush velvet grazing sheen.
    bool shoe = region == 3;
    // Uniform screen-space Jacobians before any region-specific branches (FXC-safe).
    vec3 dPdx = -dFdx(vV);
    vec3 dPdy = -dFdy(vV);
    vec3 dOdx = dFdx(p);
    vec3 dOdy = dFdy(p);

    // Match physical millimeter fiber scale on hair (hairFS passes vL * 2.2) vs body/wardrobe.
    float pScale = hair ? 0.52 : 1.0;
    vec3 pf = p * pScale;
    float pxFoot = (length(dOdx) + length(dOdy)) * pScale;
    float medFade  = 1.0 - smoothstep(0.015, 0.042, pxFoot);
    float fineFade = 1.0 - smoothstep(0.0045, 0.017, pxFoot);

    // 1. Clean velvety cotton/wool batting nap (refined, zero dirty blotches)
    vec4 nap = feltVelvetNap(pf);
    float microFuzzy = vnoise3(pf * 158.0 + vec3(6.3, 14.1, 8.9)) * 0.56
                     + vnoise3(pf * 295.0 + vec3(21.4, 9.7, 3.2)) * 0.44;

    // 2. Four crisscrossing short-segment 3D wool fiber layers (crisp fine merino hairs!)
    mat3 B1 = mat3( 0.866,  0.420,  0.272, -0.450,  0.880,  0.151, -0.220, -0.253,  0.942);
    mat3 B2 = mat3( 0.340, -0.820,  0.460,  0.880,  0.440,  0.178, -0.332,  0.365,  0.870);
    mat3 B3 = mat3(-0.620,  0.310,  0.721,  0.260,  0.940, -0.221, -0.740,  0.150, -0.655);
    mat3 B4 = mat3( 0.210,  0.740, -0.639, -0.790,  0.490,  0.369,  0.576,  0.458,  0.677);

    float fScale = skin ? 1.16 : (hair ? 0.90 : (shoe ? 1.22 : 1.00));
    vec2 f1 = feltFiberSlab(pf, B1, vec3(86.0,  106.0, 106.0) * fScale, 0.162, 1.1);
    vec2 f2 = feltFiberSlab(pf, B2, vec3(98.0,  120.0, 120.0) * fScale, 0.158, 2.7);
    vec2 f3 = feltFiberSlab(pf, B3, vec3(158.0, 190.0, 190.0) * fScale, 0.150, 4.3);
    vec2 f4 = feltFiberSlab(pf, B4, vec3(182.0, 216.0, 216.0) * fScale, 0.145, 6.1);

    // Combine short tapered fibers into light-catching stray hairs & shadowed micro-strands
    float strayLight = clamp(
      max(f1.x * step(0.08, f1.y), f2.x * step(0.08, f2.y)) * 0.72 * medFade
      + max(f3.x * step(0.04, f3.y), f4.x * step(0.04, f4.y)) * 0.85 * fineFade,
      0.0, 1.0
    );
    float strayDark = clamp(
      max(f1.x * step(0.08, -f1.y), f2.x * step(0.08, -f2.y)) * 0.74 * medFade
      + max(f3.x * step(0.04, -f3.y), f4.x * step(0.04, -f4.y)) * 0.82 * fineFade,
      0.0, 1.0
    );
    float fiberCov = clamp(max(max(f1.x, f2.x) * medFade, max(f3.x, f4.x) * fineFade), 0.0, 1.0);

    // Predominantly smoothed toonN base (hides raw 3D surface ripples while preserving clean form!)
    vec3 nBase = normalize(mix(n, geoN, skin ? 0.06 : (hair ? 0.08 : (shoe ? 0.18 : 0.12))));
    float bumpAmt = (skin ? 0.0022 : (hair ? 0.0033 : (shoe ? 0.0022 : 0.0029))) * pScale;
    vec3 nf = feltPerturbNormal(nBase, dPdx, dPdy, dOdx, dOdy, nap.yzw * bumpAmt, 1.0);

    // Cozy miniature diorama studio key light (sculptural 3/4 upper-left softbox + warm fill)
    vec3 sL = normalize(uLight);
    vec3 keyDir = normalize(mix(vec3(-0.52, 0.70, 0.49), sL, 0.48));
    vec3 fillDir = normalize(vec3(0.72, 0.26, 0.64));
    float nlMacro = dot(nBase, keyDir);
    float nlSoft  = dot(nf, keyDir);
    float nlFill  = clamp(dot(nBase, fillDir) * 0.5 + 0.5, 0.0, 1.0);
    float nv = clamp(dot(nBase, v), 0.0, 1.0);
    float graze = 1.0 - nv;
    float skyF = clamp(dot(nBase, normalize(upDir)) * 0.5 + 0.5, 0.0, 1.0);
    float downF = clamp(-dot(nBase, normalize(upDir)), 0.0, 1.0);

    // Clean warm Japanese merino wool dye calibration (R3's fresh bright cream wool!)
    float darkMask   = 1.0 - smoothstep(0.14, 0.30, value);
    float brightMask = smoothstep(0.68, 0.88, value);
    vec3 feltAlb = satBoost(alb, skin ? 0.98 : 0.95) * vec3(1.01, 0.99, 0.955);
    if (skin) {
      feltAlb = mix(feltAlb, feltAlb * vec3(1.03, 0.96, 0.89) + vec3(0.012, 0.004, 0.0), 0.34);
    } else if (brightMask > 0.01) {
      feltAlb = mix(feltAlb, feltAlb * vec3(0.875, 0.845, 0.790), brightMask * 0.82);
    }
    feltAlb = max(feltAlb, vec3(0.017, 0.0155, 0.0165));

    // Refined heathered wool melange: R3 clarity + gentle +16% presence (zero white-lint noise on darks)
    float wispGain = skin ? 0.130 : (hair ? 0.145 : (shoe ? 0.120 : 0.145));
    float lightWispGain = wispGain * mix(1.0, 0.60, darkMask);
    vec3 lightStrandCol = mix(
      feltAlb * mix(1.27, 1.50, darkMask) + mix(vec3(0.072, 0.064, 0.053), vec3(0.023, 0.021, 0.021), darkMask),
      vec3(0.95, 0.91, 0.83),
      mix(0.25, 0.06, darkMask)
    );
    vec3 darkStrandCol = feltAlb * vec3(0.67, 0.61, 0.59);
    feltAlb = mix(feltAlb, lightStrandCol, strayLight * lightWispGain * (1.0 - brightMask * 0.28));
    feltAlb = mix(feltAlb, darkStrandCol,  strayDark  * wispGain * (skin ? 0.80 : 1.05));

    // Clean soft wool cotton-batting & powdery nap (R3 + ~15%, zero blotchiness!)
    feltAlb *= 1.0 + (nap.x - 0.5) * (skin ? 0.080 : (hair ? 0.128 : 0.102))
                   + (microFuzzy - 0.5) * (skin ? 0.102 : (hair ? 0.132 : 0.118)) * (0.42 + 0.58 * fineFade);
    // Subtle occasional needle-felting pin-poke dimple
    float poke = smoothstep(0.86, 0.965, vnoise3(pf * 76.0 + vec3(9.3, 4.1, 12.7))) * medFade;
    feltAlb *= 1.0 - poke * (skin ? 0.036 : (hair ? 0.090 : 0.072));

    // Rich multiple-scattered warm wool shadow (plump miniature 3D form)
    vec3 envKey = mix(vec3(1.0), light * vec3(1.04, 0.99, 0.93), 0.44);
    vec3 envSky = mix(vec3(1.0), sky * vec3(0.95, 0.96, 1.03), 0.36);
    vec3 mscat = pow(max(feltAlb, vec3(0.004)), vec3(1.28, 1.35, 1.42)) * 0.36 + feltAlb * vec3(0.22, 0.175, 0.185);
    vec3 shTone = mix(mscat, shade * vec3(0.86, 0.78, 0.82), 0.32);
    if (skin) {
      shTone = mix(feltAlb * vec3(0.58, 0.40, 0.37), mscat * vec3(1.10, 0.88, 0.82), 0.42);
    } else if (brightMask > 0.01) {
      vec3 oatSh = feltAlb * vec3(0.49, 0.44, 0.40);
      shTone = mix(shTone, oatSh, brightMask * 0.80);
    }
    shTone = max(shTone, vec3(0.0068, 0.0058, 0.0066));

    // Sculptural soft-box diffuse with gentle wool-fiber terminator feathering (softly masks creases)
    float feltFeather = (nap.x - 0.5) * (skin ? 0.075 : 0.115) + (microFuzzy - 0.5) * 0.055;
    float wrapNl = nlSoft * 0.64 + nlMacro * 0.36 + feltFeather;
    float keyDiff = smoothstep(-0.35, 0.82, wrapNl);
    float coreDiff = pow(clamp(keyDiff, 0.0, 1.0), 1.0);
    vec3 litCol = feltAlb * envKey * (1.025 + 0.085 * smoothstep(0.32, 0.92, nlSoft));
    vec3 darkCol = shTone * envSky * mix(vec3(0.80, 0.82, 0.90), vec3(1.06, 1.02, 0.97), skyF);
    vec3 color = mix(darkCol, litCol, coreDiff);

    // Gentle miniature tabletop fill & warm downward bounce
    color += feltAlb * vec3(0.070, 0.064, 0.059) * nlFill * (1.0 - coreDiff * 0.64);
    color += feltAlb * max(uBounceCol, vec3(0.060, 0.047, 0.037)) * downF * (0.45 + 0.42 * (1.0 - coreDiff));

    // Plush Velvet / Charlie Sheen grazing rim glow (R3's elegance + ~16% richer merino halo!)
    float fuzzMod = 0.76 + 0.30 * microFuzzy + 0.26 * fiberCov;
    float velvetBroad = pow(graze, 1.92) * fuzzMod;
    float fuzzRim     = pow(graze, 3.45) * (0.74 + 0.50 * microFuzzy + 0.32 * strayLight);
    float lightBias   = 0.38 + 0.62 * smoothstep(-0.40, 0.60, nlMacro);
    float topBias     = 0.75 + 0.25 * skyF;
    float sheenPow    = (velvetBroad * 0.46 + fuzzRim * 0.62) * lightBias * topBias;
    float sheenGain   = skin ? 0.72 : (hair ? 0.83 : (shoe ? 0.62 : 0.82));
    sheenGain *= mix(1.0, 0.62, darkMask);
    vec3 woolSheenCol = mix(
      feltAlb * vec3(1.27, 1.23, 1.16) + vec3(0.205, 0.185, 0.160),
      vec3(0.99, 0.96, 0.90),
      mix(0.52, 0.27, darkMask)
    ) * envKey;
    color = mix(color, max(color, woolSheenCol), clamp(sheenPow * sheenGain, 0.0, 0.85));

    // Subtle sunlit stray wool hair sparkles on lit surfaces (matte downy glints, zero plastic spec!)
    float downyCatch = smoothstep(0.18, 0.84, nlMacro) * strayLight * (skin ? 0.09 : mix(0.125, 0.058, darkMask));
    color = mix(color, max(color, woolSheenCol), downyCatch);

    return clamp(color, 0.0, 1.0);
  #elif ART_STYLE == 18
    // Matte Soft-Touch Designer Vinyl Toy (亲肤柔雾磨砂潮玩搪胶 · KAWS / Pop Mart matte edition):
    // Ultra-smooth toonN-dominant shading hides surface ripples even in extreme poses;
    // fine bead-blasted micro-texture, warm subsurface-like vinyl terminator scatter,
    // museum softbox lighting, and strictly restrained low-glare matte-satin roll-off.
    bool shoe = region == 3;
    vec3 dPdx = -dFdx(vV);
    vec3 dPdy = -dFdy(vV);
    vec3 dOdx = dFdx(p);
    vec3 dOdy = dFdy(p);

    float pScale = hair ? 0.52 : 1.0;
    vec3 pv = p * pScale;
    float pxFoot = (length(dOdx) + length(dOdy)) * pScale;
    float fineFade = 1.0 - smoothstep(0.0035, 0.015, pxFoot);
    float microFade = 1.0 - smoothstep(0.0018, 0.0085, pxFoot);

    // 1. Predominantly pre-smoothed toonN base (93%–96.5%) so extreme joint bends stay
    //    cast-vinyl smooth with zero faceted crease flicker or lumpy specular streaks.
    vec3 nBase = normalize(mix(n, geoN, skin ? 0.035 : (hair ? 0.09 : (shoe ? 0.14 : 0.065))));
    vec4 bead = vinylBeadGrain(pv);
    float finePowder = vnoise3(pv * 1400.0 + vec3(9.4, 17.2, 5.1));
    float beadBump = (skin ? 0.00018 : (hair ? 0.00028 : (shoe ? 0.00038 : 0.00034))) * pScale * fineFade;
    vec3 nf = feltPerturbNormal(nBase, dPdx, dPdy, dOdx, dOdy, bead.yzw * beadBump, 1.0);

    // 2. Collector-catalog museum lightbox 3-point softbox rig
    //    (sculptural overhead-left warm-neutral softbox + cool-pearl reflector bounce + back-edge separation)
    vec3 sL = normalize(uLight);
    vec3 keyDir  = normalize(mix(vec3(-0.52, 0.72, 0.46), sL, 0.40));
    vec3 fillDir = normalize(vec3(0.76, 0.18, 0.62));
    vec3 vRimDir = normalize(vec3(0.62, 0.48, -0.62));
    float nlMacro = dot(nBase, keyDir);
    float nlSoft  = dot(nf, keyDir);
    float nlFill  = clamp(dot(nBase, fillDir) * 0.5 + 0.5, 0.0, 1.0);
    float nlRim   = clamp(dot(nBase, vRimDir) * 0.5 + 0.5, 0.0, 1.0);
    float nv      = clamp(dot(nBase, v), 0.0, 1.0);
    float graze   = 1.0 - nv;
    float skyF    = clamp(dot(nBase, normalize(upDir)) * 0.5 + 0.5, 0.0, 1.0);
    float downF   = clamp(-dot(nBase, normalize(upDir)), 0.0, 1.0);

    // 3. Designer-toy powder-matte vinyl pigment calibration (creamy Pantone matte PVC, clean depth)
    float darkMask   = 1.0 - smoothstep(0.12, 0.28, value);
    float brightMask = smoothstep(0.70, 0.90, value);
    vec3 toyAlb = satBoost(alb, skin ? 0.99 : (hair ? 1.06 : 0.98));
    if (skin) {
      // Luminous matte Japanese soft-vinyl peach-ivory tone
      toyAlb = mix(toyAlb, toyAlb * vec3(1.03, 0.975, 0.935) + vec3(0.012, 0.005, 0.002), 0.32);
    } else if (brightMask > 0.01) {
      // Smooth matte alabaster/stone PVC (clean highlights, never clipped flat white)
      toyAlb = mix(toyAlb, toyAlb * vec3(0.895, 0.890, 0.868), brightMask * 0.78);
    } else if (darkMask > 0.01) {
      // Matte charcoal-slate PVC floor so dark garments still show crisp sculpted volume
      toyAlb = mix(toyAlb, max(toyAlb * 1.16, vec3(0.025, 0.027, 0.032)), darkMask * 0.68);
    }
    toyAlb = max(toyAlb, vec3(0.019, 0.020, 0.024));

    // Ultra-fine satin-matte soft-touch PVC micro-grain (baby-smooth silicone/PVC feel, zero orange-peel)
    float grainTone = ((bead.x - 0.5) * 0.55 + (finePowder - 0.5) * 0.45) * (0.25 + 0.75 * microFade);
    toyAlb *= 1.0 + grainTone * (skin ? 0.011 : (hair ? 0.018 : 0.022));

    // 4. Sculptural museum-softbox wrapped diffuse + translucent soft-vinyl terminator warmth
    vec3 envKey = mix(vec3(1.0), light * vec3(1.025, 1.005, 0.975), 0.40);
    vec3 envSky = mix(vec3(1.0), sky * vec3(0.92, 0.96, 1.05), 0.42);
    float nlMix = nlSoft * 0.58 + nlMacro * 0.42;
    float keyDiff = smoothstep(skin ? -0.34 : -0.26, 0.84, nlMix);
    keyDiff = mix(keyDiff, smoothstep(-0.08, 0.92, nlMix), 0.28);

    // Rich chromatic matte PVC core shadow (gives real solid figurine weight, never flat grey)
    vec3 vinylSh = mix(
      pow(max(toyAlb, vec3(0.005)), vec3(1.22, 1.24, 1.18)) * 0.40 + toyAlb * vec3(0.16, 0.175, 0.225),
      shade * vec3(0.76, 0.78, 0.88),
      0.30
    );
    if (skin) {
      // Warm coral-peach soft-vinyl shadow (signature KAWS/Pop Mart figurine warmth)
      vinylSh = mix(toyAlb * vec3(0.54, 0.35, 0.33), vinylSh * vec3(1.05, 0.88, 0.86), 0.32);
    } else if (brightMask > 0.01) {
      vinylSh = mix(vinylSh, toyAlb * vec3(0.47, 0.485, 0.535), brightMask * 0.80);
    }
    vinylSh = max(vinylSh, vec3(0.007, 0.008, 0.011));

    vec3 litCol  = toyAlb * envKey * (1.035 + 0.075 * smoothstep(0.32, 0.95, nlSoft));
    vec3 darkCol = vinylSh * envSky * mix(vec3(0.78, 0.82, 0.94), vec3(1.04, 1.03, 1.01), skyF);
    vec3 color   = mix(darkCol, litCol, keyDiff);

    // Translucent soft-vinyl subsurface terminator glow (makes skin & warm vinyl feel thick & tactile)
    float sssBand = exp(-pow((nlMacro + 0.06) / 0.36, 2.0)) * (1.0 - darkMask * 0.72);
    if (skin) {
      color += vec3(0.115, 0.044, 0.028) * sssBand * envKey;
    } else {
      color += toyAlb * vec3(0.085, 0.062, 0.052) * sssBand * envKey;
    }

    // Cool-pearl opposite reflector card bounce (classic toy-catalog dual-tone studio depth!)
    float fillZone = pow(nlFill, 1.35) * (1.0 - keyDiff * 0.76);
    color += (toyAlb * 0.65 + vec3(0.032, 0.038, 0.052)) * vec3(0.105, 0.122, 0.148) * fillZone;
    // Gentle warm tabletop bounce from studio cyclorama floor
    color += toyAlb * max(uBounceCol, vec3(0.058, 0.055, 0.052)) * downF * (0.42 + 0.44 * (1.0 - keyDiff));

    // 5. Soft-touch silicone/PVC powdery matte-satin roll-off (WIDE & LOW-GLARE — zero sharp shine!)
    vec3 hKey = normalize(keyDir + v);
    float nh = clamp(dot(nf, hKey), 0.0, 1.0);
    float satinExp = skin ? 5.2 : (hair ? 6.8 : (shoe ? 8.5 : 6.0));
    float satinAmt = skin ? 0.048 : (hair ? 0.072 : (shoe ? 0.082 : 0.058));
    float satinMask = pow(nh, satinExp) * smoothstep(-0.14, 0.46, nlMacro);
    vec3 satinTint = mix(toyAlb * 1.22 + vec3(0.068, 0.066, 0.064), vec3(0.95, 0.94, 0.92), 0.26) * envKey;
    color = mix(color, max(color, satinTint), clamp(satinMask * satinAmt * mix(1.0, 0.75, darkMask), 0.0, 0.15));

    // 6. Velvety soft-touch grazing peach/pearl rim wrap (separates limbs cleanly without glossy glare)
    float wrapRim = pow(graze, 2.35) * (0.36 + 0.64 * nlRim) * (0.66 + 0.34 * skyF);
    float rimGain = (skin ? 0.165 : (hair ? 0.195 : (shoe ? 0.175 : 0.180))) * mix(1.0, 0.56, darkMask);
    vec3 vRimCol = mix(toyAlb * 1.24 + vec3(0.105, 0.112, 0.128), vec3(0.93, 0.95, 0.99), 0.38);
    color = mix(color, max(color, vRimCol), clamp(wrapRim * rimGain, 0.0, 0.26));

    return clamp(color, 0.0, 1.0);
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
  #elif ART_STYLE == 13
    // Crisp angular editorial nose-bridge & under-lip graphic cast-shadow wedges (zero pink blush).
    vec2 nq = (headPt.xy - vec2(.001, .047)) / vec2(.0042, .0058);
    float noseWedge = 1. - smoothstep(-.08, .18, max(abs(nq.x + .42 * nq.y) - .42 + .24 * nq.y, abs(nq.y) - .95));
    vec2 lq = (headPt.xy - vec2(0., .016)) / vec2(.011, .0026);
    float lipShadow = (1. - smoothstep(.35, .95, length(lq))) * smoothstep(.045, .078, headPt.z);
    vec3 castPlum = vec3(.076, .028, .085); // #4E2E52 cool plum cast shadow
    lit = mix(lit, castPlum, front * clamp(noseWedge * .58 + lipShadow * .30, 0., .65));
  #elif ART_STYLE == 14
    // Indie-zine Risograph coral halftone cheek dots & fine indigo nose mark.
    float cheekDot = halftoneBreakup(gl_FragCoord.xy, blush * 0.68, 3.2, 0.7854) * smoothstep(0.20, 0.66, blush);
    lit = mix(lit, vec3(0.888, 0.107, 0.056), cheekDot * 0.52);
    vec2 rn = (headPt.xy - vec2(.001, .048)) / vec2(.0045, .0026);
    float rNose = 1. - smoothstep(.22, .92, length(rn + vec2(0., .32 * rn.x)));
    lit = mix(lit, vec3(0.006, 0.017, 0.076), rNose * front * 0.64);
  #elif ART_STYLE == 15
    // Clean concept-art facial warmth: subtle peach cheek flush + soft warm umber nose/lip cast.
    lit = mix(lit, vec3(0.82, 0.34, 0.24), blush * 0.24);
    vec2 cn = (headPt.xy - vec2(.001, .047)) / vec2(.0045, .0042);
    float cNose = 1. - smoothstep(.15, .95, length(cn + vec2(0., .28 * cn.x)));
    vec2 cl = (headPt.xy - vec2(0., .017)) / vec2(.0105, .0024);
    float cLip = (1. - smoothstep(.32, .95, length(cl))) * smoothstep(.045, .078, headPt.z);
    lit = mix(lit, vec3(0.24, 0.10, 0.065), front * clamp(cNose * 0.42 + cLip * 0.24, 0., 0.52));
  #elif ART_STYLE == 16
    // Fashion Ink lookbook portrait: zero pink cheek blush; crisp small angular ink-shadow
    // wedge under nose & lower lip.
    vec2 fn = (headPt.xy - vec2(.001, .047)) / vec2(.0038, .0054);
    float fNose = 1. - smoothstep(-.06, .14, max(abs(fn.x + .44 * fn.y) - .40 + .24 * fn.y, abs(fn.y) - .92));
    vec2 fl = (headPt.xy - vec2(0., .016)) / vec2(.0095, .0022);
    float fLip = (1. - smoothstep(.30, .86, length(fl))) * smoothstep(.045, .078, headPt.z);
    lit = mix(lit, vec3(0.012, 0.010, 0.009), front * clamp(fNose * 0.72 + fLip * 0.48, 0., 0.76));
  #elif ART_STYLE == 17
    // Japanese miniature needle-felted doll portrait: soft rosy felted wool cheek blush
    // (modulated by fine wool grain) + ultra-subtle eye-bead pin dimple softness.
    float wBlushTex = 0.78 + 0.32 * vnoise3(vObjPos * 145.0 + vec3(2.3, 6.1, 4.7));
    lit = mix(lit, vec3(0.86, 0.34, 0.27), clamp(blush * 0.35 * wBlushTex, 0.0, 0.40));
    vec2 eyePin = (vec2(abs(headPt.x), headPt.y) - vec2(0.032, 0.069)) / vec2(0.014, 0.017);
    float pinDimple = front * (1.0 - smoothstep(0.32, 1.15, length(eyePin)));
    lit *= 1.0 - pinDimple * vec3(0.11, 0.14, 0.15);
  #elif ART_STYLE == 18
    // Designer matte vinyl toy portrait: ultra-smooth airbrushed peach cheek mist
    // and subtle sculpted vinyl brow/nose warmth (zero blotches, zero harsh ink).
    lit = mix(lit, vec3(0.88, 0.42, 0.36), clamp(blush * 0.24, 0.0, 0.26));
    vec2 vNose = (headPt.xy - vec2(0.0, 0.045)) / vec2(0.008, 0.005);
    float noseSoft = front * (1.0 - smoothstep(0.25, 1.05, length(vNose)));
    lit *= 1.0 - noseSoft * vec3(0.045, 0.055, 0.060);
  #endif
}
#endif
`;
