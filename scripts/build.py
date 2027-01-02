"""Build the Sculpture Myra static site from data/sculptures.json.

Usage:  python3 scripts/images.py   # only when photos are added or changed
        python3 scripts/build.py

Generates: index.html, gallery.html, gallery/{stone,wood,other}.html, works/<slug>.html,
resume.html, contact.html, 404.html, sitemap.xml, robots.txt. Hand-written assets live in css/site.css and js/site.js.
To add a sculpture: add an entry to data/sculptures.json (slug, title, category, material,
dimensions, images = paths to originals under img/), run images.py, then build.py. If it has two materials, or
belongs with others in the gallery's Material menu, add its material to MATERIAL_GROUPS too.
"""
import hashlib, json, os, re
from collections import Counter
from html import escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE_URL = 'https://www.sculpturemyra.com/'  # the host Vercel serves; the bare domain 308-redirects here
WORKS = json.load(open(os.path.join(ROOT, 'data', 'sculptures.json'), encoding='utf-8'))
IMGS = json.load(open(os.path.join(ROOT, 'data', 'images.json'), encoding='utf-8'))

CATS = [('stone', 'Stone'), ('wood', 'Wood'), ('other', 'Bronze, clay & more')]
CAT_NAME = dict(CATS)
# Gallery intro and meta description per page: (noun, materials). '' is the all-works gallery.
CAT_COPY = {'': ('sculptures', 'alabaster, marble, soapstone, hardwoods and bronze'),
            'stone': ('stone sculptures', 'alabaster, marble, soapstone and limestone'),
            'wood': ('wood sculptures', 'black walnut, teak, cherry, applewood and other hardwoods'),
            'other': ('sculptures', 'bronze, clay, ceramic and concrete')}
# The gallery's Material menu: the choices a material is listed under, when that isn't just its own name.
# Captions and work pages always show the material as it is in sculptures.json.
STEATITE = 'Steatite'  # steatite is another name for soapstone: set this to 'Soapstone' to list them together
MATERIAL_GROUPS = {'Alabaster & Teak': ['Alabaster', 'Teak'],
                   'Alaska Soapstone': ['Soapstone'],
                   'Cherry Wood': ['Cherry'],
                   'Cypress/Steatite': ['Cypress', STEATITE],
                   'Limestone & Wood': ['Limestone'],
                   'Orange Alabaster': ['Alabaster'],
                   'SW Soapstone': ['Soapstone'],
                   'Steatite': [STEATITE],
                   'Teak Wood': ['Teak']}
HERO = 'flying'
SITE_NAME = 'Myra Lehman, sculptor'
ARTIST = 'Myra Lehman'
SELECTED = ['heart-of-the-matter', 'union', 'mr-who', 'seeress', 'lapis', 'bronze-family',
            'emergence', 'whisper', 'luna-landing', 'torso-iii', 'cubic-ii', 'study-in-white']

for w in WORKS:
    w['pics'] = []
    for i in range(1, len(w['images']) + 1):
        name = f"{w['slug']}-{i}.jpg"
        m = IMGS[name]
        w['pics'].append({'name': name, 'w': m['w'], 'h': m['h']})
BY_SLUG = {w['slug']: w for w in WORKS}
TITLE_COUNT = Counter(w['title'] for w in WORKS)
# Fallback social image for pages without their own: the hero's first photo.
DEFAULT_OG_PIC = BY_SLUG[HERO]['pics'][0]

e = lambda s: escape(str(s), quote=True)


def versioned(path):
    """'css/site.css?v=<content hash>': vercel.json caches versioned CSS/JS for a year, so the URL must change
    whenever the file does. Re-run this script after editing css/site.css or js/site.js."""
    with open(os.path.join(ROOT, path), 'rb') as f:
        return f'{path}?v={hashlib.sha256(f.read()).hexdigest()[:10]}'


CSS, JS = versioned('css/site.css'), versioned('js/site.js')


def srcset(p, r='', ext='.jpg'):
    """The 900px and 2000px copies; ext='.webp' for the WebP copies scripts/images.py writes beside each JPEG."""
    name = p['name'][:-4] + ext
    return f"{r}img/web/sm/{name} 900w, {r}img/web/lg/{name} 2000w"


