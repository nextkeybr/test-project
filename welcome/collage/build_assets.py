"""Build the Vox-style paper-collage assets for the 어서와 reel.

Inputs: National Museum of Korea collection images (KOGL Type 1, attribution) downloaded by
nmk_fetch.py into RAW_DIR. Outputs into OUT_DIR (welcome/assets):
  cut_*.webp   object cut-outs with a rough white "scissor" border (sticker look)
  frag_*.webp   painting fragments with torn edges and a white fibrous paper rim
  paper.png    a full-frame crumpled paper texture (multiplied over the whole video)

usage: python build_assets.py RAW_DIR OUT_DIR
"""
import sys

import cv2
import numpy as np
from PIL import Image, ImageFilter

RAW, OUT = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(7)

CUTOUTS = {  # key: (file, crop box as fractions x0,y0,x1,y1, max side px)
    'moonjar': ('moonjar.jpg', (0.18, 0.04, 0.82, 0.97), 900),
    'bando': ('bando.jpg', (0.10, 0.08, 0.90, 0.97), 1000),
    'crown': ('crown.jpg', (0.05, 0.10, 0.95, 0.66), 900),
    'celadon': ('celadon.jpg', (0.44, 0.10, 0.99, 0.95), 800),
}
FRAGMENTS = {
    'tiger': ('tiger.jpg', (0.06, 0.40, 0.92, 0.97), 1000),
    'ilwol_wide': ('ilwol.jpg', (0.03, 0.04, 0.97, 0.82), 1600),
    'ilwol_sun': ('ilwol.jpg', (0.73, 0.04, 0.97, 0.62), 700),
    'ilwol_moon': ('ilwol.jpg', (0.03, 0.04, 0.27, 0.62), 700),
    'chaek': ('chaekgado.jpg', (0.30, 0.04, 0.62, 0.94), 900),
    'ssireum': ('ssireum.jpg', (0.19, 0.05, 0.80, 0.95), 1000),
    'moran': ('moran.jpg', (0.00, 0.06, 0.34, 0.92), 900),
    'sipjang': ('sipjang.jpg', (0.02, 0.02, 0.98, 0.42), 700),
}


def load(name, box, maxside):
    im = Image.open(f'{RAW}/{name}').convert('RGB')
    w, h = im.size
    im = im.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h)))
    im.thumbnail((maxside, maxside), Image.LANCZOS)
    return np.asarray(im)


