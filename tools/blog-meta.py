"""Fill in what search engines and link previews read on the blog, from the Blog list and the posts themselves.

    python tools/blog-meta.py

For every post on the Blog list (blog/index.html) it:
  - ends the description cleanly (a full stop, or an ellipsis where it was cut off mid-word),
  - picks a preview image: the post's cover if it has one, else its first photo that is wide enough,
    else a title card drawn here (blog/img/<slug>/card.png),
  - writes the published date, Twitter tags, a feed link and schema.org BlogPosting data
    between <!-- blog-meta --> markers in the <head>.
It also writes blog/feed.xml (RSS) and sets each sitemap.xml <lastmod> to a real date: the post's date for
posts, the last commit that touched the page for everything else (today, if the page has uncommitted changes).

It only changes a file when something in it is different, so running it twice changes nothing.
Blog Studio runs it after each publish, preview, hide and show. Posts that aren't on the Blog list
(private or hidden ones) are left alone.
"""
import html
import json
import re
import subprocess
import sys
from datetime import date, datetime, timezone
from email.utils import format_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://lucylu.org"
DEFAULT_IMAGE = f"{SITE}/og-image.jpg"
FEED_TITLE = "Lucy Lu - Blog"
FEED_DESC = "Essays and math write-ups by Lucy Lu."
START, END = "<!-- blog-meta: written by tools/blog-meta.py -->", "<!-- /blog-meta -->"
BLOCK_RE = re.compile(re.escape(START) + r".*?" + re.escape(END) + r"\r?\n?", re.S)

esc = lambda s: html.escape(s, quote=True)


def read(path):
    with open(path, encoding="utf-8", newline="") as f:  # keep each file's own line endings
        return f.read()


def write_if_changed(path, text):
    old = read(path) if path.exists() else None
    if old != text:
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(text)
        return True
    return False


def blog_list():
    """Posts on the Blog list, as dicts with slug, title and date, newest first."""
    text = read(ROOT / "blog" / "index.html")
    posts = []
    for m in re.finditer(r'<li><a href="/blog/([^"/]+)/">(.*?)</a>\s*<span class="note">(\d{4}-\d{2}-\d{2})</span>', text):
        posts.append({"slug": m[1], "title": html.unescape(re.sub(r"<[^>]+>", "", m[2])).strip(), "date": m[3]})
    return sorted(posts, key=lambda p: p["date"], reverse=True)


def meta_content(head, attr, name):
    m = re.search(rf'<meta {attr}="{re.escape(name)}" content="([^"]*)"', head)
    return html.unescape(m[1]) if m else None


def set_meta(head, attr, name, value):
    """Replace a <meta>'s content; returns the new head (unchanged if the tag isn't there)."""
    return re.sub(rf'(<meta {attr}="{re.escape(name)}" content=")[^"]*(")', lambda m: m[1] + esc(value) + m[2], head, count=1)


def tidy_description(d):
    d = re.sub(r"\s+", " ", d or "").strip()
    ends = ".!?…"
    if not d or d[-1] in ends or (d[-1] in "\"'”’)" and len(d) > 1 and d[-2] in ends):
        return d
    if len(d) >= 140:  # Studio cuts the first paragraph at 160 characters, often mid-word
        cut = d[:157].rsplit(" ", 1)[0].rstrip(",;:-–—\"“' ")
        return cut + "…"
    return d + "."


def image_size(path):
    try:
        from PIL import Image
        with Image.open(path) as im:
            return im.size
    except Exception:
        return None


def first_photo(page):
    """The first image in the post that works as a link preview: a raster file on this site, at least 600 px wide
    and not taller than it is wide. Returns (url, (w, h)) or None."""
    body = page.split("</head>", 1)[-1]
    for src in re.findall(r'<img [^>]*?src="([^"]+)"', body):
        if not src.startswith("/") or not re.search(r"\.(jpe?g|png|webp)$", src, re.I):
            continue
        size = image_size(ROOT / src.lstrip("/"))
        if size and size[0] >= 600 and size[0] >= size[1]:
            return SITE + src, size
    return None


