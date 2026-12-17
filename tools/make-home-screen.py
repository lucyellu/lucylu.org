"""Give every app hosted under apps/<folder>/ a home-screen icon and manifest.

Reads apps/catalog.js, and for each access:'play' app writes home-icon-180.png, -192.png, -512.png and
manifest.webmanifest into its folder and adds the matching <link>/<meta> tags, plus /apps/install.js (the
"Get" sheet that opens for <app>/?install), to its index.html (between marker comments, so re-running just
refreshes them). The Home Screen label is the catalog's homeName if set, else the name; keep it to about 12
characters, since phones cut longer labels off. The icon is the app's icon from the App Garden (apps.js,
matched by its lucylu.org/apps/<folder>/ address; a catalog icon wins if set), using its borderless copy
from make-bleed-icons.py (run that first) so the phone's rounded corners don't cut into the icon's own. Apps with no icon get a
gradient tile from the catalog hue with the app's initial.

    python tools/make-home-screen.py            # all hosted apps
    python tools/make-home-screen.py paper-sim  # just these ids
"""
import json, re, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent / 'apps'
START, END = '<!-- home-screen:start -->', '<!-- home-screen:end -->'
FONTS = ['C:/Windows/Fonts/georgiab.ttf', 'C:/Windows/Fonts/arialbd.ttf', '/System/Library/Fonts/Supplemental/Georgia Bold.ttf',
         '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf']

def catalog():
    js = ("global.window={};require('vm').runInNewContext(require('fs').readFileSync(process.argv[1],'utf8'),{window:global.window});"
          "console.log(JSON.stringify(window.CATALOG.apps))")
    return json.loads(subprocess.check_output(['node', '-e', js, str(ROOT / 'catalog.js')]))

def garden_icons():
    """Folder name -> icon path, from the App Garden's apps.js (one app per line)."""
    out = {}
    for m in re.finditer(r'publicUrl: "https://(?:www\.)?lucylu\.org/apps/([\w-]+)/?"[^\n]*?icon: "([^"]+)"',
                         (ROOT / 'apps.js').read_text(encoding='utf-8')):
        out.setdefault(m.group(1), m.group(2))
    return out

GARDEN = garden_icons()

def icon_source(app):
    folder = app['url'].strip('/')
    rel = app.get('icon') or GARDEN.get(folder)
    if not rel:                                     # an icon file named after the app, if the App Garden has one
        rel = next((f'icons/{n}{ext}' for n in (app['id'], folder) for ext in ('.png', '.ico')
                    if (ROOT / 'icons' / f'{n}{ext}').exists()), None)
    if not rel: return None
    bled = ROOT / 'icons' / 'bleed' / (Path(rel).stem + '.png')   # borderless copy from make-bleed-icons.py
    png = (ROOT / rel).with_suffix('.png')          # icons/x.png is sharper than icons/x.ico where both exist
    for p in (bled, png, ROOT / rel):
        if p.exists(): return p
    return None

def opaque_square(im):
    """Trim see-through margins, then fill what is still see-through (rounded corners) with the colour
    just inside the icon's top edge, and pad to a square of that colour."""
    im = im.convert('RGBA')
    box = im.getchannel('A').point(lambda v: 255 if v > 200 else 0).getbbox()
    if box: im = im.crop(box)
    w, h = im.size
    fill = im.getpixel((w // 2, max(1, round(h * .08))))
    fill = fill[:3] + (255,) if fill[3] > 200 else (0, 0, 0, 255)
    side = max(w, h)
    bg = Image.new('RGBA', (side, side), fill)
    bg.alpha_composite(im, ((side - w) // 2, (side - h) // 2))
    return bg.convert('RGB')

def tile(app, size):
    src = icon_source(app)
    if src:
        return opaque_square(Image.open(src)).resize((size, size), Image.LANCZOS)
    c0, c1 = [tuple(int(h.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)) for h in app['hue']]
    im = Image.new('RGB', (size, size)); px = im.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * size - 2)
            px[x, y] = tuple(round(c0[i] + (c1[i] - c0[i]) * t) for i in range(3))
    mid = [(c0[i] + c1[i]) / 2 for i in range(3)]
    ink = (24, 24, 28) if 0.299 * mid[0] + 0.587 * mid[1] + 0.114 * mid[2] > 150 else (255, 255, 255)   # readable on light or dark tiles
    font = None
    for f in FONTS:
        try: font = ImageFont.truetype(f, int(size * .56)); break
        except OSError: pass
    ImageDraw.Draw(im).text((size / 2, size / 2), app['name'][0].upper(), font=font, fill=ink, anchor='mm')
    return im

def tracked(folder):
    r = subprocess.run(['git', 'ls-files', '--error-unmatch', str(folder / 'index.html')], cwd=ROOT, capture_output=True)
    return r.returncode == 0

only = set(sys.argv[1:])
for a in catalog():
    if a.get('access') != 'play' or (only and a['id'] not in only): continue
    folder = ROOT / a['url'].strip('/'); page = folder / 'index.html'
    if not page.exists() or not tracked(folder):
        print('skip', a['id'], '(no page, or not committed yet)'); continue
    for px in (180, 192, 512): tile(a, px).save(folder / f'home-icon-{px}.png')
    label = a.get('homeName') or a['name']
    theme = a['hue'][0]
    (folder / 'manifest.webmanifest').write_text(json.dumps({
        'id': './', 'name': a['name'], 'short_name': label, 'description': a['subtitle'], 'start_url': './', 'scope': './',
        'display': 'standalone', 'background_color': theme, 'theme_color': theme,
        'icons': [{'src': 'home-icon-180.png', 'sizes': '180x180', 'type': 'image/png'},
                  {'src': 'home-icon-192.png', 'sizes': '192x192', 'type': 'image/png'},
                  {'src': 'home-icon-512.png', 'sizes': '512x512', 'type': 'image/png'},
                  {'src': 'home-icon-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'}]}, indent=2) + '\n')
    name = label.replace('&', '&amp;').replace('"', '&quot;')
    block = (f'{START}\n    <link rel="manifest" href="manifest.webmanifest">\n    <script src="/apps/install.js" defer></script>\n    <link rel="apple-touch-icon" href="home-icon-180.png">\n'
             f'    <meta name="apple-mobile-web-app-capable" content="yes">\n    <meta name="mobile-web-app-capable" content="yes">\n'
             f'    <meta name="apple-mobile-web-app-title" content="{name}">\n    {END}')
    html = page.read_text(encoding='utf-8')
    html = re.sub(re.escape(START) + r'.*?' + re.escape(END), lambda m: block, html, flags=re.S) if START in html \
        else re.sub(r'</head>', lambda m: f'    {block}\n  </head>', html, count=1, flags=re.I)
    page.write_text(html, encoding='utf-8'); print('ok  ', a['id'])