def img(w, i=0, size='sm', r='', cls='', loading='lazy', sizes=None, alt=None, priority=False):
    """A <picture>: WebP <source> first, the JPEG <img> as the fallback (css/site.css gives <picture>
    display: contents, so it lays out exactly like the bare <img>)."""
    p = w['pics'][i]
    alt = alt if alt is not None else (f"{w['title']}, {w['material']}".rstrip(', ') +
                                        (f" (view {i + 1})" if i else ''))
    fp = ' fetchpriority="high"' if priority else ''
    sizes = sizes or '(max-width: 700px) 100vw, 40vw'
    return (f'<picture><source type="image/webp" srcset="{srcset(p, r, ".webp")}" sizes="{sizes}">'
            f'<img src="{r}img/web/{size}/{p["name"]}" srcset="{srcset(p, r)}" '
            f'sizes="{sizes}" width="{p["w"]}" height="{p["h"]}" '
            f'alt="{e(alt)}" loading="{loading}"{fp} decoding="async"{f" class={chr(34)}{cls}{chr(34)}" if cls else ""}></picture>')


def number_words(n):
    """'Sixty-one' for 61, capitalised to start a sentence; digits from 100 up."""
    ones = ('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen '
            'sixteen seventeen eighteen nineteen').split()
    tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split()
    if n >= 100:
        return str(n)
    words = ones[n] if n < 20 else tens[n // 10 - 2] + (f'-{ones[n % 10]}' if n % 10 else '')
    return words.capitalize()


def material_phrase(material):
    """'an alabaster sculpture', 'a bronze sculpture', or 'a sculpture' when the material is unknown."""
    m = material.lower()
    if not m:
        return 'a sculpture'
    return f"{'an' if m[0] in 'aeiou' else 'a'} {m} sculpture"


def details(w):
    rows = [('Material', e(w['material'])), ('Dimensions', dimensions_html(w['dimensions'])),
            ('Collection', e(CAT_NAME[w['category']]))]
    return '<dl class="facts">' + ''.join(f'<div><dt>{k}</dt><dd>{v}</dd></div>' for k, v in rows if v) + '</dl>'


def page(r, title, body, *, active='', desc='', og_pic=None, canonical='', extra_head='', scripts=''):
    full = SITE_NAME if title is None else f'{title} | {SITE_NAME}'
    desc = desc or 'Stone, wood and bronze sculpture by Myra Lehman of Rye, New York. Original works and commissions.'
    og_pic = og_pic or DEFAULT_OG_PIC
    scale = min(1, 2000 / max(og_pic['w'], og_pic['h']))  # img/web/lg is 2000px on the long edge
    # canonical=None (the 404 page) has no URL of its own, so it gets neither tag.
    canon = '' if canonical is None else f'<link rel="canonical" href="{SITE_URL}{canonical}">\n'
    og_url = '' if canonical is None else f'<meta property="og:url" content="{SITE_URL}{canonical}">\n'
    nav = ''.join(
        f'<a href="{r}{href}"{" aria-current=page" if active == key else ""}>{label}</a>'
        for key, href, label in [('works', 'gallery.html', 'Works'), ('about', 'resume.html', 'About'),
                                 ('contact', 'contact.html', 'Contact')])
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(full)}</title>
<meta name="description" content="{e(desc)}">
{canon}<meta property="og:title" content="{e(full)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:type" content="website">
{og_url}<meta property="og:site_name" content="{e(SITE_NAME)}">
<meta property="og:image" content="{SITE_URL}img/web/lg/{og_pic['name']}">
<meta property="og:image:width" content="{round(og_pic['w'] * scale)}">
<meta property="og:image:height" content="{round(og_pic['h'] * scale)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="{r}fonts/marcellus-latin-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{r}{CSS}">
<link rel="apple-touch-icon" sizes="180x180" href="{r}apple-touch-icon.png">
<link rel="icon" type="image/png" sizes="32x32" href="{r}favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="{r}favicon-16x16.png">
<link rel="manifest" href="{r}site.webmanifest">
<meta name="theme-color" content="#cfcfcb">
{extra_head}
</head>
<body data-root="{r}">
<a class="skip" href="#main">Skip to content</a>
<header class="site-head">
  <a class="mark" href="{r}index.html">Myra Lehman</a>
  <nav aria-label="Main">{nav}</nav>