def draw_card(post, out):
    """A 1200x630 title card in the blog's paper-and-ink colours."""
    from PIL import Image, ImageDraw, ImageFont
    W, H, pad = 1200, 630, 84
    paper, ink, muted, accent = (246, 243, 236), (27, 26, 23), (92, 88, 79), (138, 51, 36)
    fonts = Path("C:/Windows/Fonts")
    def font(name, size):
        for p in (fonts / name, Path("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf")):
            if p.exists():
                return ImageFont.truetype(str(p), size)
        return ImageFont.load_default(size)
    im = Image.new("RGB", (W, H), paper)
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 14], fill=accent)
    small = font("georgia.ttf", 26)
    d.text((pad, pad - 6), "LUCY LU  ·  BLOG", font=small, fill=accent, spacing=0)

    # The largest title size (down to 44 px) that fits between the label and the footer rule.
    top, bottom = 150, H - 140
    words, box_w = post["title"].replace("'", "’").split(), W - 2 * pad
    for size in range(84, 43, -4):
        f = font("georgiab.ttf", size)
        lines, line = [], ""
        for w in words:
            t = (line + " " + w).strip()
            if d.textlength(t, font=f) <= box_w or not line:
                line = t
            else:
                lines.append(line); line = w
        lines.append(line)
        if int(size * 1.18) * len(lines) <= bottom - top:
            break
    lh = int(size * 1.18)
    y = top + (bottom - top - lh * len(lines)) // 2
    for ln in lines:
        d.text((pad, y), ln, font=f, fill=ink)
        y += lh

    d.line([pad, H - 116, W - pad, H - 116], fill=(214, 209, 198), width=2)
    try:
        nice = datetime.fromisoformat(post["date"]).strftime("%d %B %Y").lstrip("0")
    except ValueError:
        nice = post["date"]
    d.text((pad, H - 66), nice, font=small, fill=muted, anchor="ls")
    d.text((W - pad, H - 66), "lucylu.org", font=small, fill=muted, anchor="rs")
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp.png")
    im.save(tmp, "PNG", optimize=True)
    if out.exists() and out.read_bytes() == tmp.read_bytes():
        tmp.unlink()
    else:
        tmp.replace(out)


def block(lines):
    return START + "\n" + "\n".join(lines) + "\n" + END + "\n"


def put_block(page, lines):
    """Write the block just before the first icon link (or </head>), replacing any earlier one."""
    page = BLOCK_RE.sub("", page)
    at = page.find('<link rel="icon"')
    if at < 0:
        at = page.find("</head>")
    return page[:at] + block(lines) + page[at:]


