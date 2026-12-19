# Fetches heading fonts for templates that fonts.py has no subset for, straight from Google Fonts (all SIL Open Font
# License), with no fonttools needed: the woff2 files are Google's own latin and arabic subsets, and the size and
# line metrics are read from the full TTF with a small reader below. Same rules as fonts.py: size-adjust matches
# Poppins 600 width on a sample line (capped by cap height), ascent/descent copy Poppins, Arabic matches Tajawal 700.
# Usage: python3 gf_fonts.py  (needs network to fonts.googleapis.com and fonts.gstatic.com)
import json, os, re, struct, urllib.parse, urllib.request
from paths import PAL, FONTS, SRC_FONTS
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36'
# template id -> (latin family spec, arabic family spec); a spec is what Google Fonts' css2 takes after family=
GF = {
 'garden': ('Bowlby+One', 'Lalezar'),
 'honey': ('Cherry+Bomb+One', 'Lemonada:wght@700'),
 'candy': ('Shrikhand', 'Badeen+Display'),
 'grape': ('Gluten:wght@800', 'Marhey:wght@700'),
 'softserve': ('Grandstander:wght@800', 'Baloo+Bhaijaan+2:wght@800'),
 'velvet': ('Abril+Fatface', 'El+Messiri:wght@700'),
 'sweetshop': ('Sniglet:wght@800', 'Reem+Kufi+Fun:wght@700'),
 'bunday': ('Luckiest+Guy', 'Rakkas'),
 'loco': ('Bungee', 'Lalezar'),
 'chefgreen': ('Cherry+Swash:wght@700', 'Reem+Kufi:wght@700'),
 'taste': ('Fredoka:wght@700', 'Baloo+Bhaijaan+2:wght@800'),
 'chocorange': ('Chewy', 'Marhey:wght@700'),
 'satori': ('Yeseva+One', 'Noto+Naskh+Arabic:wght@700'),
 'cookieblue': ('Baloo+2:wght@800', 'Baloo+Bhaijaan+2:wght@800'),
 'menublue': ('Lobster', 'Mirza:wght@700'),
 'cherrypink': ('Righteous', 'Lemonada:wght@700'),
 'candycart': ('Young+Serif', 'El+Messiri:wght@700'),
 'kernel': ('Bricolage+Grotesque:wght@800', 'Cairo:wght@900'),
 'freshprep': ('Antonio:wght@700', 'Changa:wght@800'),
 'streetyellow': ('League+Gothic', 'Lalezar'),
 'tangerine': ('Syne:wght@800', 'Readex+Pro:wght@700'),
}
SAMPLE = 'Northside Coffee Top picks Our services Opening hours Flat white 85 EGP Add to cart'
ARS = 'نورث سايد كوفي الأكثر طلبا خدماتنا مواعيد العمل أضف إلى السلة'

def get(url, ua=None):
    req = urllib.request.Request(url, headers={'User-Agent': ua} if ua else {})
    with urllib.request.urlopen(req, timeout=60) as r: return r.read()

def css(spec, ua=None): return get(f'https://fonts.googleapis.com/css2?family={spec}&display=swap', ua).decode()

def ttf(spec):
    os.makedirs(SRC_FONTS, exist_ok=True)
    p = os.path.join(SRC_FONTS, re.sub(r'[^A-Za-z0-9]+', '_', spec) + '.ttf')
    if not os.path.exists(p):
        url = re.search(r'url\((https://[^)]+\.ttf)\)', css(spec)).group(1)
        open(p, 'wb').write(get(url))
    return p

BASIC = 'U+0020-007E,U+00A0,U+00A9,U+00AE,U+00B7,U+00D7,U+2009-200A,U+2011,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+20AC,U+2122,U+2212'
AR = 'U+0020,U+00A0,U+060C,U+061B,U+061F,U+0621-0652,U+0660-066C,U+0640,U+200C-200F,U+2013-2014,U+0021,U+0025-002F,U+0030-0039,U+003A,U+00D7'

def chars(ranges):
    out = []
    for r in ranges.split(','):
        a, _, b = r[2:].partition('-'); out += [chr(c) for c in range(int(a, 16), int(b or a, 16) + 1)]
    return ''.join(out)

def woff2(spec, subset):
    # Google Fonts' text= gives one small file with just these characters (the same ranges fonts.py keeps), with the
    # shaping it needs for them; much smaller than its whole latin or arabic subset.
    text = urllib.parse.quote(chars(BASIC if subset == 'latin' else AR), safe='')
    body = css(f'{spec}&text={text}', UA)
    return get(re.search(r'url\((https://[^)]+)\)', body).group(1))

def woff2_block(spec, subset):
    blocks = re.findall(r'/\* ([\w-]+) \*/\s*@font-face\s*{([^}]*)}', css(spec, UA))
    for name, body in blocks:
        if name == subset: return get(re.search(r'url\((https://[^)]+\.woff2)\)', body).group(1))
    raise SystemExit(f'{spec}: no {subset} subset')

