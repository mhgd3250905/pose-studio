# 轮廓尖角：透明底渲染 → alpha 轮廓 → 关节投影点附近（半径 R px）逐点夹角（前后各 k px 弧长）
# 输出每张图：凹角最小夹角（尖折，越大越圆，180=直线）、凸角最小夹角、<120° 的凹点数
import sys, json, glob, os, math
import numpy as np
from PIL import Image
from skimage import measure
def corners(png, jx, jy, R=110, k=9):
    a = np.asarray(Image.open(png).convert('RGBA'))[:, :, 3].astype(float) / 255
    cs = measure.find_contours(a, 0.5); best = {'cav': 180.0, 'vex': 180.0, 'n120': 0}
    for c in cs:
        if len(c) < 3 * k: continue
        # 弧长重采样 1px
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; L = d[-1]; s = np.arange(0, L, 1.0)
        P = np.c_[np.interp(s, d, c[:, 0]), np.interp(s, d, c[:, 1])]; n = len(P)
        closed = np.hypot(*(c[0] - c[-1])) < 2
        area = 0.5 * np.sum(P[:, 1] * np.roll(P[:, 0], -1) - np.roll(P[:, 1], -1) * P[:, 0])
        for i in range(n):
            y, x = P[i]
            if (x - jx) ** 2 + (y - jy) ** 2 > R * R: continue
            if not closed and (i < k or i >= n - k): continue
            p0, p2 = P[(i - k) % n], P[(i + k) % n]; u, v = p0 - P[i], p2 - P[i]
            ang = math.degrees(math.acos(max(-1, min(1, np.dot(u, v) / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-9)))))
            cr = (P[i][0] - p0[0]) * (p2[1] - P[i][1]) - (P[i][1] - p0[1]) * (p2[0] - P[i][0])
            # find_contours：高值在左/右取决于方向，用整体面积符号统一
            concave = (cr * area) < 0
            if concave: best['cav'] = min(best['cav'], ang); best['n120'] += ang < 120
            else: best['vex'] = min(best['vex'], ang)
    return best
if __name__ == '__main__':
    out = {}
    for d in sys.argv[2:]:
        for f in sorted(glob.glob(d + '/*.png')):
            js = f[:-4] + '.json'
            if not os.path.exists(js): continue
            px = list(json.load(open(js)).values())[0]
            out.setdefault(os.path.basename(f).split('__')[0], {})[os.path.basename(d)] = corners(f, px[0], px[1])
    json.dump(out, open(sys.argv[1], 'w'), ensure_ascii=False, indent=0)
    for k, v in out.items(): print(k.ljust(52), '  '.join(f"{b}: 凹{r['cav']:.0f}° 凸{r['vex']:.0f}° n<120:{r['n120']}" for b, r in v.items()))