def update_post(post):
    path = ROOT / "blog" / post["slug"] / "index.html"
    if not path.exists():
        return None
    page = read(path)
    head, rest = page.split("</head>", 1)
    if 'name="robots" content="noindex"' in head:
        return None

    desc = tidy_description(meta_content(head, "name", "description"))
    head = set_meta(head, "name", "description", desc)
    head = set_meta(head, "property", "og:description", desc)

    image, size = meta_content(head, "property", "og:image") or DEFAULT_IMAGE, None
    card = ROOT / "blog" / "img" / post["slug"] / "card.png"
    if image == DEFAULT_IMAGE or image.endswith("/card.png"):
        found = first_photo(page)
        if found:
            image, size = found
            if card.exists():
                card.unlink()
        else:
            draw_card(post, card)
            image, size = f"{SITE}/blog/img/{post['slug']}/card.png", (1200, 630)
    elif image.startswith(SITE + "/"):
        size = image_size(ROOT / image[len(SITE) + 1:])
    head = set_meta(head, "property", "og:image", image)
    # Earlier copies of these tags outside the block, so there's only ever one of each.
    head = re.sub(r'<meta (name="twitter:(title|description|image)"|property="(og:image:(width|height)|article:published_time)") content="[^"]*">\r?\n', "", head)

    url = f"{SITE}/blog/{post['slug']}/"
    ld = {"@context": "https://schema.org", "@type": "BlogPosting", "headline": post["title"], "description": desc,
          "datePublished": post["date"], "url": url, "mainEntityOfPage": url, "image": image,
          "author": {"@type": "Person", "name": "Lucy Lu", "url": SITE + "/"}}
    lines = [f'<meta property="article:published_time" content="{post["date"]}">']
    if size:
        lines += [f'<meta property="og:image:width" content="{size[0]}">', f'<meta property="og:image:height" content="{size[1]}">']
    lines += [f'<meta name="twitter:title" content="{esc(post["title"])}">',
              f'<meta name="twitter:description" content="{esc(desc)}">',
              f'<meta name="twitter:image" content="{esc(image)}">',
              f'<link rel="alternate" type="application/rss+xml" title="{FEED_TITLE}" href="/blog/feed.xml">',
              '<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False).replace("</", "<\\/") + "</script>"]
    new = put_block(head + "</head>", lines)[:-len("</head>")] + "</head>" + rest
    write_if_changed(path, new)
    return {**post, "desc": desc, "url": url}


def update_index():
    path = ROOT / "blog" / "index.html"
    page = read(path)
    head, rest = page.split("</head>", 1)
    head = set_meta(head, "property", "og:title", "Blog - Lucy Lu")
    head = set_meta(head, "property", "og:type", "website")
    head = re.sub(r'<meta name="twitter:(title|description|image)" content="[^"]*">\r?\n', "", head)
    desc = meta_content(head, "name", "description") or FEED_DESC
    lines = ['<meta name="twitter:title" content="Blog - Lucy Lu">',
             f'<meta name="twitter:description" content="{esc(desc)}">',
             f'<meta name="twitter:image" content="{DEFAULT_IMAGE}">',
             f'<link rel="alternate" type="application/rss+xml" title="{FEED_TITLE}" href="/blog/feed.xml">']
    write_if_changed(path, put_block(head + "</head>", lines)[:-len("</head>")] + "</head>" + rest)


def write_feed(posts):
    def rfc822(d):
        return format_datetime(datetime.fromisoformat(d).replace(hour=12, tzinfo=timezone.utc))
    items = []
    for p in posts:
        items.append(f"""  <item>
    <title>{esc(p["title"])}</title>
    <link>{p["url"]}</link>
    <guid isPermaLink="true">{p["url"]}</guid>
    <pubDate>{rfc822(p["date"])}</pubDate>
    <description>{esc(p["desc"])}</description>
  </item>""")
    newest = rfc822(posts[0]["date"]) if posts else rfc822(date.today().isoformat())
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>{FEED_TITLE}</title>
  <link>{SITE}/blog/</link>
  <atom:link href="{SITE}/blog/feed.xml" rel="self" type="application/rss+xml"/>
  <description>{FEED_DESC}</description>
  <language>en</language>
  <lastBuildDate>{newest}</lastBuildDate>
{chr(10).join(items)}
</channel>
</rss>
"""
    write_if_changed(ROOT / "blog" / "feed.xml", xml)


def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8").stdout.strip()


def page_date(loc):
    """When the page at this sitemap address last changed: today if it has uncommitted changes, else its last commit."""
    rel = loc[len(SITE):].lstrip("/")
    f = (rel + "index.html") if (not rel or rel.endswith("/")) else rel
    if not (ROOT / f).exists():
        return None
    if git("status", "--porcelain", "--", f):
        return date.today().isoformat()
    return git("log", "-1", "--format=%cs", "--", f) or None


def update_sitemap(posts):
    by_url = {p["url"]: p["date"] for p in posts}
    path = ROOT / "sitemap.xml"
    text = read(path)

    def fix(m):
        loc = m[1]
        when = by_url.get(loc) or page_date(loc)
        return f"<url><loc>{loc}</loc>" + (f"<lastmod>{when}</lastmod>" if when else "") + "</url>"
    write_if_changed(path, re.sub(r"<url><loc>([^<]+)</loc>(?:<lastmod>[^<]*</lastmod>)?</url>", fix, text))


def main():
    posts = [p for p in (update_post(p) for p in blog_list()) if p]
    update_index()
    write_feed(posts)
    update_sitemap(posts)
    print(f"blog-meta: {len(posts)} posts, blog/feed.xml, sitemap.xml")


if __name__ == "__main__":
    sys.exit(main())
