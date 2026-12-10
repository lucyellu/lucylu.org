"""Build rounded-tile favicon/logo candidates from the traced LL monograms.

    py -3.11 tools/favicon-lab/make_rounded.py

Reads assets/images/monogram-*.svg, writes to assets/images/favicon-candidates/:
  <name>.svg              rounded tile (transparent corners), for favicon.svg / logos
  <name>-square.svg       full-bleed square, for apple-touch-icon (iOS rounds it itself)
  <name>-512.png, -180.png (square), -32.png, -16.png, <name>.ico
PNGs are rendered with headless Chrome, then downsampled with PIL.
"""
import re
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'assets' / 'images'
OUT = SRC / 'favicon-candidates'
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'

TILE = 512
RADIUS = 112          # ~22%, close to the iOS/macOS app-icon corner
MARK_W = 420          # monogram width inside the tile (82%); thin serifs need the room at 16-32 px

CANDIDATES = [
    # name, source svg, paper, ink
    ('ll-terracotta', 'monogram-burgundy.svg', '#e0a48e', '#41140e'),
    ('ll-bone', 'monogram-green.svg', '#f2e3d0', '#19231b'),
]


def tile_svg(src: Path, paper: str, ink: str, rounded: bool) -> str:
    s = src.read_text(encoding='utf-8')
    vw, vh = map(float, re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', s).group(1, 2))
    paths = '\n    '.join(re.findall(r'<path\b[^>]*/>', s))
    k = MARK_W / vw
    x, y = (TILE - MARK_W) / 2, (TILE - vh * k) / 2
    rx = f' rx="{RADIUS}"' if rounded else ''
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {TILE} {TILE}" width="{TILE}" height="{TILE}">\n'
            f'  <rect width="{TILE}" height="{TILE}"{rx} fill="{paper}"/>\n'
            f'  <g transform="translate({x:.2f} {y:.2f}) scale({k:.5f})" fill="{ink}" fill-rule="evenodd">\n'
            f'    {paths}\n  </g>\n</svg>\n')


def render(svg_path: Path, png_path: Path):
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', f'--user-data-dir={tmp}',
                        '--default-background-color=00000000', f'--window-size={TILE},{TILE}',
                        f'--screenshot={png_path}', svg_path.as_uri()],
                       check=True, capture_output=True, timeout=60)


def main():
    OUT.mkdir(exist_ok=True)
    for name, src, paper, ink in CANDIDATES:
        for suffix, rounded in (('', True), ('-square', False)):
            svg = OUT / f'{name}{suffix}.svg'
            svg.write_text(tile_svg(SRC / src, paper, ink, rounded), encoding='utf-8')
            big = OUT / f'{name}{suffix}-512.png'
            render(svg, big)
            im = Image.open(big).convert('RGBA')
            if rounded:
                for n in (32, 16):
                    im.resize((n, n), Image.LANCZOS).save(OUT / f'{name}-{n}.png')
                im.save(OUT / f'{name}.ico', sizes=[(16, 16), (32, 32), (48, 48)])
            else:
                im.convert('RGB').resize((180, 180), Image.LANCZOS).save(OUT / f'{name}-180.png')
        print('wrote', name)


if __name__ == '__main__':
    main()
