// The online first release permits only these built-in, single-frame bases.
export const staticBases = Object.freeze([
  'base-tpose','base-apose','base-star','base-sit','bboy-stand',
  'bboy-airchair-a','bboy-airchair-b','bboy-sanjiaocheng','bboy-handstand','bboy-onehand',
]);
export const motionFields = Object.freeze(['sequence','timeline','cameraTrack','cameras','keyframes','frames']);
export function isStillProject(payload) {
  return staticBases.includes(payload?.base) && motionFields.every(key=>payload[key]==null);
}