def rough_edge(mask, amp, scale):
    """Wobble a binary mask's edge with low-frequency noise (hand-cut look)."""
    h, w = mask.shape
    n = cv2.resize(rng.random((max(2, h // scale), max(2, w // scale))).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    d = cv2.distanceTransform(mask, cv2.DIST_L2, 5) - cv2.distanceTransform(255 - mask, cv2.DIST_L2, 5)
    return ((d + (n - 0.5) * 2 * amp) > 0).astype(np.uint8) * 255


def cutout(key, name, box, maxside):
    rgb = load(name, box, maxside)
    h, w = rgb.shape[:2]
    pad = 40
    big = cv2.copyMakeBorder(rgb, pad, pad, pad, pad, cv2.BORDER_REPLICATE)
    mask = np.zeros(big.shape[:2], np.uint8)
    rect = (pad + int(w * 0.03), pad + int(h * 0.02), int(w * 0.94), int(h * 0.96))
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(cv2.cvtColor(big, cv2.COLOR_RGB2BGR), mask, rect, bgd, fgd, 6, cv2.GC_INIT_WITH_RECT)
    fg = np.where((mask == 1) | (mask == 3), 255, 0).astype(np.uint8)
    # keep the largest blobs, close holes, soften
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg)
    keep = np.zeros_like(fg)
    areas = sorted(((stats[i, cv2.CC_STAT_AREA], i) for i in range(1, n)), reverse=True)
    for a, i in areas[:3]:
        if a > 0.02 * fg.size or i == areas[0][1]:
            keep[lab == i] = 255
    if key == 'crown':  # gold on a dark backdrop: drop the dark gaps between the prongs
        v = cv2.cvtColor(big, cv2.COLOR_RGB2HSV)[..., 2]
        keep = cv2.bitwise_and(keep, ((v > 70) * 255).astype(np.uint8))
        keep = cv2.morphologyEx(keep, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    keep = cv2.erode(keep, np.ones((3, 3), np.uint8))
    # white scissor border around the object
    border = cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
    border = rough_edge(border, 6, 40)
    border = cv2.GaussianBlur(border, (3, 3), 0)
    obj_a = cv2.GaussianBlur(keep, (3, 3), 0).astype(np.float32) / 255
    paper = np.full_like(big, 246); paper[..., 1] = 241; paper[..., 2] = 230
    out_rgb = (big * obj_a[..., None] + paper * (1 - obj_a[..., None])).astype(np.uint8)
    rgba = np.dstack([out_rgb, border])
    ys, xs = np.where(border > 8)
    rgba = rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    Image.fromarray(rgba, 'RGBA').save(f'{OUT}/cut_{key}.webp', quality=90, method=6)
    return rgba.shape


def torn_mask(h, w, inset, amp):
    """Rectangle whose edges are torn: jagged random walk + fine fibre noise."""
    m = np.zeros((h, w), np.uint8)
    pts = []
    def edge(p0, p1, normal, n):
        off = 0.0
        for i in range(n):
            u = i / n
            off = np.clip(off + rng.normal(0, amp * 0.35), -amp, amp)
            x = p0[0] + (p1[0] - p0[0]) * u + normal[0] * (inset + off + rng.normal(0, amp * 0.15))
            y = p0[1] + (p1[1] - p0[1]) * u + normal[1] * (inset + off + rng.normal(0, amp * 0.15))
            pts.append((x, y))
    k = 6
    edge((0, 0), (w, 0), (0, 1), w // k); edge((w, 0), (w, h), (-1, 0), h // k)
    edge((w, h), (0, h), (0, -1), w // k); edge((0, h), (0, 0), (1, 0), h // k)
    cv2.fillPoly(m, [np.array(pts, np.int32)], 255)
    return m


def fragment(key, name, box, maxside):
    rgb = load(name, box, maxside)
    h, w = rgb.shape[:2]
    pad = 24
    img = cv2.copyMakeBorder(rgb, pad, pad, pad, pad, cv2.BORDER_REPLICATE)
    H, W = img.shape[:2]
    amp = max(6, min(H, W) * 0.012)
    outer = torn_mask(H, W, 4, amp)
    inner = torn_mask(H, W, 4 + amp * 1.6, amp)
    inner = cv2.bitwise_and(inner, outer)
    # white fibrous rim between the torn outer edge and the painted surface
    fib = (rng.random((H, W)) * 255).astype(np.uint8)
    fib = cv2.GaussianBlur(fib, (0, 0), 0.8)
    rim = cv2.bitwise_and(outer, cv2.bitwise_not(inner))
    rim_soft = cv2.GaussianBlur(inner, (0, 0), 1.6).astype(np.float32) / 255
    paper = np.dstack([np.full((H, W), 245), np.full((H, W), 238), np.full((H, W), 224)]).astype(np.float32)
    paper *= (0.92 + 0.08 * fib[..., None] / 255)
    col = img.astype(np.float32) * rim_soft[..., None] + paper * (1 - rim_soft[..., None])
    alpha = cv2.GaussianBlur(outer, (3, 3), 0)
    rgba = np.dstack([np.clip(col, 0, 255).astype(np.uint8), alpha])
    Image.fromarray(rgba, 'RGBA').save(f'{OUT}/frag_{key}.webp', quality=88, method=6)
    return rgba.shape


def paper_texture(w=1920, h=1080):
    """Crumpled paper: soft blotches + grain + fibres + two folds, centred on 1.0 for multiply."""
    def fbm(octaves):
        acc = np.zeros((h, w), np.float32)
        for o, amp in octaves:
            n = rng.random((max(2, h // o), max(2, w // o))).astype(np.float32)
            acc += cv2.resize(n, (w, h), interpolation=cv2.INTER_CUBIC) * amp
        return acc
    base = fbm([(240, 0.5), (90, 0.3), (30, 0.15), (8, 0.06)])
    base = (base - base.mean()) / (base.std() + 1e-6)
    tex = 0.955 + 0.022 * base + 0.018 * (rng.random((h, w)).astype(np.float32) - 0.5)
    fib = np.zeros((h, w), np.float32)
    for _ in range(900):
        x, y, a, l = rng.random() * w, rng.random() * h, rng.random() * np.pi, 8 + rng.random() * 40
        cv2.line(fib, (int(x), int(y)), (int(x + np.cos(a) * l), int(y + np.sin(a) * l)), float(rng.choice([-1, 1])), 1, cv2.LINE_AA)
    tex += 0.018 * cv2.GaussianBlur(fib, (0, 0), 0.6)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    for (x0, y0, ang) in [(w * 0.62, 0, 1.35), (0, h * 0.36, 0.08)]:
        nx, ny = -np.sin(ang), np.cos(ang)
        d = (xx - x0) * nx + (yy - y0) * ny
        tex += 0.03 * np.tanh(d / 30) * np.exp(-np.abs(d) / 260) - 0.025 * np.exp(-(d / 2.2) ** 2)
    vign = 1 - 0.06 * (((xx / w - 0.5) * 1.6) ** 2 + ((yy / h - 0.5) * 1.6) ** 2)
    tex = np.clip(tex * vign, 0, 1)
    Image.fromarray((tex * 255).astype(np.uint8), 'L').save(f'{OUT}/paper.png', optimize=True)


for k, v in CUTOUTS.items():
    print('cut', k, cutout(k, *v))
for k, v in FRAGMENTS.items():
    print('frag', k, fragment(k, *v))
paper_texture()
print('paper ok')
