const DEG = 180 / Math.PI;

export function forefootCorrectionWeights(config, quaternions) {
  return config.targets.map(({ side }) => {
    const q = quaternions[config.sides[side].src];
    if (!q) return 0;
    // The hinge's negative X pitch lifts the toes. Pick the same hemisphere for q and -q.
    const sign = q[3] < 0 ? -1 : 1;
    const lift = -2 * Math.atan2(sign * q[0], sign * q[3]) * DEG;
    const t = Math.max(0, Math.min(1, (lift - config.fadeStart) / (config.fullAngle - config.fadeStart)));
    return t * t * (3 - 2 * t);
  });
}
