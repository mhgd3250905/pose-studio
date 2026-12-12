"""Next 03 bind sculpt, in millimetres on the continuous quad body."""
import numpy as np
from next_surface import bell, ramp


def sculpt_hip(points, strips):
    """Reshape the two lateral arcs. Preserve the lumbar, groin and leg anchors.

    Each column follows one meridian from the rib side onto the ipsilateral
    thigh. The two sides share only the excluded midline and saddle. Keep
    the row heights and skinning intact for the moving tissue cages.
    """
    for side, rows in strips.items():
        ids = np.asarray(rows)
        p = points[ids]
        x, y, z = p.transpose(2, 0, 1)
        u = side*x
        # Fair the discontinuity in tangent where the pelvis splits. Only
        # blend vertical neighbours, never across the rear cleft or thighs.
        d = np.arange(len(ids))*5.
        kernel = np.exp(-.5*((d[:, None]-d)/18.)**2)
        kernel /= kernel.sum(axis=1, keepdims=True)
        mix = ramp(u, 8, 49)*ramp(y, 757, 845)*(1-ramp(y, 895, 965))
        dx = (kernel@u-u)*mix
        dz = (kernel@z-z)*mix

        # The upper lateral fan tapers towards the iliac crest. The lower
        # rear mass travels obliquely from the sacrum towards the femur.
        band = ramp(y, 715, 786)*(1-ramp(y, 945, 1010))
        flank = ramp(u, 80, 151)*bell(z, -14, 81)
        dx += band*flank*(3.1*bell(y, 885, 61)+.6*bell(y, 824, 43))
        rear = ramp(-z, 4, 69)*ramp(u, 5, 43)
        lower = 5.6*bell(u, 73, 57)*bell(y, 878-.36*u, 58)
        outer = 1.55*bell(u, 119, 37)*bell(y, 832, 52)
        high = 1.3*bell(u, 61, 58)*bell(y, 932, 43)
        dz -= band*rear*(lower+outer-high)
        points[ids, 0] += side*dx
        points[ids, 2] += dz


def sculpt_thighs(points, rings):
    """Simplify the quadriceps while keeping a tapered, oval silhouette."""
    x, y, z = points.T.copy()
    # Soften the hollow where the upper quad returns to the pelvis.
    front = ramp(z, 5, 77)*ramp(np.abs(x), 16, 70)
    profile = 5.8*bell(y, 840, 67)-2.4*bell(y, 746, 75)
    points[:, 2] += front*profile*ramp(y, 515, 570)*(1-ramp(y, 925, 982))
    for rows in rings.values():
        levels, indices = zip(*rows)
        h = np.asarray(levels)[:, None]
        ids = np.asarray(indices)
        # The mean and first harmonic describe each ring's own ellipse.
        # Retain some asymmetry, fair along the shaft, and blend out before
        # the kneecap and shared pelvic saddle. No change to bone weights.
        kernel = np.exp(-.5*((h-h.T)/32.)**2)
        kernel /= kernel.sum(axis=1, keepdims=True)
        mix = ramp(h, 512, 580)*(1-ramp(h, 701, 785))
        for k in (0, 2):
            a = points[ids, k]
            spectrum = np.fft.rfft(a, axis=1)
            spectrum[:, 2:] = 0
            oval = np.fft.irfft(spectrum, n=a.shape[1], axis=1)
            points[ids, k] += mix*(kernel@(.35*a+.65*oval)-a)
