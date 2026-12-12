// Four-point support with straight arms and flexed forefeet.
export const pushUp = {
  v: 1, b: 'base-tpose', a: 'base-tpose', f: 0, p: [0, -0.5825, 0],
  q: {
    pelvis: [0.6067, 0, 0, 0.7949],
    leftUpperArm: [0, -0.7071, 0, 0.7071], rightUpperArm: [0, 0.7071, 0, 0.7071],
    leftForearm: [0, -0.0087, 0, 1], rightForearm: [0, 0.0087, 0, 1],
    leftHand: [0.0053, 0.0069, 0.6067, 0.7949], rightHand: [0.0053, -0.0069, -0.6067, 0.7949],
    leftFoot: [-0.1797, 0, 0, 0.9837], rightFoot: [-0.1797, 0, 0, 0.9837],
    leftToe: [-0.454, 0, 0, 0.891], rightToe: [-0.454, 0, 0, 0.891],
  },
};