</header>
<main id="main">
{body}
</main>
<footer class="site-foot">
  <div class="foot-inner">
    <div>
      <p class="mark">Myra Lehman</p>
      <p>Sculptor, Rye, New York</p>
    </div>
    <ul class="foot-links">
      <li><a href="{r}gallery.html">Works</a></li>
      <li><a href="{r}resume.html">About</a></li>
      <li><a href="{r}contact.html">Contact</a></li>
    </ul>
    <ul class="foot-links">
      <li><a href="https://www.facebook.com/myra.lehman" rel="noopener">Facebook</a></li>
      <li><a href="https://www.linkedin.com/in/myra-lehman-8690094/" rel="noopener">LinkedIn</a></li>
    </ul>
  </div>
  <p class="credit"><a href="https://gordonholdingsco.com/">Site by Gordon Enterprises</a></p>
</footer>
<script src="{r}{JS}" defer></script>
{scripts}
</body>
</html>
'''


def material_groups(w):
    """The choices in the gallery's Material menu that include this piece."""
    return MATERIAL_GROUPS.get(w['material'], [w['material']] if w['material'] else [])


def tile(w, r, eager=False, priority=False):
    """A grid tile. The caption names the piece, so the photo is decorative (alt="") and the link reads it once.
    eager/priority: for the first tiles of a page whose largest image (LCP) is in the grid."""
    p = w['pics'][0]
    ar = p['w'] / p['h']
    # Second photo, shown on hover by js/site.js (fetched only then). Thumbnail-sized ones would look blurry, so skip them.
    alt = w['pics'][1] if len(w['pics']) > 1 and max(w['pics'][1]['w'], w['pics'][1]['h']) >= MIN_HOVER_EDGE else None
    hover = f' data-alt="{alt["name"]}"' if alt else ''
    return (f'<a class="tile" href="{r}works/{w["slug"]}.html" data-slug="{w["slug"]}" '
            f'data-title="{e(w["title"])}" data-material="{e(w["material"])}" data-groups="{e("|".join(material_groups(w)))}"{hover} '
            f'style="--ar:{ar:.4f}">'
            f'<span class="tile-img">{img(w, r=r, sizes="(max-width: 700px) 100vw, 33vw", alt="", loading="eager" if eager else "lazy", priority=priority)}</span>'
            f'<span class="tile-cap"><span class="t">{e(w["title"])}</span>'
            f'<span class="m">{e(w["material"])}</span></span></a>')


def works_json(works):
    return json.dumps([{'slug': w['slug'], 'title': w['title'], 'material': w['material'],
                        'dimensions': dimensions_text(w['dimensions']), 'dimsSpoken': dimensions_spoken(w['dimensions']),
                        'cat': CAT_NAME[w['category']],
                        'pics': [[p['name'], p['w'], p['h']] for p in w['pics']]} for w in works],
                      separators=(',', ':')).replace('</', '<\\/')


def preview_dialog():
    return '''<dialog class="viewer" id="viewer" aria-label="Sculpture preview">
  <div class="viewer-stage">
    <picture><source type="image/webp"><img alt="" id="viewer-img"></picture>
    <button class="v-btn v-prev" type="button" data-step="-1" aria-label="Previous angle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
    <button class="v-btn v-next" type="button" data-step="1" aria-label="Next angle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
  </div>
  <aside class="viewer-info">
    <button class="v-close" type="button" aria-label="Close preview"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    <h2 id="viewer-title"></h2>
    <dl class="facts" id="viewer-facts"></dl>
    <div class="viewer-thumbs" id="viewer-thumbs"></div>
    <p class="viewer-actions"><a class="btn" id="viewer-page" href="#">View this sculpture</a>
    <a class="btn btn-quiet" id="viewer-ask" href="#">Ask about it</a></p>
    <p class="viewer-count" id="viewer-count"></p>
  </aside>
