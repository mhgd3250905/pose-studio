// Studio joint angles (degrees). Both rigs mirror the same anatomical channels.
// This deliberate support shape is separate from the relaxed flat-palm preset.
export const footwork = {
  thumb: [10.87, -7, -6, 35, 0],
  index: [-52.57, 0, 0, 4],
  middle: [-52.89, 0, 0, 0],
  ring: [-48.30, 0, 0, -2],
  pinky: [-37.52, 0, 0, -5],
};

// Next 04 in wrist axes. Fit to the proximal pads, thumb and palm heel
// on its rigid surface. The wrist is about 85 mm above the floor.
export const arch04 = { roll: -2.03, slope: 48.62, height: .0852 };

// Centroid of the lower index/middle knuckle pads in wrist-local metres.
export const padOffsets04 = {
  leftHand: [.10684, -.00823, .00998],
  rightHand: [-.10684, -.00823, .00998],
};
