"""MotionLab camera and support regressions. Run with python -B tests/test_motionlab_support.py."""
from pathlib import Path
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "mocap"))
from retarget_motionlab import (build_camera_track_from_motionlab, is_fixed_camera,
                               resolve_motion_positions, support_holds, support_sites)


class MotionLabSupportTests(unittest.TestCase):
    def test_fixed_camera_keeps_world_pose_and_source_framing(self):
        world = np.ones((8, 22, 3))
        report = {"frames": [{"rootDeltaM": [.15, .2, -.3]}] * len(world)}
        result, stripped, _ = resolve_motion_positions(world, report, True)
        np.testing.assert_array_equal(result, world)
        self.assertFalse(stripped)
        cam = dict(cameraMode="fixed", resolution=[1000, 1000],
                   flowIntrinsics=[[900, 0, 500], [0, 900, 500], [0, 0, 1]], frames=[])
        self.assertTrue(is_fixed_camera(cam))
        self.assertTrue(is_fixed_camera({"samplingInterval": -1}))
        self.assertFalse(is_fixed_camera({"cameraMode": "moving"}))
        for i in range(len(world)):
            m = np.diag([-1., -1., 1., 1.])
            m[:3, 3] = [0., 1., i * .001]
            cam["frames"].append({"worldToCamera": m.tolist()})
        delta = np.linspace([0., 0., 0.], [.2, 0., -.4], len(world))
        initial, track, info = build_camera_track_from_motionlab(cam, 1.1, [.5, 5.], 30, cam_delta_w=delta)
        self.assertEqual(initial["position"], [.55, 1.1, 5.5])
        self.assertEqual(info["camTravelXzM"], [0., 0.])
        self.assertEqual(len(track["keys"]), len(world))
        self.assertTrue(all(k["p"] == initial["position"] for k in track["keys"]))
        cam["cameraMode"] = "moving"
        _, _, info = build_camera_track_from_motionlab(cam, 1.1, [.5, 5.], 30, cam_delta_w=delta)
        self.assertGreater(info["camTravelXzM"][1], .4)

    def test_moving_fitted_vs_legacy(self):
        world = np.ones((8, 22, 3))
        report = {"frames": [{"rootDeltaM": [.15, .2, -.3]}] * len(world)}
        result, stripped, holds = resolve_motion_positions(world, report, False)
        np.testing.assert_allclose(result, world - [.15, 0., -.3])
        self.assertTrue(stripped)
        self.assertEqual(holds, [])
        seg = dict(part="right_wrist", start=0, end=8)
        report["supportFit"] = dict(applied=True, segments=[seg])
        result, stripped, holds = resolve_motion_positions(world, report, False)
        np.testing.assert_array_equal(result, world)
        self.assertFalse(stripped)
        self.assertEqual(holds, [seg])
        report["supportFit"]["applied"] = False
        self.assertEqual(resolve_motion_positions(world, report, True)[2], [])

    def test_holds_respect_flight_cuts_and_joint_confidence(self):
        n = 21
        xyz = np.zeros((n, 1, 3))
        xyz[:, 0, 2] = np.linspace(0., .02, n)
        xyz[0, 0, 2] = .15
        air = np.arange(n) == 4
        quality = {"right_wrist": np.ones(n)}
        quality["right_wrist"][11] = .3
        seg = dict(part="right_wrist", start=0, end=20)
        args = (xyz, {"right_wrist": 0}, [seg], {}, quality, air, {8}, {16}, 30)
        holds = support_holds(*args)
        self.assertEqual([(h["start"], h["end"]) for h in holds],
                         [(0, 4), (5, 8), (8, 11), (12, 16), (17, 20)])
        self.assertEqual(holds[0]["part"], "right_wrist")
        np.testing.assert_allclose(holds[0]["target"], [0, 0, .0025])

    def test_support_labels_and_per_site_confidence(self):
        def frame(mode):
            return dict(state="support", confidence=.92, supports=["left_heel", "right_palm"],
                        candidates=[dict(part="left_heel", mode=mode, confidence=.86),
                                    dict(part="right_palm", mode="locked", confidence=.49)])
        self.assertEqual(support_sites(frame("locked")), {"left_heel": "locked"})
        n = 16
        xyz = np.ones((n, 2, 3))
        support = {"frames": [frame("locked" if i < 5 else "sliding") for i in range(n)]}
        def detect(segments):
            return support_holds(xyz, {"left_ankle": 0, "right_wrist": 1},
                                 segments, support, {}, np.zeros(n, bool), set(), set(), 30)
        self.assertEqual(detect([]), [dict(part="left_ankle", start=0, end=5, target=[1., 1., 1.])])
        self.assertEqual(detect([dict(part="left_ankle", start=5, end=n)]), detect([]))
        support["frames"] = [frame("pivot") for _ in range(n)]
        self.assertEqual(detect([]), [])


if __name__ == "__main__":
    unittest.main()