class Font:
    def __init__(self, path):
        d = self.d = open(path, 'rb').read()
        n = struct.unpack('>H', d[4:6])[0]
        self.t = {d[12 + 16 * i:16 + 16 * i].decode('latin1'): struct.unpack('>II', d[20 + 16 * i:28 + 16 * i]) for i in range(n)}
        self.upm = struct.unpack('>H', self.tab('head')[18:20])[0]
        self.loc_long = struct.unpack('>h', self.tab('head')[50:52])[0]
        hh = self.tab('hhea'); self.asc, self.desc = struct.unpack('>hh', hh[4:8]); self.nhm = struct.unpack('>H', hh[34:36])[0]
        self.cmap = self._cmap()
    def tab(self, tag): o, l = self.t[tag]; return self.d[o:o + l]
    def _cmap(self):
        c = self.tab('cmap'); n = struct.unpack('>H', c[2:4])[0]; best = None
        for i in range(n):
            pid, eid, off = struct.unpack('>HHI', c[4 + 8 * i:12 + 8 * i]); fmt = struct.unpack('>H', c[off:off + 2])[0]
            if pid in (0, 3) and fmt in (4, 12) and (best is None or fmt == 12): best = (off, fmt)
        off, fmt = best; m = {}
        if fmt == 4:
            seg = struct.unpack('>H', c[off + 6:off + 8])[0] // 2; b = off + 14
            ends = struct.unpack(f'>{seg}H', c[b:b + 2 * seg]); b += 2 * seg + 2
            starts = struct.unpack(f'>{seg}H', c[b:b + 2 * seg]); b += 2 * seg
            deltas = struct.unpack(f'>{seg}h', c[b:b + 2 * seg]); b += 2 * seg; ro = b
            for i in range(seg):
                for ch in range(starts[i], ends[i] + 1):
                    if ch == 0xFFFF: continue
                    r = struct.unpack('>H', c[ro + 2 * i:ro + 2 * i + 2])[0]
                    if r == 0: g = (ch + deltas[i]) & 0xFFFF
                    else:
                        a = ro + 2 * i + r + 2 * (ch - starts[i]); g = struct.unpack('>H', c[a:a + 2])[0]
                        if g: g = (g + deltas[i]) & 0xFFFF
                    if g: m[ch] = g
        else:
            k = struct.unpack('>I', c[off + 12:off + 16])[0]
            for i in range(k):
                s, e, g = struct.unpack('>III', c[off + 16 + 12 * i:off + 28 + 12 * i])
                for ch in range(s, e + 1): m[ch] = g + ch - s
        return m
    def adv(self, g):
        h = self.tab('hmtx'); g = min(g, self.nhm - 1); return struct.unpack('>H', h[4 * g:4 * g + 2])[0]
    def width(self, text): return sum(self.adv(self.cmap[ord(ch)]) for ch in text if ord(ch) in self.cmap) / self.upm
    def ymax(self, ch):
        g = self.cmap.get(ord(ch))
        if not g or 'glyf' not in self.t: return None
        lo = self.tab('loca')
        a = struct.unpack('>I', lo[4 * g:4 * g + 4])[0] if self.loc_long else 2 * struct.unpack('>H', lo[2 * g:2 * g + 2])[0]
        b = struct.unpack('>I', lo[4 * g + 4:4 * g + 8])[0] if self.loc_long else 2 * struct.unpack('>H', lo[2 * g + 2:2 * g + 4])[0]
        return None if a == b else struct.unpack('>h', self.tab('glyf')[a + 8:a + 10])[0] / self.upm
    def xh(self):
        return self.ymax('x') or self.cap() * .7
    def cap(self):
        o = self.tab('OS/2')
        if struct.unpack('>H', o[0:2])[0] >= 2 and len(o) >= 90:
            c = struct.unpack('>h', o[88:90])[0]
            if c > 0: return c / self.upm
        g = self.cmap[ord('H')]; lo = self.tab('loca')
        a = struct.unpack('>I', lo[4 * g:4 * g + 4])[0] if self.loc_long else 2 * struct.unpack('>H', lo[2 * g:2 * g + 2])[0]
        return struct.unpack('>h', self.tab('glyf')[a + 8:a + 10])[0] / self.upm

def main():
    pop = Font(ttf('Poppins:wght@600')); taj = Font(ttf('Tajawal:wght@700'))
    pal = json.load(open(PAL))
    for t in pal:
        if t['id'] not in GF: continue
        lat, ar = GF[t['id']]
        f = Font(ttf(lat))
        text = SAMPLE.upper() if t['touch'].get('caps') else SAMPLE
        sa = pop.width(SAMPLE) / f.width(text)
        lim = (0.94 if t['touch'].get('caps') else 1.04) * pop.cap() / f.cap()
        sa = max(.62, min(1.12, min(sa, lim)))
        data = woff2(lat, 'latin'); out = f"{FONTS}/{t['id']}-latin.woff2"; open(out, 'wb').write(data)
        t.update(font=lat.split(':')[0].replace('+', ' '), fontFile=f"fonts/{t['id']}-latin.woff2", kb=round(len(data) / 1024, 1),
                 sizeAdjust=round(sa, 3), capRatio=round(f.cap() * sa / pop.cap(), 2),
                 metrics={'asc': round(pop.asc / pop.upm / sa * 100, 1), 'desc': round(-pop.desc / pop.upm / sa * 100, 1)})
        a = Font(ttf(ar))
        asa = max(.75, min(1.15, taj.width(ARS) / max(.01, a.width(ARS))))
        data = woff2(ar, 'arabic'); out = f"{FONTS}/{t['id']}-arabic.woff2"; open(out, 'wb').write(data)
        t.update(arFont=ar.split(':')[0].replace('+', ' '), arFile=f"fonts/{t['id']}-arabic.woff2", arKb=round(len(data) / 1024, 1), arSizeAdjust=round(asa, 3))
        print(t['id'].ljust(10), t['font'].ljust(16), t['kb'], 'KB sa', t['sizeAdjust'], '| AR', t['arFont'], t['arKb'], 'KB sa', t['arSizeAdjust'])
    json.dump(pal, open(PAL, 'w'), indent=1)

if __name__ == '__main__': main()
