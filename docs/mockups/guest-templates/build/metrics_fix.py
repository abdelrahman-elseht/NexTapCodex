# Optical fixes for template heading fonts used in small labels (Dec 19, after Sara's review on a phone):
# 1. Vertical centre: each font's capitals sit at a different height inside the line, so a label could ride above
#    its icon. The ascent/descent overrides are re-split (same total line height) so the capitals' middle sits where
#    Poppins puts it.
# 2. Buttons and small labels: a very condensed face looks small there, so it gets a second @font-face ("TplUi") on the same file
#    sized up until its width is close to Poppins; a very wide face looks stretched, so buttons keep the plain font.
# Reads full TTFs through gf_fonts.py (Google Fonts, no fonttools). Writes the fields into templates-v2.json.
import json
from paths import PAL
from gf_fonts import Font, ttf, GF
SPEC = {'Playfair Display': 'Playfair+Display:wght@700', 'DM Serif Display': 'DM+Serif+Display', 'Titan One': 'Titan+One',
        'Anton': 'Anton', 'Oswald': 'Oswald:wght@700', 'Rammetto One': 'Rammetto+One', 'Chango': 'Chango', 'Bebas Neue': 'Bebas+Neue',
        'Lilita One': 'Lilita+One', 'Big Shoulders Display': 'Big+Shoulders+Display:wght@800', 'Barlow Condensed': 'Barlow+Condensed:wght@700',
        'Unbounded': 'Unbounded:wght@700', 'Bagel Fat One': 'Bagel+Fat+One', 'Archivo Black': 'Archivo+Black', 'Kanit': 'Kanit:ital,wght@1,800'}
LABEL = 'Add to contacts Get offer Order now Add to cart'
pop = Font(ttf('Poppins:wght@600'))
PA, PD, PC = pop.asc / pop.upm, -pop.desc / pop.upm, pop.cap()
# Where a label's letters look centred: halfway between the capitals' middle and the x-height middle for mixed case,
# the capitals' middle for a font whose small letters are capitals too (Luckiest Guy, Bungee).
def mid(f, sa=1):
    cap, xh = f.cap() * sa, f.xh() * sa
    return cap / 2 if xh > .9 * cap else (cap / 2 + xh / 2) / 2
P_OFF = (PA - PD) / 2 - mid(pop)        # Poppins: line-box middle minus the letters' middle (in em)
P_W = pop.width(LABEL)

def split(f, sa):
    """ascent/descent override (percent, before size-adjust) that keeps Poppins' line height and capital centre."""
    a = (PA + PD) / 2 + P_OFF + mid(f, sa); d = (PA + PD) - a
    return {'asc': round(a / sa * 100, 1), 'desc': round(d / sa * 100, 1)}

def main():
    pal = json.load(open(PAL)); changed = []
    for t in pal:
        if not t.get('fontFile'): continue
        spec = GF[t['id']][0] if t['id'] in GF else SPEC[t['font']]
        f = Font(ttf(spec)); sa = t['sizeAdjust']
        m = split(f, sa); notes = []
        shift = abs((m['asc'] - t['metrics']['asc']) * sa / 100)   # in em of the used size
        if shift > 0.015:
            t['metrics'] = m; notes.append('centre %.1f%%' % (shift * 100))
        text = LABEL.upper() if t['touch'].get('caps') else LABEL
        w = sa * f.width(text) / P_W                               # label width against Poppins at the same size
        capr = f.cap() * sa / PC
        for k in ('ui', 'uiPlain'): t.pop(k, None)
        if w > 1.15 or capr < 0.7:
            t['uiPlain'] = 1; notes.append('buttons plain (wide %.2f)' % w)
        elif w < 0.9:
            k = min(0.97 / w, 1.25 / capr, 1.3)
            usa = round(sa * k, 3)
            # same file and line metrics as the heading face, only bigger: no second download (one font per role, Sara Dec 19)
            t['ui'] = {'sizeAdjust': usa, 'metrics': dict(t['metrics']), 'file': t['fontFile']}; notes.append('buttons x%.2f (narrow %.2f)' % (k, w))
        # the quick-action labels sit in a 68 px tile: use the label font there only when DIRECTIONS still fits
        usa = t['ui']['sizeAdjust'] if t.get('ui') else sa
        t['qaFits'] = 0 if t.get('uiPlain') or t['touch'].get('scriptFont') else int(f.width('DIRECTIONS') * usa * 10 <= 64)
        if notes: changed.append(t['id']); print(t['id'].ljust(12), t['font'].ljust(22), ', '.join(notes))
    json.dump(pal, open(PAL, 'w'), indent=1)
    print(len(changed), 'changed:', ' '.join(changed))

if __name__ == '__main__': main()