</dialog>'''


# A second photo is only used as a tile's hover image when its long edge is at least this many pixels.
MIN_HOVER_EDGE = 600

def sort_controls(works):
    """Sort and material controls for a gallery page; js/site.js reorders and hides the tiles in #grid.
    Hidden until the script runs, so the page still reads fine without JavaScript."""
    mats = Counter(g for w in works for g in material_groups(w))
    opts = ''.join(f'<option value="{e(m)}">{e(m)} ({k})</option>' for m, k in sorted(mats.items()))
    return (f'<form class="sorter" id="sorter" hidden>'
            f'<label>Sort <select id="sort-by"><option value="">Featured</option>'
            f'<option value="az">Title A–Z</option><option value="za">Title Z–A</option>'
            f'<option value="material">Material</option></select></label>'
            f'<label>Material <select id="filter-material"><option value="">All materials</option>{opts}</select></label>'
            f'<p class="sorter-count" id="sorter-count" aria-live="polite"></p></form>')


# Tiles at the top of each gallery page that load eagerly instead of lazily. The LCP is tile 1 on phones but
# tile 2 on tablets and desktops (it sits beside tile 1 there), so both load eagerly; a third only competes for bandwidth.
EAGER_TILES = 2


def gallery_page(r, preset=''):
    counts = {c: sum(1 for w in WORKS if w['category'] == c) for c, _ in CATS}
    chips = [('', 'All', len(WORKS))] + [(c, n, counts[c]) for c, n in CATS]
    # Every page is built with only its own works, so the chips are plain links between real pages.
    filt = ''
    for c, n, k in chips:
        filt += (f'<a class="chip" href="{r}{"gallery/" + c + ".html" if c else "gallery.html"}"'
                 f'{" aria-current=page" if c == preset else ""}>{n} <span>{k}</span></a>')
    works = [w for w in WORKS if not preset or w['category'] == preset]
    # The LCP is one of the first tiles on these pages, so they load eagerly instead of after layout.
    tiles = ''.join(tile(w, r, eager=i < EAGER_TILES, priority=i == 0) for i, w in enumerate(works))
    noun, materials = CAT_COPY[preset]
    body = f'''<section class="page-intro wrap">
  <h1>Works</h1>
  <p>{number_words(len(works))} {noun} in {materials}. Select any piece for a closer look.</p>
  <nav class="filters" aria-label="Filter by collection">{filt}</nav>
  {sort_controls(works)}
