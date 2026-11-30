"""Patch the 24 placeholder discs in Kilter's 10x12 Homewall art with real holds.

Kilter's published layer images draw the 10x12-only corner holds (sets KBHW12-1..4)
as flat grey discs. The new Kilter app shows the real holds, so this script takes two
zoomed app screenshots, registers them to board coordinates using the bolt holes of
the surrounding holds, cuts out the 24 corner holds and writes patched layer images.

    python3 scripts/build_corner_holds.py bottomLeft.jpg bottomRight.PNG

Originals are read from board_images/kilter-homewall, patched layers are written to
web/src/components/KilterBoard/images.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'board_images/kilter-homewall'
OUT = ROOT / 'web/src/components/KilterBoard/images'
HOLDS = json.loads((ROOT / 'web/src/components/KilterBoard/holds.json').read_text())

L, R, B, T = -56, 56, -12, 144
W, H = 1080, 1504
UNIT = W / (R - L)  # board px per Kilter unit
SS = 2  # supersampling factor for the cut-outs
LAYER_FILES = {26: '70-v2.png', 27: '71-v3.png', 28: '72.png', 29: '73.png'}
DISC = (153, 153, 153)

# Rough screenshot placement: (px per unit, x of anchor column, anchor x unit, y of the y=-8 row, min usable y)
SHOTS = {
    'left': dict(scale=24.25, ax=92, ux=-52, ay=2020, top=40),
    'right': dict(scale=20.6, ax=1119, ux=52, ay=2236, top=380),
}


def board_px(h):
    return (h['x'] - L) * UNIT, H - (h['y'] - B) * UNIT


def is_disc(h, layers):
    x, y = board_px(h)
    px = {layers[h['setId']].getpixel((int(x + dx), int(y + dy))) for dx in (-6, 0, 6) for dy in (-6, 0, 6)}
    return px == {DISC + (255,)}


def register(img, shot, holds):
    """Fit board-unit -> screenshot-pixel affine from the bolt holes of visible holds."""
    lum = np.asarray(img.convert('L'), dtype=float)
    s = shot['scale']
    # A bolt hole is a small dark spot inside a bright hold: centre-surround response.
    resp = ndimage.gaussian_filter(lum, s * 0.9) - ndimage.gaussian_filter(lum, s * 0.22)
    src, dst = [], []
    win = int(s * 1.3)
    for h in holds:
        px = shot['ax'] + (h['x'] - shot['ux']) * s
        py = shot['ay'] - (h['y'] + 8) * s
        if not (win < px < lum.shape[1] - win and shot['top'] + win < py < lum.shape[0] - win):
            continue
        x0, y0 = int(px) - win, int(py) - win
        patch = resp[y0:y0 + 2 * win, x0:x0 + 2 * win]
        iy, ix = np.unravel_index(patch.argmax(), patch.shape)
        if patch[iy, ix] < 25:
            continue
        # sub-pixel centroid of the dark spot
        yy, xx = np.mgrid[-4:5, -4:5]
        cy, cx = y0 + iy, x0 + ix
        w = np.clip(resp[cy - 4:cy + 5, cx - 4:cx + 5] - patch[iy, ix] * 0.5, 0, None)
        src.append((h['x'], h['y'], 1))
        dst.append((cx + (w * xx).sum() / w.sum(), cy + (w * yy).sum() / w.sum()))
    src, dst = np.array(src, float), np.array(dst, float)
    keep = np.ones(len(src), bool)
    for _ in range(6):
        A, *_ = np.linalg.lstsq(src[keep], dst[keep], rcond=None)
        res = np.linalg.norm(src @ A - dst, axis=1)
        keep = res < max(0.12 * s, 2.5 * np.median(res[keep]))
    print(f'  registered on {keep.sum()}/{len(src)} bolt holes, rms {np.sqrt((res[keep] ** 2).mean()):.2f}px '
          f'({np.sqrt((res[keep] ** 2).mean()) / s * UNIT:.2f} board px)')
    return A  # (3,2): [x_unit, y_unit, 1] @ A = (px, py)


def warp_to_board(img, A):
    """Resample the screenshot into (supersampled) board-image space."""
    # board px (bx, by) at SS scale -> units -> screenshot px
    k = 1 / (UNIT * SS)
    # x_unit = L + bx*k ; y_unit = B + (H*SS - by)*k
    U = np.array([[k, 0, L], [0, -k, B + H * SS * k], [0, 0, 1]])  # [bx,by,1] -> [xu,yu,1] (column form)
    M = (A.T @ U)  # 2x3: [bx,by,1] -> (px,py)
    return img.convert('RGB').transform((W * SS, H * SS), Image.AFFINE, tuple(M.flatten()), Image.BICUBIC)


def cut_hold(board_img, h, others):
    """Return an RGBA cut-out (supersampled board space) of the hold at h."""
    cx, cy = (v * SS for v in board_px(h))
    r = int(46 * SS)
    box = (int(cx) - r, int(cy) - r, int(cx) + r, int(cy) + r)
    crop = board_img.crop(box)
    rgb = np.asarray(crop, dtype=float)
    lum = rgb.mean(axis=2)
    bg = np.median(lum[lum < 60]) if (lum < 60).any() else 26
    fg = ndimage.binary_opening(lum > bg + 26, iterations=1)
    labels, _ = ndimage.label(fg)
    yy, xx = np.mgrid[:2 * r, :2 * r]
    near = (np.hypot(xx - r, yy - r) < 9 * SS) & (labels > 0)
    if not near.any():
        raise RuntimeError(f"no hold found at {h['id']}")
    lab = np.bincount(labels[near]).argmax()
    mask = ndimage.binary_fill_holes(labels == lab)
    mask = ndimage.binary_dilation(mask, iterations=1)
    for o in others:
        ox, oy = (v * SS for v in board_px(o))
        if not (abs(ox - cx) < r and abs(oy - cy) < r and mask[int(oy - cy + r), int(ox - cx + r)]):
            continue
        # Two touching holds came out as one blob: erode until they separate, then give
        # each pixel of the blob to whichever eroded core it is closest to.
        mine, theirs = (r, r), (int(oy - cy + r), int(ox - cx + r))
        for it in range(1, 20):
            cores, _ = ndimage.label(ndimage.binary_erosion(mask, iterations=it))
            a = np.bincount(cores[(np.hypot(xx - mine[1], yy - mine[0]) < 9 * SS) & (cores > 0)], minlength=2)
            b = np.bincount(cores[(np.hypot(xx - theirs[1], yy - theirs[0]) < 9 * SS) & (cores > 0)], minlength=2)
            la, lb = a[1:].argmax() + 1, b[1:].argmax() + 1
            if a[la] and b[lb] and la != lb:
                da = ndimage.distance_transform_edt(cores != la)
                db = ndimage.distance_transform_edt(cores != lb)
                mask &= da <= db
                break
        else:
            print(f"  warning: could not separate hold {h['id']} from neighbour {o['id']}")
    if mask[0].any() or mask[-1].any() or mask[:, 0].any() or mask[:, -1].any():
        print(f"  warning: hold {h['id']} cut-out touches its crop edge")
    alpha = ndimage.gaussian_filter(mask.astype(float), 0.8) * 255
    out = np.dstack([rgb, alpha]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(out), box


def main(left_path, right_path):
    layers = {s: Image.open(SRC / f).convert('RGBA') for s, f in LAYER_FILES.items()}
    discs = [h for h in HOLDS if is_disc(h, layers)]
    print(f'{len(discs)} placeholder discs')
    assert len(discs) == 24

    # supersampled canvas per layer holding the new holds
    patches = {s: Image.new('RGBA', (W * SS, H * SS), (0, 0, 0, 0)) for s in layers}
    for side, path in (('left', left_path), ('right', right_path)):
        print(side, path)
        img = Image.open(path)
        A = register(img, SHOTS[side], HOLDS)
        board = warp_to_board(img, A)
        for h in discs:
            if (h['x'] < 0) != (side == 'left'):
                continue
            cut, box = cut_hold(board, h, [o for o in HOLDS if o is not h])
            patches[h['setId']].alpha_composite(cut, box[:2])

    OUT.mkdir(parents=True, exist_ok=True)
    for s, layer in layers.items():
        px = np.asarray(layer).copy()
        yy, xx = np.mgrid[:H, :W]
        for h in (d for d in discs if d['setId'] == s):
            x, y = board_px(h)
            flat = (np.abs(px[..., :3].astype(int) - 153).max(axis=2) < 10) & (np.hypot(xx - x, yy - y) < 16)
            px[flat] = 0
        base = Image.fromarray(px)
        small = patches[s].convert('RGBa').resize((W, H), Image.LANCZOS).convert('RGBA')
        base.alpha_composite(small)
        out = (OUT / LAYER_FILES[s]).with_suffix('.webp')
        base.save(out, lossless=True, method=6)
        print('wrote', out)


if __name__ == '__main__':
    main(*sys.argv[1:3])
