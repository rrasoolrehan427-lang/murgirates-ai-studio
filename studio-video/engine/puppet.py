"""Builds the talking chicken from its four cutout pictures.
The pose pictures are lined up with the base using the parts of the head that do not change,
then only the changed area (beak or eyes) is copied over, with a soft edge."""
import os
import numpy as np
import cv2

HEAD_ROI = (440, 60, 960, 560)
MOUTH_PTS = [(585, 300), (640, 262), (684, 250), (700, 212), (742, 208), (752, 262), (792, 300),
             (802, 380), (772, 470), (730, 525), (640, 525), (590, 450), (575, 370)]
EYE_ELLIPSES = [((643, 221), (95, 85)), ((775, 240), (62, 85))]
CACHE = "cache/puppet_chicken.npy"


def _premult(rgba):
    f = rgba.astype(np.float32) / 255.0
    f[..., :3] *= f[..., 3:4]
    return f


def _over_grey(pm, grey=0.5):
    return pm[..., :3] + (1 - pm[..., 3:4]) * grey


def _k(r):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def _align(base, pose, keep_mask, roi_mask):
    sift = cv2.SIFT_create(nfeatures=8000)
    def gray(x): return cv2.cvtColor(x[..., :3], cv2.COLOR_BGR2GRAY)
    bm = (keep_mask & (base[..., 3] > 200)).astype(np.uint8) * 255
    bm = cv2.erode(bm, np.ones((7, 7), np.uint8))
    pm = (roi_mask & (pose[..., 3] > 200)).astype(np.uint8) * 255
    kb, db = sift.detectAndCompute(gray(base), bm)
    kp, dp = sift.detectAndCompute(gray(pose), pm)
    good = [m for m, n in cv2.BFMatcher(cv2.NORM_L2).knnMatch(db, dp, k=2) if m.distance < 0.75 * n.distance]
    src = np.float32([kb[m.queryIdx].pt for m in good])
    dst = np.float32([kp[m.trainIdx].pt for m in good])
    M, _ = cv2.estimateAffine2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=2.0, maxIters=5000, confidence=0.999)
    W = M.astype(np.float32).copy()
    tb = gray(base).astype(np.float32) / 255.0
    ip = gray(pose).astype(np.float32) / 255.0
    try:
        _, W = cv2.findTransformECC(tb, ip, W, cv2.MOTION_AFFINE,
                                    (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), bm, 5)
    except cv2.error:
        pass
    return W


def build(char_dir="assets/characters/chicken"):
    """Returns (stack 3 mouths x 2 eyes x h x w x 4 premultiplied float16, feet anchor (ax, ay))."""
    if os.path.exists(CACHE):
        data = np.load(CACHE, allow_pickle=True).item()
        return data["stack"], data["anchor"]
    def load(n): return cv2.imread(f"{char_dir}/{n}.png", cv2.IMREAD_UNCHANGED)
    base = load("closed")
    H, W = base.shape[:2]
    bpm = _premult(base)
    roi = np.zeros((H, W), np.uint8)
    x0, y0, x1, y1 = HEAD_ROI
    roi[y0:y1, x0:x1] = 255
    mouth = np.zeros((H, W), np.uint8)
    cv2.fillPoly(mouth, [np.array(MOUTH_PTS, np.int32)], 1)
    eyes = np.zeros((H, W), np.uint8)
    for c, ax in EYE_ELLIPSES:
        cv2.ellipse(eyes, c, ax, 0, 0, 360, 1, -1)
    base_inner = cv2.erode((bpm[..., 3] > 0.97).astype(np.uint8), _k(7))

    def patch_for(name, area, keep_outline):
        pose = load(name)
        ring = cv2.dilate(area, _k(85)) & ~cv2.dilate(area, _k(10)) & (roi > 0).astype(np.uint8)
        Wm = _align(base, pose, ring > 0, roi)
        ppm = cv2.warpAffine(_premult(pose), Wm, (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP,
                             borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        a = cv2.GaussianBlur(_over_grey(bpm), (0, 0), 2.0)
        b = cv2.GaussianBlur(_over_grey(ppm), (0, 0), 2.0)
        diff = np.linalg.norm(a - b, axis=-1)
        diff = np.maximum(diff, 1.5 * np.abs(cv2.GaussianBlur(bpm[..., 3], (0, 0), 1.5) - cv2.GaussianBlur(ppm[..., 3], (0, 0), 1.5)))
        m = ((diff > 0.17) & (cv2.dilate(area, _k(6)) > 0)).astype(np.uint8)
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, _k(7))
        n, lab, st, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
        keep = np.zeros_like(m)
        for i in range(1, n):
            if st[i, cv2.CC_STAT_AREA] >= 250:
                keep[lab == i] = 1
        keep = cv2.dilate(keep, _k(12))
        mask = np.clip(cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 8), 0, 1)
        mask *= cv2.GaussianBlur(cv2.dilate(area, _k(10)).astype(np.float32), (0, 0), 4)
        if keep_outline:
            pose_inner = cv2.erode((ppm[..., 3] > 0.97).astype(np.uint8), _k(7))
            mask *= cv2.GaussianBlur((base_inner & pose_inner).astype(np.float32), (0, 0), 3)
        both = (base_inner > 0) & (cv2.erode((ppm[..., 3] > 0.97).astype(np.uint8), _k(7)) > 0)
        outer = (cv2.dilate((mask > 0.02).astype(np.uint8), _k(40)) & ~cv2.dilate((mask > 0.02).astype(np.uint8), _k(14))) > 0
        outer &= both
        off = _over_grey(bpm)[outer].mean(0) - _over_grey(ppm)[outer].mean(0)
        ppm = ppm.copy()
        ppm[..., :3] = np.clip(ppm[..., :3] + off * ppm[..., 3:4], 0, 1)
        return ppm, mask

    def blend(base_pm, pose_pm, mask):
        m = mask[..., None]
        return base_pm * (1 - m) + pose_pm * m

    p_little = patch_for("little", mouth, True)
    p_wide = patch_for("wide", mouth, True)
    p_blink = patch_for("blink", eyes, False)
    mouths = {0: bpm, 1: blend(bpm, *p_little), 2: blend(bpm, *p_wide)}
    ys, xs = np.where(bpm[..., 3] > 0.01)
    cx0, cx1 = max(xs.min() - 6, 0), min(xs.max() + 7, W)
    cy0, cy1 = max(ys.min() - 6, 0), min(ys.max() + 7, H)
    stack = np.stack([np.stack([blend(mouths[m], *p_blink) if e else mouths[m]
                                for e in range(2)])[:, cy0:cy1, cx0:cx1] for m in range(3)])
    al = (stack[0, 0, ..., 3] * 255).astype(np.uint8)
    ymax = int(np.where(al > 128)[0].max())
    band = al[ymax - 40:ymax + 1] > 128
    cols = np.where(band.any(0))[0]
    anchor = ((cols.min() + cols.max()) / 2.0, float(ymax))
    os.makedirs("cache", exist_ok=True)
    np.save(CACHE, dict(stack=stack.astype(np.float16), anchor=anchor))
    return stack.astype(np.float16), anchor