</section>
<section class="justified wrap" id="grid">{tiles}</section>
{preview_dialog()}
<script type="application/json" id="works-data">{works_json(works)}</script>'''
    title = 'Works' if not preset else f'{CAT_NAME[preset]} sculpture'
    canon = 'gallery.html' if not preset else f'gallery/{preset}.html'
    desc = f'{number_words(len(works))} {noun} by Myra Lehman of Rye, New York, in {materials}.'
    return page(r, title, body, active='works', desc=desc, canonical=canon)


def parse_dimensions(dims):
    """[height, width, depth] in inches from an 'H"xW"xD"' string; None if it isn't exactly that shape."""
    parts = [x.strip().rstrip('"') for x in dims.split('x')]
    # plain numbers only: float() alone would also take 'nan', 'inf' and '1e3'
    if len(parts) != 3 or not all(re.fullmatch(r'\d+(\.\d+)?', x) for x in parts):
        return None
    return [float(x) for x in parts]


def num(v):
    return int(v) if v.is_integer() else v


def dimensions_text(dims, unit='in', key=True):
    """'23 × 7 × 9 in (H × W × D)' from '23"x7"x9"'; the string as typed when it doesn't parse."""
    vals = parse_dimensions(dims)
    if vals is None:
        return dims
    return ' × '.join(str(num(v)) for v in vals) + f' {unit}' + (' (H × W × D)' if key else '')


def dimensions_spoken(dims):
    """'23 inches high, 7 inches wide, 9 inches deep' for screen readers, which read '×' as 'times'; '' if it doesn't parse."""
    vals = parse_dimensions(dims)
    if vals is None:
        return ''
    return ', '.join(f'{num(v)} inches {k}' for v, k in zip(vals, ['high', 'wide', 'deep']))


def dimensions_html(dims):
    """The visible '23 × 7 × 9 in (H × W × D)', with the spoken form for screen readers (see site.js too)."""
    spoken = dimensions_spoken(dims)
    if not spoken:
        return e(dims)
    return f'<span aria-hidden="true">{e(dimensions_text(dims))}</span><span class="sr-only">{e(spoken)}</span>'


def dimensions_ld(dims):
    """schema.org height/width/depth from an 'H"xW"xD"' string (inches); {} if it isn't exactly that shape."""
    vals = parse_dimensions(dims)
    if vals is None:
        return {}
    q = lambda v: {'@type': 'QuantitativeValue', 'value': num(v), 'unitCode': 'INH'}
    return dict(zip(['height', 'width', 'depth'], map(q, vals)))


def artwork_ld(w):
    url = f'{SITE_URL}works/{w["slug"]}.html'
    ld = {'@context': 'https://schema.org', '@type': 'VisualArtwork', 'name': w['title'], 'url': url,
          'image': [f'{SITE_URL}img/web/lg/{p["name"]}' for p in w['pics']], 'artform': 'Sculpture',
          'creator': {'@type': 'Person', 'name': ARTIST}}
    if w['material']:
        ld['artMedium'] = w['material']
    ld.update(dimensions_ld(w['dimensions']))
    return ('<script type="application/ld+json">' +
            json.dumps(ld, ensure_ascii=False).replace('</', '<\\/') + '</script>')


def work_page(idx):
    w = WORKS[idx]
    r = '../'
    prev_w, next_w = WORKS[idx - 1], WORKS[(idx + 1) % len(WORKS)]
    thumbs = ''
    if len(w['pics']) > 1:
        thumbs = '<ul class="thumbs">' + ''.join(
            f'<li><button type="button" class="thumb" data-i="{i}" aria-label="Show angle {i + 1}"'
            f'{" aria-current=true" if i == 0 else ""}>'
            f'<picture><source type="image/webp" srcset="{r}img/web/sm/{p["name"][:-4]}.webp">'
            f'<img src="{r}img/web/sm/{p["name"]}" alt="" width="{p["w"]}" height="{p["h"]}" loading="lazy"></picture></button></li>'
            for i, p in enumerate(w['pics'])) + '</ul>'
    stage_nav = ''
    if len(w['pics']) > 1:
        stage_nav = ('<button class="v-btn v-prev" type="button" data-stage-step="-1" aria-label="Previous angle">'
                     '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>'
                     '<button class="v-btn v-next" type="button" data-stage-step="1" aria-label="Next angle">'
                     '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>'
                     f'<p class="stage-count" id="stage-count" aria-live="polite">Angle 1 of {len(w["pics"])}</p>')
    more = [x for x in WORKS if x['category'] == w['category'] and x['slug'] != w['slug']][:4]
    if len(more) < 4:
        more += [x for x in WORKS if x['category'] != w['category']][:4 - len(more)]
    more_html = ''.join(tile(x, r) for x in more)
    p0 = w['pics'][0]
    body = f'''<article class="work wrap">
  <div class="work-stage">
    <div class="stage">
      <button class="stage-btn" type="button" id="zoom" aria-label="View larger">
        {img(w, 0, 'lg', r, 'stage-img', 'eager', '(max-width: 900px) 100vw, 64vw')}
      </button>
      {stage_nav}
    </div>
    {thumbs}
  </div>
  <div class="work-info">
    <p class="crumb"><a href="{r}gallery/{w["category"]}.html">{e(CAT_NAME[w["category"]])}</a></p>
    <h1>{e(w["title"])}</h1>
    {details(w)}
    <p class="work-cta"><a class="btn" href="{r}contact.html?piece={w["slug"]}">Ask about this piece</a></p>
    <p class="note">Interested in something similar? Myra also takes commissions.</p>
    <nav class="pager" aria-label="More sculptures">
      <a href="{prev_w["slug"]}.html" rel="prev"><span>Previous</span>{e(prev_w["title"])}</a>
      <a href="{next_w["slug"]}.html" rel="next"><span>Next</span>{e(next_w["title"])}</a>
    </nav>
  </div>
