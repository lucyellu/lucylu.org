"""Make a borderless, full-bleed copy of every App Garden icon, for places that round the corners themselves.

Phones (Home Screen), the App Garden's tiles and Android's round icons all cut an icon to their own
rounded shape. An icon that already has its own rounded corners, an outline ring, or see-through edges
then gets cut a second time, and a sliver of the old corner or ring shows. This makes, for each
apps/icons/<name>.(png|ico), an opaque square apps/icons/bleed/<name>.png (512 px) where:

  - an icon drawn as a rounded square loses its outline ring, and its background is carried out into
    the corners (a flat colour where the background is flat, painted in where it is a gradient), with a
    little extra background all round so nothing important sits near the edge;
  - an object on a see-through background (a sign, a watch) is set on a plain light or dark square;
  - an icon that is already an opaque square (a screenshot) is kept as it is.

    python tools/make-bleed-icons.py            # all icons
    python tools/make-bleed-icons.py wiki-times # just these names
    python tools/make-bleed-icons.py --sheet out.png   # also write a before/after contact sheet

The App Garden (apps/center.js) shows icons/bleed/<name>.png when it exists, and make-home-screen.py
builds Home Screen icons from it. Run this whenever you add or change an icon.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'apps'
SRC, OUT = ROOT / 'icons', ROOT / 'icons' / 'bleed'
SIZE = 512
PAD = 0.07          # extra background on each side of a rounded-square icon, as a share of its width
LIGHT, DARK = (246, 244, 240), (24, 24, 28)


def sources():
    seen = {}
    for p in sorted(SRC.iterdir()):
        if p.suffix.lower() in ('.png', '.ico') and p.is_file():
            # icons/x.png is sharper than icons/x.ico where both exist
            if p.stem not in seen or p.suffix.lower() == '.png':
                seen[p.stem] = p
    return seen


def load(p):
    im = Image.open(p)
    if p.suffix.lower() == '.ico':
        sizes = sorted(im.info.get('sizes') or [im.size])
        im.size = sizes[-1]                       # largest frame
    return np.array(im.convert('RGBA'))


def edge_dist(mask):
    """Distance from each pixel of `mask` to the nearest pixel outside it, the image border counting as outside."""
    return cv2.distanceTransform(np.pad(mask.astype(np.uint8), 1), cv2.DIST_L2, 5)[1:-1, 1:-1]


def ring(img, dist, d0, d1):
    m = (dist >= d0) & (dist < d1)
    px = img[m][:, :3]
    return (np.median(px, axis=0), px.std(axis=0).mean()) if len(px) else (None, 0)


def fill_outside(rgb, keep):
    """Fill everything outside `keep` from the pixels just inside it: one flat colour when that edge is
    flat, inpainting where it is a gradient or texture."""
    dist = cv2.distanceTransform(keep.astype(np.uint8), cv2.DIST_L2, 5)   # border not counted: only the gap to fill
    edge = (dist > 0) & (dist <= max(3, rgb.shape[0] * .025))
    px = rgb[edge]
    out = rgb.copy()
    if px.std(axis=0).mean() < 10:
        out[~keep] = np.median(px, axis=0).astype(np.uint8)
    else:
        out = cv2.inpaint(rgb, (~keep).astype(np.uint8) * 255, 9, cv2.INPAINT_TELEA)
    return out


def bleed(src):
    a = load(src)
    alpha = a[:, :, 3]
    if alpha.min() > 240:                              # already an opaque square
        out = a[:, :, :3]
        h, w = out.shape[:2]
        s = max(h, w)
        if h != w:
            keep = np.zeros((s, s), bool); canvas = np.zeros((s, s, 3), np.uint8)
            y, x = (s - h) // 2, (s - w) // 2
            canvas[y:y + h, x:x + w] = out; keep[y:y + h, x:x + w] = True
            out = fill_outside(canvas, keep)
        return Image.fromarray(out).resize((SIZE, SIZE), Image.LANCZOS), 'opaque'

    ys, xs = np.where(alpha > 128)                     # ignore faint shadows when finding the edges
    a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    a = np.array(Image.fromarray(a).resize((SIZE, SIZE), Image.LANCZOS))
    # See-through holes inside the icon (cut-out lines, a record's centre) are meant to show dark; only
    # what is see-through all the way out to the edge counts as outside.
    solid = (a[:, :, 3] > 128).astype(np.uint8)
    flood = np.pad(1 - solid, 1, constant_values=1)
    cv2.floodFill(flood, None, (0, 0), 2)
    outside = flood[1:-1, 1:-1] == 2
    depth = edge_dist(~outside)
    holes = ~outside & (a[:, :, 3] < 128) & (depth > SIZE * .1)   # well inside, not a gap behind an outline
    if holes.any():
        holes = cv2.dilate(holes.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & ~outside & (depth > SIZE * .1)
        k = a[:, :, 3:4] / 255.0
        a[:, :, :3] = np.where(holes[:, :, None], a[:, :, :3] * k + np.array(DARK) * (1 - k), a[:, :, :3]).astype(np.uint8)
        a[holes, 3] = 255
    alpha, rgb = a[:, :, 3], np.ascontiguousarray(a[:, :, :3])
    shape = ~outside
    h, w = shape.shape
    edges_solid = all(shape[r, c] for r, c in ((h // 2, 2), (h // 2, w - 3), (2, w // 2), (h - 3, w // 2)))
    if shape.mean() < .75 or not edges_solid:
        # an object on a see-through background: set it on a plain square, a little smaller
        lum = (rgb[shape] @ [.299, .587, .114]).mean() if shape.any() else 0
        bg = DARK if lum > 170 else LIGHT
        obj = Image.fromarray(a)
        inner = round(SIZE * .78)
        obj = obj.resize((inner, inner), Image.LANCZOS)
        canvas = Image.new('RGBA', (SIZE, SIZE), bg + (255,))
        canvas.alpha_composite(obj, ((SIZE - inner) // 2, (SIZE - inner) // 2))
        return canvas.convert('RGB'), 'object'

    # A rounded square: find an outline ring (a band at the edge that isn't the background inside it).
    dist = edge_dist(shape)
    inner, _ = ring(a, dist, SIZE * .075, SIZE * .095)
    t = 2.0                                            # always drop the soft anti-aliased rim
    for d in np.arange(0, SIZE * .08, 1.0):
        c, _ = ring(a, dist, d, d + 1)
        if c is not None and np.abs(c - inner).mean() > 22:
            t = d * 1.35 + 3                       # the ring runs thicker in its rounded corners
    keep = dist > t
    out = fill_outside(rgb, keep)

    # Extra bleed: shrink a little and carry the background out to the new edge.
    inner_px = round(SIZE * (1 - 2 * PAD))
    small = cv2.resize(out, (inner_px, inner_px), interpolation=cv2.INTER_AREA)
    canvas = np.zeros((SIZE, SIZE, 3), np.uint8); keep = np.zeros((SIZE, SIZE), bool)
    o = (SIZE - inner_px) // 2
    canvas[o:o + inner_px, o:o + inner_px] = small; keep[o:o + inner_px, o:o + inner_px] = True
    return Image.fromarray(fill_outside(canvas, keep)), f'rounded (ring {t:.0f}px)'


def sheet(rows, path):
    """Before / after, each shown under an iOS-style rounded mask."""
    from PIL import ImageDraw, ImageFont
    n, cell = 96, 112
    mask = Image.new('L', (n, n), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, n - 1, n - 1), int(n * .225), fill=255)
    cols = 6
    W = Image.new('RGB', (cols * cell * 2 + cols * 16, ((len(rows) + cols - 1) // cols) * (cell + 16)), (232, 230, 225))
    d = ImageDraw.Draw(W)
    try: font = ImageFont.truetype('DejaVuSans.ttf', 11)
    except OSError: font = ImageFont.load_default()
    for k, (name, before, after) in enumerate(rows):
        x0, y0 = (k % cols) * (cell * 2 + 16), (k // cols) * (cell + 16)
        b = Image.new('RGB', (n, n), (0, 0, 0)); bi = before.convert('RGBA').resize((n, n)); b.paste(bi, (0, 0), bi)
        W.paste(b, (x0 + 8, y0 + 4), mask)
        W.paste(after.resize((n, n), Image.LANCZOS), (x0 + cell + 8, y0 + 4), mask)
        d.text((x0 + 8, y0 + n + 6), name[:28], fill=(40, 40, 46), font=font)
    W.save(path)


def main():
    args = sys.argv[1:]
    sheet_path = None
    if '--sheet' in args:
        i = args.index('--sheet'); sheet_path = args[i + 1]; del args[i:i + 2]
    OUT.mkdir(exist_ok=True)
    rows = []
    for name, p in sources().items():
        if args and name not in args: continue
        img, kind = bleed(p)
        img.save(OUT / f'{name}.png')
        rows.append((name, Image.open(p).convert('RGBA'), img))
        print(f'{kind:18} {name}')
    if sheet_path: sheet(rows, sheet_path)


if __name__ == '__main__':
    main()
