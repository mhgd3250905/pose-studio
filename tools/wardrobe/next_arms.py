"""Bilateral upper-limb sculpt on the shared world-space T pose (metres)."""
import numpy as np

from next_surface import bell, ramp


def sculpt(points):
    """Apply the same continuous displacement to both sides of each armhole."""
    out = points.copy()
    x, y, z = (points * 1000.).T
    u = np.abs(x)
    # Compact support leaves the neck, hand cuffs and lower body bit-identical.
    mask = ramp(u, 118, 172) * (1 - ramp(u, 562, 626))
    mask *= ramp(y, 1240, 1320) * (1 - ramp(y, 1447, 1470))
    mask *= 1 - ramp(np.abs(z), 80, 108)
    top = ramp(y, 1350, 1400)
    low = 1 - ramp(y, 1309, 1352)
    front = ramp(z, -7, 39)
    back = 1 - ramp(z, -55, -10)

    # Flatten the cap slightly, then roll from the acromion into the lateral
    # deltoid. The anterior and posterior insertions end at different heights.
    dx = -2.8 * bell(u, 188, 39) * top
    dy = top * (-3.7 * bell(u, 161, 30) + 2.3 * bell(u, 205, 32)
                - 3.5 * bell(u, 268, 33))
    dz = (back - front) * (4.6 * bell(u, 178, 41) + 3.8 * bell(u, 262, 45))
    dz += 1.7 * front * bell(u, 223, 29) - 1.3 * back * bell(u, 232, 36)

    # Biceps belly tapers toward the inner elbow. Keep the triceps longer,
    # with a narrow tendinous transition into the olecranon.
    dz += front * (3.0 * bell(u, 344, 43) - 3.6 * bell(u, 410, 34))
    dz += back * (-1.9 * bell(u, 329, 53) + 2.9 * bell(u, 400, 36)
                  - 3.0 * bell(u, 444, 14) * bell(y, 1352, 17))
    dy += (low - top) * (3.0 * bell(u, 341, 66) + 5.3 * bell(u, 421, 41))
    dy += (top - low) * 2.6 * bell(u, 445, 14) * bell(z, -22, 28)

    # The two forearm masses peak out of phase; avoid a circular tube or
    # constant-radius bulge around the elbow. Fade out before wrist twists.
    dy += 1.4 * top * bell(u, 481, 32) + 2.6 * low * bell(u, 469, 32)
    dy += (low - top) * 2.2 * bell(u, 568, 53)
    dz += front * (2.3 * bell(u, 513, 40) - 1.7 * bell(u, 574, 43))
    dz += back * (2.4 * bell(u, 503, 54) - 1.0 * bell(u, 553, 59) * bell(y, 1330, 15))

    out += np.column_stack((np.sign(x) * dx, dy, dz)) * (mask[:, None] * .001)
    return out