</article>
<section class="more wrap">
  <h2>More in {e(CAT_NAME[w["category"]].lower())}</h2>
  <div class="justified">{more_html}</div>
</section>
{preview_dialog()}
<script type="application/json" id="works-data">{works_json([w])}</script>'''
    # Only dimensions that parse go in the description: free-text ones carry raw inch and foot marks.
    dims = parse_dimensions(w['dimensions']) and dimensions_text(w['dimensions'], 'inches', key=False)
    desc = f'{w["title"]}, {material_phrase(w["material"])} by Myra Lehman' + (f', {dims}.' if dims else '.')
    # Two works can share a title (Caduceus in alabaster and in bronze); the material tells their <title>s apart.
    title = f'{w["title"]}, {w["material"].lower()}' if TITLE_COUNT[w['title']] > 1 else w['title']
    return page(r, title, body, active='works', desc=desc, canonical=f'works/{w["slug"]}.html',
                og_pic=p0, extra_head=artwork_ld(w))


def index_page():
    r = ''
    h = BY_SLUG[HERO]
    sel = ''.join(tile(BY_SLUG[s], r) for s in SELECTED)
    body = f'''<section class="hero">
  <a class="hero-img" href="works/{h["slug"]}.html" aria-label="{e(h["title"])}, {e(h["material"])}">
    {img(h, 0, 'lg', r, '', 'eager', '100vw', alt=f'{h["title"]}, {h["material"]} sculpture by Myra Lehman', priority=True)}
  </a>
  <div class="hero-text wrap">
    <h1>Myra Lehman</h1>
    <div class="hero-side">
      <p>Sculpture in stone, wood and bronze, carved in Rye, New York for more than 45 years.</p>
      <p class="hero-caption">Shown: <a href="works/{h["slug"]}.html">{e(h["title"])}</a>, {e(h["material"].lower())}</p>
    </div>
  </div>
</section>
<section class="wrap section">
  <div class="section-head">
    <h2>Selected works</h2>
    <a class="link" href="gallery.html">See all {len(WORKS)} sculptures</a>
  </div>
  <div class="justified" id="grid">{sel}</div>
</section>
<section class="wrap section about-strip">
  <h2>The work</h2>
  <div class="prose">
    <p>Myra follows her ideas toward minimal abstraction, paying close attention to line and to negative space. The pieces are visualizations of mental processes and an expression of the character of each material, whether veined alabaster, Alaska soapstone or a length of black walnut.</p>
    <p>She studied at the Barsanti Studio in Pietrasanta, Italy, and later in Carrara. Her sculptures are in private collections from New York to California and the Netherlands.</p>
    <p class="row-links"><a class="btn" href="contact.html">Commission a piece</a> <a class="link" href="resume.html">Read about Myra</a></p>
  </div>
