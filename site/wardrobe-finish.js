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
    #ifdef FLOW_PUFFER
    // Sleek lightweight stand-collar puffer: high-clarity horizontal quilted down baffle seams
    // (crisp stitched core + recessed valley AO + upper-pillow satin light catch so baffles read clearly
    // on both dark & light fabrics across all 16 art styles), full-length matte zipper & hand pockets.
    float x = abs(mm.x), h = mm.y;
    float front = smoothstep(35.0, 72.0, mm.z);
    float torsoZone = (1.0 - smoothstep(195.0, 232.0, x)) * (1.0 - span(mm.x, -7.5, 7.5) * front);
    float sleeveZone = smoothstep(236.0, 265.0, x) * smoothstep(22.0, 28.0, hem.y);

    // Distance to nearest torso (pitch 78mm: 1028..1340) & sleeve (pitch 72mm: 292..580) quilt seam
    float tSpan = smoothstep(970.0, 995.0, h) * (1.0 - smoothstep(1355.0, 1390.0, h)) * torsoZone;
    float dt1 = h - 1028.0, dt2 = h - 1106.0, dt3 = h - 1184.0, dt4 = h - 1262.0, dt5 = h - 1340.0;
    float tSeam = (tape(dt1, 2.2) + tape(dt2, 2.2) + tape(dt3, 2.2) + tape(dt4, 2.2) + tape(dt5, 2.2)) * tSpan;
    float tValley = (exp(-dt1*dt1/72.0) + exp(-dt2*dt2/72.0) + exp(-dt3*dt3/72.0)
                   + exp(-dt4*dt4/72.0) + exp(-dt5*dt5/72.0)) * tSpan;
    // Subtle underside shadow above seam (+7mm) & broad soft pillow-crest light catch below seam (-14mm)
    float tUnder = (exp(-(dt1-6.5)*(dt1-6.5)/95.0) + exp(-(dt2-6.5)*(dt2-6.5)/95.0) + exp(-(dt3-6.5)*(dt3-6.5)/95.0)
                  + exp(-(dt4-6.5)*(dt4-6.5)/95.0) + exp(-(dt5-6.5)*(dt5-6.5)/95.0)) * tSpan;
    float tSheen = (exp(-(dt1+14.0)*(dt1+14.0)/340.0) + exp(-(dt2+14.0)*(dt2+14.0)/340.0) + exp(-(dt3+14.0)*(dt3+14.0)/340.0)
                  + exp(-(dt4+14.0)*(dt4+14.0)/340.0) + exp(-(dt5+14.0)*(dt5+14.0)/340.0)) * tSpan;

    float ds1 = x - 292.0, ds2 = x - 364.0, ds3 = x - 436.0, ds4 = x - 508.0, ds5 = x - 580.0;
    float sSeam = (tape(ds1, 2.1) + tape(ds2, 2.1) + tape(ds3, 2.1) + tape(ds4, 2.1) + tape(ds5, 2.1)) * sleeveZone;
    float sValley = (exp(-ds1*ds1/64.0) + exp(-ds2*ds2/64.0) + exp(-ds3*ds3/64.0)
                   + exp(-ds4*ds4/64.0) + exp(-ds5*ds5/64.0)) * sleeveZone;
    float sSheen = (exp(-(ds1-13.0)*(ds1-13.0)/300.0) + exp(-(ds2-13.0)*(ds2-13.0)/300.0) + exp(-(ds3-13.0)*(ds3-13.0)/300.0)
                  + exp(-(ds4-13.0)*(ds4-13.0)/300.0) + exp(-(ds5-13.0)*(ds5-13.0)/300.0)) * sleeveZone;

    float quiltSeam = clamp(tSeam + sSeam, 0.0, 1.0);
    float quiltValley = clamp(tValley + sValley, 0.0, 1.0);
    float quiltSheen = clamp(tSheen + sSheen, 0.0, 1.0);

    float armSeam = tape(x - 216.0 + 0.14 * (h - 1310.0), 1.8) * smoothstep(1230.0, 1265.0, h) * smoothstep(38.0, 48.0, hem.x);
    float collarBase = tape(hem.x - 40.5, 2.0) * (1.0 - span(mm.x, -7.5, 7.5) * front);
    float zipTrack = tape(mm.x, 2.6) * front * smoothstep(3.0, 8.0, hem.x);
    float zipPlacket = (tape(mm.x - 8.5, 1.1) + tape(mm.x + 8.5, 1.1)) * front
                     * smoothstep(6.0, 12.0, hem.x) * smoothstep(10.0, 16.0, hem.y);
    float pSlash = x - 98.0 - 0.16 * (h - 994.0);
    float handPocket = tape(pSlash, 2.4) * span(h, 994.0, 1118.0) * smoothstep(16.0, 52.0, mm.z);
    float zipPull = span(h, 1450.0, 1467.0) * span(mm.x, -4.2, 4.2) * front;
    vec2 tag = mm.xy - vec2(68.0, 1304.0);
    tag.x -= tag.y * 0.45;
    float cuff = smoothstep(596.0, 614.0, x);
    float hemBind = smoothstep(18.0, 10.0, hem.y) * (1.0 - smoothstep(200.0, 240.0, x));
    float collarBind = smoothstep(10.0, 4.0, hem.x);

    // Light fabrics get crisp ink-dark stitch cores; dark fabrics keep clean albedo for style-accurate shading,
    // while pufferLine + pufferSheen carve crisp stitched quilt seams cleanly after style shading (works in ALL 16 styles!).
    float seamInk = quiltSeam * mix(0.0, 0.36, light) + collarBase * mix(0.0, 0.30, light);
    mark = clamp(front * span(tag.x, -18.0, 2.0) * tape(tag.y, 4.2) * 0.85 + zipPull * 0.85 + seamInk, 0.0, 1.0);
    accent = front * span(tag.x, 7.0, 15.0) * tape(tag.y, 4.2)
           + tape(pSlash, 3.0) * span(h, 1108.0, 1118.0) * smoothstep(16.0, 52.0, mm.z);
    value = 1.0 - 0.24 * quiltSeam - 0.16 * quiltValley - 0.12 * clamp(tUnder, 0.0, 1.0)
          - 0.20 * armSeam - 0.26 * collarBase
          - 0.34 * zipTrack - 0.14 * zipPlacket - 0.32 * handPocket
          - 0.12 * (cuff * band.y + hemBind + collarBind);
    float pufferSeamLine = clamp(quiltSeam * 0.95 + quiltValley * 0.24 + clamp(tUnder, 0.0, 1.0) * 0.14
                         + zipTrack * 0.85 + collarBase * 0.72 + handPocket * 0.75 + armSeam * 0.55, 0.0, 1.0);
    float pufferCrest = quiltSheen;
    float pufferIsLight = light;
    #elif defined(FLOW_OVERSIZED)
    // Relaxed boxy athletic streetwear pullover: crisp angled shoulder-chest contrast wedges,
    // vertical side-torso contrast panels down to upper-hip hem, dropped-shoulder seam,
    // clean ribbed crew neck & wrist cuffs, and twin-needle hem stitching.
    float x = abs(mm.x), h = mm.y;
    float front = smoothstep(20.0, 58.0, mm.z);
    float flankSide = smoothstep(112.0, 144.0, x) * (1.0 - smoothstep(206.0, 236.0, x));

    // Shoulder-chest angled contrast wedge stripe (inspired by classic street athletic pullovers)
    float yWedge = 1412.0 - 0.42 * x;
    float wedgeW = mix(3.5, 14.0, smoothstep(82.0, 195.0, x));
    float wedgeSpan = smoothstep(78.0, 92.0, x) * (1.0 - smoothstep(196.0, 212.0, x)) * front * smoothstep(20.0, 28.0, hem.x);
    float shWedge = (1.0 - smoothstep(wedgeW - 1.4, wedgeW + 1.4, abs(h - yWedge))) * wedgeSpan;
    float shWedgeEdge = tape(abs(h - yWedge) - wedgeW, 1.4) * wedgeSpan;

    // Vertical flank side-insert contrast panel running cleanly down to the upper-hip hem
    // (angled slightly forward so a crisp contrast edge flashes along front 3/4 views too)
    float sideHalfW = mix(28.0, 15.0, smoothstep(900.0, 1195.0, h));
    float sideZ = mm.z - 8.0;
    float sideSpan = flankSide * (1.0 - smoothstep(1182.0, 1204.0, h)) * smoothstep(5.0, 9.0, hem.y);
    float sidePanel = (1.0 - smoothstep(sideHalfW - 1.6, sideHalfW + 1.6, abs(sideZ))) * sideSpan;
    float sideEdge = tape(abs(sideZ) - sideHalfW, 1.5) * sideSpan;

    float dropSeam = tape(x - 214.0 + 0.14 * (h - 1300.0), 1.6) * smoothstep(1210.0, 1250.0, h) * smoothstep(30.0, 40.0, hem.x);
    float cuff = smoothstep(594.0, 612.0, x);
    float cuffSeamLine = tape(x - 594.0, 1.5) * smoothstep(14.0, 20.0, hem.y);
    float hemTwin = (tape(hem.y - 19.0, 1.4) + tape(hem.y - 14.5, 1.0)) * (1.0 - smoothstep(200.0, 238.0, x));
    float neckRib = tape(hem.x - 15.0, 1.4);

    float contrastPanel = clamp(shWedge + sidePanel, 0.0, 1.0);
    vec3 contrastAlb = mix(vec3(0.88, 0.87, 0.84), vec3(0.065, 0.080, 0.11), smoothstep(0.45, 0.68, light));
    vec3 contrastShc = mix(vec3(0.56, 0.56, 0.62), vec3(0.028, 0.036, 0.052), smoothstep(0.45, 0.68, light));
    alb = mix(alb, contrastAlb, contrastPanel);
    shc = mix(shc, contrastShc, contrastPanel);

    float oversizedSeam = clamp(shWedgeEdge + sideEdge + dropSeam + cuffSeamLine + hemTwin + neckRib, 0.0, 1.0);
    mark = 0.0;
    accent = 0.0;
    value = 1.0 - 0.18 * oversizedSeam - 0.08 * cuff * band.y - 0.06 * band.x;
    #elif defined(FLOW_JUMPSUIT)
    // Iconic one-piece martial-arts training jumpsuit (Game of Death silhouette):
    // bold continuous contrast stripe from collar across outer shoulder/sleeve to wrist cuff,
    // bold continuous contrast stripe from underarm down outer torso, hip & outer leg to ankle cuff,
    // full center-front zipper with pull tab, stand-collar stitch & ribbed wrist/ankle cuffs.
    float x = abs(mm.x), h = mm.y;
    float front = smoothstep(24.0, 60.0, mm.z);
    float back = smoothstep(-24.0, -60.0, mm.z);

    // 1. Continuous shoulder-to-wrist outer arm stripe along top-outer ridge
    float armZ = mix(2.0, -9.0, smoothstep(92.0, 240.0, x)) - 15.0 * exp(-pow((x - 445.0) / 85.0, 2.0));
    float armTop = smoothstep(1344.0, 1370.0, h + 0.045 * (x - 260.0));
    float armMask = armTop * smoothstep(82.0, 96.0, x) * smoothstep(25.0, 31.0, hem.x) * smoothstep(15.0, 19.0, hem.y);
    float armStripe = (1.0 - smoothstep(10.6, 12.4, abs(mm.z - armZ))) * armMask;
    float armStripeEdge = tape(abs(mm.z - armZ) - 11.5, 1.25) * armMask;

    // 2. Continuous armpit-to-ankle outer torso & outer leg stripe (tracks calf centerline cleanly)
    float flankZ = 10.0 - 27.0 * (1.0 - smoothstep(320.0, 520.0, h)) - 11.0 * exp(-pow((h - 360.0) / 75.0, 2.0));
    float outerFlank = smoothstep(88.0, 104.0, x) * (1.0 - smoothstep(188.0, 212.0, x));
    float sideMask = outerFlank * (1.0 - smoothstep(1258.0, 1278.0, h)) * smoothstep(15.0, 19.0, hem.y);
    float sideHalfW = mix(10.0, 13.0, smoothstep(140.0, 480.0, h));
    float sideStripe = (1.0 - smoothstep(sideHalfW - 1.0, sideHalfW + 1.0, abs(mm.z - flankZ))) * sideMask;
    float sideStripeEdge = tape(abs(mm.z - flankZ) - sideHalfW, 1.25) * sideMask;

    // 3. Full center-front zipper (stand collar down past waist), pull tab, collar seam & cuffs
    float zipTrack = tape(mm.x, 2.5) * front * smoothstep(2.0, 6.0, hem.x) * smoothstep(932.0, 942.0, h);
    float zipPlacket = (tape(mm.x - 8.5, 1.0) + tape(mm.x + 8.5, 1.0)) * front
                     * smoothstep(5.0, 10.0, hem.x) * smoothstep(936.0, 946.0, h);
    float zipPull = span(h, 1438.0, 1456.0) * span(mm.x, -4.0, 4.0) * front;
    float collarBase = tape(hem.x - 28.5, 1.6) * (1.0 - span(mm.x, -7.0, 7.0) * front);
    float cuffStitch = tape(hem.y - 16.5, 1.35) * smoothstep(11.0, 15.0, hem.y);
    float backCenter = tape(mm.x, 1.3) * back * smoothstep(28.0, 36.0, hem.x) * smoothstep(825.0, 845.0, h);

    // Rich jet-black stripe & zipper on bright/yellow/light colors; crisp warm-white on dark colors
    float contrastStripe = clamp(armStripe + sideStripe, 0.0, 1.0);
    float isBright = smoothstep(0.18, 0.42, dot(alb, vec3(0.21, 0.72, 0.07)));
    vec3 jsContrastAlb = mix(vec3(0.86, 0.85, 0.80), vec3(0.032, 0.034, 0.042), isBright);
    vec3 jsContrastShc = mix(vec3(0.54, 0.54, 0.58), vec3(0.012, 0.013, 0.018), isBright);
    alb = mix(alb, jsContrastAlb, clamp(contrastStripe + zipTrack * 0.90 + zipPull, 0.0, 1.0));
    shc = mix(shc, jsContrastShc, clamp(contrastStripe + zipTrack * 0.90 + zipPull, 0.0, 1.0));

    float jumpsuitSeam = clamp(
      (armStripeEdge + sideStripeEdge) * 0.55 + zipTrack * 0.85 + zipPlacket * 0.45
      + collarBase * 0.75 + cuffStitch * 0.55 + backCenter * 0.40, 0.0, 1.0);
    mark = 0.0;
    accent = 0.0;
    value = 1.0 - 0.22 * jumpsuitSeam - 0.07 * band.y - 0.05 * band.x;
    #else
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
    #endif
  #else
    #ifdef FLOW_DENIM
    // Classic 5-pocket heavyweight baggy fashion denim: clean vintage thigh/knee wash fade,
    // fine diagonal denim twill, curved scoop pockets + right coin pocket + copper rivets,
    // J-stitch zip fly, back V-yoke + pentagonal patch pockets + red tab & wide chain-stitched hem.
    float ax = abs(mm.x), h = mm.y;
    float front = smoothstep(20.0, 58.0, mm.z);
    float back = smoothstep(-20.0, -58.0, mm.z);
    float rightFront = smoothstep(0.0, -22.0, mm.x) * front;
    float outerFlank = smoothstep(115.0, 148.0, ax) * smoothstep(22.0, 30.0, hem.y);

    // Clean subtle 45-deg denim twill weave + tasteful editorial front-thigh/knee vintage wash fade
    float twill = sin((mm.x + h) * 1.05) * (0.65 + 0.35 * sin((mm.z - h) * 0.80));
    float frontWash = exp(-pow((ax - 98.0) / 54.0, 2.0)) * exp(-pow((h - 595.0) / 225.0, 2.0)) * smoothstep(40.0, 96.0, mm.z);
    float backWash = exp(-pow((ax - 74.0) / 48.0, 2.0)) * exp(-pow((h - 865.0) / 70.0, 2.0)) * smoothstep(-45.0, -90.0, mm.z);
    float denimWash = clamp((frontWash * 0.52 + backWash * 0.24) * mix(1.0, 0.30, light), 0.0, 0.56);

    // Waistband, 5 belt loops & center-front metallic shank button
    float wbSeam = tape(h - 994.0, 1.5);
    float wbTop = tape(hem.x - 4.0, 1.3);
    float topBtn = (1.0 - smoothstep(6.2, 7.6, length(vec2(mm.x, h - 1012.0)))) * front;
    float loopH = span(h, 991.0, 1028.0);
    float beltLoops = clamp((span(ax, 59.0, 69.0) * front
                    + span(mm.z, -5.0, 5.0) * smoothstep(105.0, 125.0, ax)
                    + span(mm.x, -5.5, 5.5) * back) * loopH, 0.0, 1.0);

    // Curved front scoop pockets + iconic right-side 5th coin pocket + copper rivets
    float scoopR = length(vec2(ax - 152.0, h - 996.0));
    float fpEdge = tape(scoopR - 68.0, 2.1) * span(h, 916.0, 994.0) * smoothstep(74.0, 86.0, ax) * front;
    float fpStitch = tape(scoopR - 62.5, 1.35) * span(h, 922.0, 994.0) * smoothstep(80.0, 92.0, ax) * front;
    float coinTop = tape(h - 970.0, 1.6) * span(ax, 92.0, 134.0) * rightFront;
    float coinSides = (tape(h - 932.0, 1.35) * span(ax, 94.0, 132.0)
                    + (tape(ax - 93.0, 1.35) + tape(ax - 133.0, 1.35)) * span(h, 932.0, 970.0)) * rightFront;
    float rivets = clamp(
      (1.0 - smoothstep(2.6, 3.6, length(vec2(ax - 85.0, h - 988.0)))) * front
      + (1.0 - smoothstep(2.3, 3.2, length(vec2(ax - 94.0, h - 968.0)))) * rightFront
      + (1.0 - smoothstep(2.3, 3.2, length(vec2(ax - 132.0, h - 968.0)))) * rightFront, 0.0, 1.0);

    // Classic front J-stitch zip fly
    float flyCenter = tape(mm.x, 1.7) * span(h, 838.0, 994.0) * front;
    float flyJ = clamp(
      tape(mm.x + 21.0, 1.45) * span(h, 876.0, 994.0) * front
      + tape(length(vec2(mm.x, h - 876.0)) - 21.0, 1.45) * step(mm.x, 1.0) * step(h, 876.5) * front, 0.0, 1.0);

    // Back V-shaped denim yoke + center-back seam + classic pentagonal back patch pockets + modern twin chevron stitch
    float yokeY = 948.0 + 0.16 * ax;
    float backYoke = (tape(h - yokeY, 1.4) + tape(h - yokeY - 4.2, 1.1)) * back;
    float backCenter = tape(mm.x, 1.7) * span(h, 812.0, 994.0) * back;
    float backCenterSt = tape(mm.x - 4.0, 1.1) * span(h, 812.0, 994.0) * back;
    float pDx = abs(ax - 71.0);
    float pBot = 812.0 + 0.47 * pDx;
    float inBackPkt = step(pDx, 47.0) * step(h, 928.0) * step(pBot, h) * back;
    float bpEdge = (tape(h - 928.0, 1.9) * step(pDx, 48.0)
                  + tape(pDx - 47.0, 1.5) * span(h, 834.0, 928.0)
                  + tape(h - pBot, 1.6) * step(pDx, 47.5)) * back;
    float bpStitch = (tape(h - 923.5, 1.2) * step(pDx, 46.5)
                    + (tape(h - (878.0 - 0.36 * pDx), 1.35) + tape(h - (871.0 - 0.36 * pDx), 1.35)) * step(pDx, 43.0) * inBackPkt) * back;
    float denimRedTab = step(mm.x, 0.0) * span(ax, 115.0, 125.0) * span(h, 895.0, 908.0) * back;

    // Flat-felled outer side seam & wide open chain-stitched denim hem
    float sideSeam = tape(mm.z - 2.0, 1.6) * outerFlank * (1.0 - step(994.0, h));
    float sideStitch = tape(mm.z + 3.2, 1.2) * outerFlank * (1.0 - step(994.0, h));
    float hemChain = (tape(hem.y - 19.0, 1.6) + tape(hem.y - 14.5, 1.05)) * smoothstep(10.0, 14.0, hem.y);

    float denimStitch = clamp(wbSeam + wbTop + fpStitch + coinSides + flyJ + backYoke + backCenterSt + bpStitch + sideStitch + hemChain, 0.0, 1.0);
    float denimGroove = clamp(fpEdge + coinTop + flyCenter + backCenter + bpEdge + sideSeam + beltLoops * 0.25, 0.0, 1.0);
    float denimHardware = clamp(topBtn + rivets, 0.0, 1.0);
    // Warm tobacco-gold thread on blue/indigo/black denims; clean charcoal-brown stitch on very light washes
    vec3 denimThreadCol = mix(vec3(0.56, 0.36, 0.14), vec3(0.18, 0.14, 0.10), smoothstep(0.32, 0.62, light));

    mark = 0.0;
    accent = 0.0;
    value = 1.0 + 0.016 * twill + 0.025 * inBackPkt + 0.03 * beltLoops
          - 0.28 * denimGroove - 0.08 * band.y;
    #elif defined(FLOW_PARACHUTE)
    // Wide open-hem parachute cut: double-needle outer seam, slash pocket,
    // minimalist side cargo pocket with flap, articulated front knee tucks & wide hem stitch.
    float s = mm.x, h = mm.y;
    float outerSide = smoothstep(105.0, 142.0, mm.z) * smoothstep(26.0, 34.0, hem.y);
    float hipSide = smoothstep(95.0, 125.0, mm.z);
    float slash = s - 32.0 - 0.38 * (h - 848.0);
    float pocket = tape(slash, 3.2) * span(h, 848.0, 960.0) * hipSide;
    float sideSeam = (tape(s - 2.2, 1.0) + tape(s + 2.2, 1.0)) * outerSide;
    float cargoPatch = span(s, -40.0, 44.0) * span(h, 608.0, 748.0) * outerSide;
    float cargoBorder = (tape(h - 608.0, 1.5) * span(s, -41.0, 45.0)
                      + tape(h - 748.0, 1.3) * span(s, -42.0, 46.0)
                      + (tape(s + 40.0, 1.4) + tape(s - 44.0, 1.4)) * span(h, 608.0, 748.0)) * outerSide;
    float cargoFlap = tape(h - 712.0, 2.6) * span(s, -42.0, 46.0) * outerSide;
    float frontKnee = smoothstep(10.0, 48.0, s) * smoothstep(64.0, 96.0, mm.z);
    float kneeTucks = (tape(h - 544.0, 1.6) + tape(h - 466.0, 1.6)) * frontKnee;
    float hemStitch = tape(hem.y - 22.0, 1.3) * smoothstep(16.0, 20.0, hem.y);
    mark = 0.0;
    accent = span(s, 28.0, 42.0) * tape(h - 848.0, 2.2) * hipSide
           + span(s, 28.0, 42.0) * tape(h - 712.0, 3.0) * outerSide;
    value = 1.0 + 0.09 * cargoPatch - 0.46 * pocket - 0.36 * cargoFlap
          - 0.22 * cargoBorder - 0.17 * sideSeam - 0.20 * kneeTucks
          - 0.15 * hemStitch - 0.06 * band.y;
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
  #endif
  alb = mix(alb*value,ink,mark);
  shc = mix(shc*value,ink*0.55,mark);
  alb = mix(alb,vec3(0.87,0.29,0.094),accent);
  shc = mix(shc,vec3(0.51,0.12,0.056),accent);
#endif
`;
