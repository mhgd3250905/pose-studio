// Exact site-relative paths only. Neither the wardrobe catalog nor files
// added to site/ can grant public access. Three and hair have separate routes.
const assets = new Set([
  'view-stage.js', 'view-body.js', 'view-codec.js', 'body-transfer.js',
  'vendor/addons/OrbitControls.js', 'vendor/addons/GLTFLoader.js',
  'vendor/addons/BufferGeometryUtils.js', 'vendor/addons/meshopt_decoder.module.js',
  'agent-world.js', 'world-lighting.js', 'world-objects.js', 'photo-scenes.js',
  'toon-r6.js', 'ssoutline.js', 'art-catalog.js', 'art-media.js', 'art-summer.js', 'art-court.js',
  'hair-catalog.js', 'hair-finish.js', 'hair-buzz.js', 'hair-street.js', 'face-expr.js',
  'studio-state.js', 'wardrobe.js', 'wardrobe-drape.js', 'wardrobe-hip.js',
  'wardrobe-palettes.js', 'wardrobe-finish.js',
  'photo-stages.js', 'stage-graffiti.js', 'stage-felt.js', 'stage-suede-dohyo.js',
  'art-primitives.js', 'jointcorr-elbow.js',
  'finger-rig.js', 'footwork.js', 'wristfix-r3.js', 'scapula03.js', 'jointfix.js',
  'jointcorr.js', 'jointcorr-knee.js', 'jointcorr-hipabd.js', 'jointcorr-shoulder.js',
  'jointcorr-scap.js', 'jointcorr-crossbody.js', 'jointcorr-waist.js', 'jointcorr-spine.js',
  'jointcorr-forefoot.js', 'jointtwist-neck.js', 'jointtwist-spine.js', 'jointtwist-limb.js',
  // tissue.js statically imports its drag preview math even during playback.
  'tissue.js', 'tissue-edit.js', 'tissue-playback.js', 'tissue-static.js', 'tissue-skin.js',
  'tissue-arm.js', 'tissue-foot.js', 'tissue-leg.js', 'tissue-trunk.js', 'tissue-hip.js',
  'tissue-waist.js', 'tissue-flexion.js', 'tissue-thigh-twist.js', 'tissue-roll-normals.js',
  'tissue-thigh.js', 'tissue-spine.js', 'tissue-glute.js', 'tissue-nape.js', 'tissue-neck.js',
  'model/wardrobe/index.json', 'model/wardrobe/body-next3.glb',
  ...[
    'next3/fitted-tee', 'next3/fitted-tank', 'next3/fitted-long', 'next3/puffer-jacket', 'next3/oversized-long', 'next3/jumpsuit',
    'next3/loose-pants', 'next3/parachute-pants', 'next3/baggy-denim', 'next3/loose-shorts',
    'next3/flow-shoes', 'next3/retro-runner', 'next3/court-af', 'next3/shell-toe',
    // Next 03 retains these five Next 02 cuts and twelve original garments.
    'next2/tank', 'next2/box-tee', 'next2/shorts', 'next2/barrel-pants', 'next2/low-sneakers',
    'tee', 'sweatshirt', 'jacket', 'raglan', 'joggers', 'wide-pants', 'cargo-pants',
    'track-pants', 'denim-pants', 'high-tops', 'chunky-runners', 'boots',
  ].map(name => `model/wardrobe/${name}.glb`),
]);

export function isViewerAsset(relative) {
  return assets.has(relative);
}

// Derive the virtual transfer routes from the same explicit allowlist.
export const garments = [...assets].filter(path=>path.endsWith('.glb') && !path.endsWith('/body-next3.glb'));
const transfers = new Map(garments.map(path=>[path.replace(/\.glb$/,'.bin'),path]));
export function garmentSource(relative) {
  return transfers.get(relative);
}
