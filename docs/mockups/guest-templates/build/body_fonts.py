# Body fonts per template (Sara, Dec 19: "the body font went back to the plain default; is there a readable font that
# suits each template?"). Four readable families, each paired with a kind of heading font and each with its own Arabic:
#   rubik      Rubik / Mada      rounded corners: bubbly, candy, drip and chunky playful headings
#   plex       IBM Plex Sans / Vazirmatn   humanist, calm: serif and script headings
#   alexandria Alexandria (both) geometric grotesk: street, poster and condensed headings
#   readex     Readex Pro (both) warm and wide open: bakery, fresh and geometric headings
# The Arabic partners are picked light: Rubik's and Plex's own Arabic were 48 and 61 KB, Mada and Vazirmatn 29 and 40.
# Each template still loads one heading font and one body font. A body file takes the place of the page's Open Sans
# "basic" faces (English) or Tajawal (Arabic), with the same characters, so the page loads the same number of files.
# Sizes: size-adjust matches Open Sans' x-height (English) and Tajawal's width (Arabic), so every role keeps its size
# and no text grows out of its box; line metrics copy Open Sans / Tajawal and centre the letters the same way, and are
# written into the files too (woff2-metrics.mjs) for Safari, which ignores the @font-face overrides.
# Usage: python3 body_fonts.py  (network to Google Fonts; all SIL Open Font License)
import json, os, subprocess
from paths import PAL, FONTS
from gf_fonts import Font, ttf, chars, BASIC, AR, css, get, UA
import re, urllib.parse

FAM = {
    'rubik': ('Rubik', 'Mada'),
    'plex': ('IBM+Plex+Sans', 'Vazirmatn'),
    'alexandria': ('Alexandria', 'Alexandria'),
    'readex': ('Readex+Pro', 'Readex+Pro'),
}
BODY = {
    # picked from what the references pair with their headings: bubbly and cartoon boards (Hooshie, Morao, Crumbz,
    # Carmi's) use a soft rounded sans; taste, Cunea, Meltie, Odd Shift, Kernel and the meal-prep site a clean geometric
    # sans; the cake, candy-cart and hibiscus posts a light humanist sans under a serif or script heading.
    'rubik': 'ember doughy crumbs neon checker honey candy grape sweetshop chocorange cherrypink',
    'plex': 'espresso olive velvet satori chefgreen candycart menublue',
    'alexandria': 'records riot night crimson cobalt loco streetyellow freshprep tangerine taste softserve cookieblue bunday kernel',
    'readex': 'bakesale sky clay garden',
}
WHY = {
    'rubik': 'rounded like the heading, still plain enough for long text',
    'plex': 'calm and humanist next to a serif or script heading',
    'alexandria': 'geometric grotesk next to poster and condensed headings',
    'readex': 'warm, open letters with a large x-height',
}
ARS = 'نورث سايد كوفي الأكثر طلبا خدماتنا مواعيد العمل أضف إلى السلة اختر مشروبك'
LAT = 'Add a pastry to any latte and save 2.00 EGP. Choose your drink'

def fetch(spec, weight, text):
    body = css(f'{spec}:wght@{weight}&text={urllib.parse.quote(text, safe="")}', UA)
    return get(re.search(r'url\((https://[^)]+)\)', body).group(1))

def centre(f, sa, ref):
    """ascent/descent override (percent, before size-adjust): the reference's line box, letters centred like the reference."""
    RA, RD = ref.asc / ref.upm, -ref.desc / ref.upm
    mid = lambda g, s=1: (g.cap() * s / 2 + g.xh() * s / 2) / 2
    off = (RA - RD) / 2 - mid(ref)
    a = (RA + RD) / 2 + off + mid(f, sa); d = (RA + RD) - a
    return {'asc': round(a / sa * 100, 1), 'desc': round(d / sa * 100, 1)}

def main():
    out = os.path.join(FONTS)
    osans, taj = Font(ttf('Open+Sans:wght@400')), Font(ttf('Tajawal:wght@400'))
    spec, jobs = {}, []
    for fam, (lat, ar) in FAM.items():
        e = {'why': WHY[fam]}
        fl = Font(ttf(f'{lat}:wght@400')); fa = Font(ttf(f'{ar}:wght@400'))
        sa = round(min(1.08, max(0.86, osans.xh() / fl.xh())), 3)
        asa = round(min(1.08, max(0.86, taj.width(ARS) / fa.width(ARS))), 3)
        missing = [c for c in '@#%&€$0123456789' if ord(c) not in fl.cmap] + [c for c in 'ج.م٠١٢٣' if ord(c) not in fa.cmap]
        e.update(sizeAdjust=sa, metrics=centre(fl, sa, osans), arSizeAdjust=asa, arMetrics=centre(fa, asa, taj), missing=''.join(missing))
        for w, aw in ((400, 400), (600, 600)):
            n = f'body-{fam}-{w}.woff2'; open(os.path.join(out, n), 'wb').write(fetch(lat, w, chars(BASIC)))
            m = f'body-{fam}-ar-{aw}.woff2'; open(os.path.join(out, m), 'wb').write(fetch(ar, aw, chars(AR) + chars(BASIC)))
            e[f'file{w}'], e[f'ar{w}'] = n, m
            jobs.append({'in': os.path.join(out, n), 'out': os.path.join(out, n), **e['metrics']})
            jobs.append({'in': os.path.join(out, m), 'out': os.path.join(out, m), **e['arMetrics']})
        e['kb'] = round(sum(os.path.getsize(os.path.join(out, e[k])) for k in ('file400', 'file600')) / 1024, 1)
        e['arKb'] = round(sum(os.path.getsize(os.path.join(out, e[k])) for k in ('ar400', 'ar600')) / 1024, 1)
        spec[fam] = e
        print(fam.ljust(11), 'latin', e['kb'], 'KB  arabic', e['arKb'], 'KB  size', sa, asa, 'missing:', e['missing'] or 'none')
    json.dump(jobs, open('/tmp/body-jobs.json', 'w'))
    subprocess.run(['node', os.path.join(os.path.dirname(__file__), 'woff2-metrics.mjs'), '/tmp/body-jobs.json'], check=True)
    pal = json.load(open(PAL))
    for t in pal:
        t.pop('body', None)
        for fam, ids in BODY.items():
            if t['id'] in ids.split(): t['body'] = fam
    json.dump(pal, open(PAL, 'w'), indent=1)
    json.dump(spec, open(os.path.join(os.path.dirname(PAL), 'body-fonts.json'), 'w'), indent=1)
    print('templates without a body font:', [t['id'] for t in pal if 'body' not in t])

if __name__ == '__main__': main()
