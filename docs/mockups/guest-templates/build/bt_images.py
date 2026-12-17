"""Flat placeholder photos for the business-type samples (business-types.ts): a soft two-colour background with one large
emoji. Reads GT_WORK/bt.json (written by render.ts), writes GT_OUT/profile-assets/bt/<name>.avif. Mockup only."""
import json, os
from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageFilter
from paths import OUT, WORK
EMOJI = '/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf'
font = ImageFont.truetype(EMOJI, 109)
out = f'{OUT}/profile-assets/bt'
os.makedirs(out, exist_ok=True)
def rgb(h): return tuple(int(h[i:i+2], 16) for i in (1, 3, 5))
for spec in json.load(open(f'{WORK}/bt.json'))['images']:
    w, h = spec['w'], spec['h']; a, b = rgb(spec['bg'][0]), rgb(spec['bg'][1])
    v = Image.linear_gradient('L').resize((w, h)); grad = ImageChops.add(v.point(lambda p: p*.5), Image.linear_gradient('L').rotate(90).resize((w, h)).point(lambda p: p*.5))
    im = Image.composite(Image.new('RGB', (w, h), b), Image.new('RGB', (w, h), a), grad)
    glow = Image.new('L', (w, h), 0); r = min(w, h) * .36
    ImageDraw.Draw(glow).ellipse((w/2-r, h/2-r, w/2+r, h/2+r), fill=120)
    im = Image.composite(Image.new('RGB', (w, h), (255, 255, 255)), im, glow.filter(ImageFilter.GaussianBlur(r/3)))
    tile = Image.new('RGBA', (160, 160), (0, 0, 0, 0))
    ImageDraw.Draw(tile).text((80, 80), spec['emoji'], font=font, embedded_color=True, anchor='mm')
    tile = tile.crop(tile.getbbox() or (0, 0, 160, 160))
    s = min(w, h) * .46 / max(tile.size); tile = tile.resize((max(1, int(tile.width*s)), max(1, int(tile.height*s))), Image.LANCZOS)
    x, y = (w-tile.width)//2, (h-tile.height)//2
    layer = Image.new('RGBA', (w, h), (0, 0, 0, 0)); sh = Image.new('RGBA', tile.size, (40, 30, 30, 0)); sh.putalpha(tile.getchannel('A').point(lambda v: int(v*.22)))
    layer.paste(sh, (x+3, y+9)); layer = layer.filter(ImageFilter.GaussianBlur(9)); layer.alpha_composite(tile, (x, y))
    im = Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB')
    im.save(f'{out}/{spec["name"]}.avif', quality=55)
print(len(os.listdir(out)), 'placeholder photos')