</section>
{preview_dialog()}
<script type="application/json" id="works-data">{works_json([BY_SLUG[s] for s in SELECTED])}</script>'''
    return page(r, None, body, canonical='',
                # Same candidates as the hero's WebP <source>, so phones preload the 900px copy; no href, so browsers
                # without imagesrcset support skip the preload rather than fetch the 2000px one, and type, so
                # browsers without WebP skip it and fetch the JPEG fallback. The preload issues the request, so it
                # needs fetchpriority too (Chromium otherwise starts it at Low).
                extra_head=f'<link rel="preload" as="image" type="image/webp" '
                           f'imagesrcset="{srcset(h["pics"][0], r, ".webp")}" imagesizes="100vw" fetchpriority="high">')


AWARDS = [
    ("First Prize Sculpture", "Mamaroneck Artist's Guild", 2008),
    ("First Prize Sculpture", "Greenwich Art Society", 2007),
    ("First Prize Sculpture", "White Plains Woman's Club", 2007),
    ("First Prize Sculpture", "Art Society of Old Greenwich", 2007),
    ("First Prize Sculpture", "Rye Art Center", 2006),
    ("First Prize Sculpture", "Greenwich Art Society", 2006),
    ("Third Prize Sculpture", "Art Society of Old Greenwich", 2006),
    ("Sculpture Prize", "Bedford Art Show", 2005),
    ("Sculpture Prize", "Bedford Art Show", 2004),
    ("Sculpture Prize", "Bedford Art Show", 2003),
    ("First Prize", "Beaux Arts Finale", 2003),
    ("Sculpture Prize", "Bedford Art Show", 2002),
    ("First Prize", "Bedford Art Show", 2002),
    ("First Prize", "White Plains Woman's Club", 2002),
    ("First Prize", "Mamaroneck Artist's Guild", 2001),
    ("Third Prize", "Art Society of Old Greenwich", 2000),
    ("First Prize", "Art Society of Old Greenwich", 1998),
    ("First Prize", "Beaux Arts Finale", 1997),
    ("First Prize", "Pleasantville Woman's Club", 1995),
    ("Club Award", "Mamaroneck Artist's Guild", 1993),
    ("Second Place", "Salmagundi", 1992),
    ("Second Place", "Art Society of Old Greenwich", 1992),
    ("Second Place", "Mari Galleries, Juried Fine Arts", 1991),
    ("First Prize", "Mamaroneck Woman's Club", 1991),
    ("Argos Award", "Putnam Arts Council", 1990),
    ("First Prize", "Rye Woman's Club, Beaux Arts", 1988),
]


def about_page():
    r = ''
    feat = BY_SLUG['serenity']
    rows = ''.join(f'<tr><td>{y}</td><td>{e(a)}</td><td>{e(o)}</td></tr>' for a, o, y in AWARDS)
    body = f'''<section class="about wrap">
  <div class="about-text">
    <h1>About Myra</h1>
    <div class="prose">
      <p>A lifelong artist, Myra Lehman has been making sculpture for more than 45 years. She works in many materials: alabaster, marble, limestone and soapstone, hardwoods from black walnut to Hawaiian koa, and bronze and clay.</p>
      <p>She studied with Ron Mineo, Sebastiano Mineo and Ira Chaffee at the Art Life Studio, and with Carla Rae Johnson at the County Center. In 1991 she studied at the Barsanti Studio in Pietrasanta, Italy, and she returned in September 2001 to study in Carrara.</p>
      <p>In 1989 she had a one-person show at the Rye Free Reading Room. Her work was shown at the Mari Gallery in Mamaroneck in 1993, and at Our World Gallery in Stamford, Connecticut, with two painters in May 2001. Her sculptures are in private collections in New York, New Jersey, Connecticut, Ohio, Maryland, Virginia, California and the Netherlands.</p>
      <p>Her work is inspired by travel to museums here and abroad. She follows her ideas toward minimalist abstraction, with attention to line and negative space. The themes are visualizations of mental processes and an expression of the characteristics of the materials.</p>
    </div>
  </div>
  <figure class="about-fig">
    <a href="works/{feat["slug"]}.html">{img(feat, 0, 'lg', r, '', 'eager', '(max-width: 900px) 100vw, 40vw')}</a>
    <figcaption><a href="works/{feat["slug"]}.html">{e(feat["title"])}</a>, {e(feat["material"].lower())}</figcaption>
  </figure>
</section>
<section class="wrap section">
  <h2>Awards</h2>
  <table class="awards"><caption class="sr-only">Awards by year</caption>
    <thead><tr><th scope="col">Year</th><th scope="col">Award</th><th scope="col">Exhibition</th></tr></thead>
    <tbody>{rows}</tbody></table>
</section>'''
    # From the bio above: she studied in Pietrasanta (1991) and in Carrara (2001).
    desc = ('Sculptor Myra Lehman studied in Pietrasanta and Carrara, Italy, and has won sculpture prizes '
            'from the Greenwich Art Society, Rye Art Center and Bedford Art Show.')
    return page(r, 'About', body, active='about', desc=desc, canonical='resume.html')


def contact_page():
    r = ''
    opts = ''.join(f'<option value="{w["slug"]}" data-title="{e(w["title"])}">{e(w["title"])}{f" ({e(w['material'])})" if w["material"] else ""}</option>'
                   for w in sorted(WORKS, key=lambda x: x['title'].lower()))
    body = f'''<section class="contact wrap">
  <div class="contact-intro">
    <h1>Contact</h1>
    <p>Ask about a sculpture you've seen here, or about commissioning a new piece. You'll get a reply by email.</p>
    <figure class="contact-fig" id="piece-fig" hidden></figure>
  </div>
  <form class="form" id="contact-form" method="post" action="/api/contact" novalidate>
    <div class="field">
      <label for="f-piece">What is this about?</label>
      <select id="f-piece" name="piece">
        <option value="">A general question</option>
        <option value="custom">Commissioning a new piece</option>
        <optgroup label="A sculpture on this site">{opts}</optgroup>
      </select>
    </div>
    <div class="field-row">
      <div class="field"><label for="f-name">Name</label><input id="f-name" name="name" autocomplete="name" required><p class="field-err" id="f-name-err" hidden></p></div>
      <div class="field"><label for="f-email">Email</label><input id="f-email" name="email" type="email" autocomplete="email" required><p class="field-err" id="f-email-err" hidden></p></div>
    </div>
    <div class="field-row">
      <div class="field"><label for="f-phone">Phone <span class="opt">(optional)</span></label><input id="f-phone" name="phone" type="tel" autocomplete="tel"></div>
      <div class="field" id="price-field"><label for="f-price">Budget <span class="opt">(optional)</span></label><input id="f-price" name="price" placeholder="e.g. $5,000 to $10,000"></div>
    </div>
    <div class="field"><label for="f-msg">Message</label><textarea id="f-msg" name="msg" rows="6" required></textarea><p class="field-err" id="f-msg-err" hidden></p></div>
    <div class="hp" aria-hidden="true"><label for="f-website">Leave this empty</label><input id="f-website" name="website" tabindex="-1" autocomplete="off"></div>
    <div class="cf-turnstile" data-sitekey="0x4AAAAAAGhhy0uy5TJoUdzU" data-action="contact"></div>
    <p class="form-status" id="form-status" role="status" aria-live="polite"></p>
    <noscript><p class="form-status err" id="needs-js">This form needs JavaScript. Please turn it on to send a message.</p></noscript>
    <button class="btn" type="submit">Send message</button>
  </form>
</section>
<script type="application/json" id="works-data">{works_json(WORKS)}</script>'''
    desc = "Ask Myra Lehman about a sculpture on this site, or about commissioning a new piece. You'll get a reply by email."
    return page(r, 'Contact', body, active='contact', desc=desc, canonical='contact.html',
                scripts='<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>')


def not_found_page():
    # Vercel serves 404.html for a missing path at any depth, so every link is root-absolute.
    r = '/'
    body = '''<section class="page-intro wrap">
  <h1>Page not found</h1>
  <p>This page doesn't exist or has moved. The sculptures are all still here.</p>
  <p class="row-links"><a class="btn" href="/gallery.html">See the works</a> <a class="link" href="/index.html">Go to the home page</a></p>
</section>'''
    return page(r, 'Page not found', body, canonical=None,
                extra_head='<meta name="robots" content="noindex">')


def robots():
    return f'User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}sitemap.xml\n'


def sitemap():
    urls = ['', 'gallery.html', 'resume.html', 'contact.html'] + [f'gallery/{c}.html' for c, _ in CATS] + \
           [f'works/{w["slug"]}.html' for w in WORKS]
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + \
        ''.join(f'  <url><loc>{SITE_URL}{u}</loc></url>\n' for u in urls) + '</urlset>\n'


def write(path, text):
    full = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, 'w', encoding='utf-8') as f:
        f.write(text)


if __name__ == '__main__':
    write('index.html', index_page())
    write('gallery.html', gallery_page(''))
    for c, _ in CATS:
        write(f'gallery/{c}.html', gallery_page('../', c))
    for i in range(len(WORKS)):
        write(f'works/{WORKS[i]["slug"]}.html', work_page(i))
    write('resume.html', about_page())
    write('contact.html', contact_page())
    write('404.html', not_found_page())
    write('sitemap.xml', sitemap())
    write('robots.txt', robots())
    print(f'Built {len(WORKS)} work pages + 9 pages')
