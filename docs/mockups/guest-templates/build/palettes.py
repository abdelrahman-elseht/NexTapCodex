import json
def rgb(h): return [int(h[i:i+2],16) for i in (1,3,5)]
def hx(c): return '#'+''.join('%02x'%max(0,min(255,round(v))) for v in c)
def lum(h):
    c=[v/255 for v in rgb(h)]; c=[v/12.92 if v<=.03928 else ((v+.055)/1.055)**2.4 for v in c]
    return .2126*c[0]+.7152*c[1]+.0722*c[2]
def cr(a,b):
    x,y=sorted([lum(a),lum(b)],reverse=True); return (x+.05)/(y+.05)
def scale(h,f): return hx([v*f for v in rgb(h)])
def mix(a,b,t): A,B=rgb(a),rgb(b); return hx([A[i]*(1-t)+B[i]*t for i in range(3)])
T=[
 dict(id='classic',group='calm',name='NexTap classic',ref=0,mood="Today's burgundy and gold page",main='#490f24',onMain='#f8f4ec',page='#e7dac3',accent='#d7ad58',ink='#211b1c',muted='#6b635c',font='Poppins',touch={}),
 dict(id='espresso',group='calm',name='Espresso',ref=1,mood='Dark roast browns with a caramel accent, elegant serif',main='#2e1a10',onMain='#f7f2ea',page='#ead9c4',accent='#c8915a',ink='#2b1a12',muted='#6e5a4c',font='Playfair Display',touch={'radiusButton':999}),
 dict(id='olive',group='calm',name='Olive garden',ref=2,mood='Olive green and terracotta, soft serif, rounder cards',main='#343d1f',onMain='#f4efe4',page='#e6ddca',accent='#e9a27c',ink='#22261a',muted='#5f6253',font='DM Serif Display',touch={'radiusCard':20}),
 dict(id='ember',group='bold',name='Ember green',ref=3,mood='Deep bottle green with butter yellow, chunky rounded type',main='#0b3b32',onMain='#f6e7b8',page='#ecdcaa',accent='#ffd966',ink='#0b2a24',muted='#4f5a45',font='Titan One',touch={'strip':'stripes'}),
 dict(id='bakesale',group='bold',name='Bake sale',ref=4,mood='Cherry red, butter yellow and pink, tall poster type',main='#c62536',onMain='#fff8ec',page='#fbe0dc',accent='#f7c948',ink='#3a0d14',muted='#6b4a45',font='Anton',touch={'strip':'stripes','caps':1}),
 dict(id='records',group='street',name='Record shop',ref=5,mood='Brown, mustard and rust, condensed type, square corners',main='#3f2b26',onMain='#f6efe0',page='#e9dfc6',accent='#f2c230',ink='#2a1f1b',muted='#5e5248',font='Oswald',touch={'radiusCard':2,'radiusButton':2,'radiusTile':2,'strip':'rule','caps':1}),
 dict(id='doughy',group='bold',name='Peach dough',ref=6,mood='Wine, peach and orange, playful heavy type',main='#4a0a14',onMain='#ffe9d6',page='#ffd5b8',accent='#ff7a2f',ink='#4a0a14',muted='#6e3a3a',font='Rammetto One',touch={'radiusCard':20}),
 dict(id='checker',group='bold',name='Checker red',ref=7,mood='Tomato red and mustard with a checker trim',main='#d01e18',onMain='#fff6e6',page='#ffe6c2',accent='#ffc72c',ink='#1b1b1b',muted='#5a4c40',font='Chango',touch={'strip':'checker'}),
 dict(id='riot',group='street',name='Grill night',ref=8,mood='Charcoal, cream and gold, condensed poster type',main='#1e1d1b',onMain='#f3ead8',page='#e8dcc4',accent='#ffcf3a',ink='#1e1d1b',muted='#5b5246',font='Bebas Neue',touch={'strip':'checker','caps':1}),
 dict(id='crumbs',group='calm',name='Amber crumbs',ref=9,mood='Espresso black and amber, soft bold type',main='#1c0d07',onMain='#fff4dc',page='#ffe5b0',accent='#ff9f0a',ink='#1c0d07',muted='#6b5444',font='Lilita One',touch={}),
 dict(id='night',group='street',name='Night shift',ref=10,mood='Black and orange, tall condensed type, warning stripes',main='#0d0d0d',onMain='#f5f5f0',page='#e8e6df',accent='#ff5a1f',ink='#0d0d0d',muted='#55534e',font='Big Shoulders Display',touch={'strip':'stripes','caps':1,'radiusCard':4,'radiusButton':4}),
 dict(id='sky',group='bright',name='Sky checkers',ref=11,mood='Royal blue, sky blue and yellow, condensed type, checker trim',main='#2140c4',onMain='#ffffff',page='#d9e8fb',accent='#ffd400',ink='#0d1f6e',muted='#44507f',font='Barlow Condensed',touch={'strip':'checker','caps':1}),
 dict(id='clay',group='calm',name='Clay studio',ref=12,mood='Ink black, warm clay and orange, wide modern type',main='#1b1918',onMain='#f6f1ee',page='#ebe1da',accent='#e2551d',ink='#1b1918',muted='#5f5753',font='Unbounded',touch={'radiusButton':999,'strip':'rule'}),
 dict(id='neon',group='bold',name='Neon ticket',ref=13,mood='Black and acid lime, fat rounded type, ticket edges',main='#0b0b0b',onMain='#f2f2ee',page='#e4e4dc',accent='#d9ff3a',ink='#0b0b0b',muted='#4d4d48',font='Bagel Fat One',touch={'strip':'ticket','radiusCard':18}),
 dict(id='cobalt',group='bright',name='Cobalt',ref=14,mood='Cobalt blue, white and black, heavy grotesk',main='#2448d8',onMain='#ffffff',page='#e3e9fb',accent='#c6f24a',ink='#0a0a0a',muted='#4a4a4a',font='Archivo Black',touch={'radiusButton':999}),
 dict(id='crimson',group='street',name='Crimson tape',ref=15,mood='Crimson, cream and black, slanted heavy type, sharp corners',main='#c8102e',onMain='#ffffff',page='#fbf0d8',accent='#ffe28a',ink='#141414',muted='#55504a',font='Kanit',touch={'radiusCard':0,'radiusButton':0,'radiusTile':0,'strip':'tape','caps':1}),
 # Dec 19 2026: eight more from Sara's second reference board (refs 16 to 23 in the mockup); fonts come from gf_fonts.py
 dict(id='garden',inspired='Green Garden grocery board, Kernel, the meal-prep site, rioca matcha',group='bold',new=1,name='Garden party',ref=16,mood='Bottle green, bubblegum pink and lime, fat block type, zigzag trim',main='#1d4a2c',onMain='#fff7ee',page='#f8d3e3',accent='#c8f04e',ink='#14301e',muted='#5c4652',font='Bowlby One',touch={'strip':'zigzag','radiusCard':18}),
 dict(id='honey',inspired="Hooshie cookies, Carmi's Bites, Scandibakes, Loafy",group='bold',new=1,name='Honey bear',ref=17,mood='Butter yellow and chocolate, round cartoon type, scalloped trim',main='#3e2412',onMain='#fff6dc',page='#fbe48e',accent='#f5b83d',ink='#2e1a0c',muted='#5f4a2c',font='Cherry Bomb One',touch={'strip':'scallop','radiusCard':22,'radiusButton':999}),
 dict(id='candy',inspired='What the Food, Loco Loli',group='bright',new=1,name='Candy pop',ref=18,mood='Black, hot pink and mint, groovy retro type, wavy trim',main='#121212',onMain='#fff4fb',page='#ffbde9',accent='#62f0c4',ink='#121212',muted='#5e2b4e',font='Shrikhand',touch={'strip':'wave','radiusCard':16}),
 dict(id='grape',inspired='Morao ice cream, the lavender cake shop site',group='bright',new=1,name='Grape drip',ref=19,mood='Violet, lavender and cream, soft melty type, drip trim',main='#3f25ad',onMain='#fff8ee',page='#e7ddff',accent='#ffc9ea',ink='#1d1240',muted='#544a77',font='Gluten',touch={'strip':'drip','radiusCard':24,'radiusButton':999}),
 dict(id='softserve',inspired='Cunea ice cream, the blue Our Menu card, Meltie cookies',group='bright',new=1,name='Soft serve',ref=20,mood='Cornflower blue, vanilla and orange, bouncy type, sprinkle trim',main='#2453b8',onMain='#fffaf0',page='#fdf0dc',accent='#ffad5c',ink='#132650',muted='#59576a',font='Grandstander',touch={'strip':'dots','radiusCard':22,'radiusButton':999}),
 dict(id='velvet',inspired='the hibiscus latte posts, the red and white cake posts, the pink gluten-free bakery, the pink cake shop site',group='calm',new=1,name='Rose velvet',ref=21,mood='Cocoa brown, rose pink and cream, high contrast serif, double line trim',main='#3b1a17',onMain='#fff3f3',page='#f8d2da',accent='#ff9bb3',ink='#2c1210',muted='#6a4448',font='Abril Fatface',touch={'strip':'rule','radiusCard':14}),
 dict(id='sweetshop',inspired='Crumbz, taste, Nectar candy cart, the cooling rack bakery',group='bright',new=1,name='Sweet shop',ref=22,mood='Hot pink, cream and sunshine, chunky round type, candy stripe trim',main='#d1006b',onMain='#ffffff',page='#ffeef4',accent='#ffd84a',ink='#2b0a1b',muted='#6e4a5c',font='Sniglet',touch={'strip':'stripes','radiusCard':20,'radiusButton':999}),
 dict(id='bunday',inspired='Bunboy buns, Odd Shift pizza, Doughwey, MAEM burger',group='street',new=1,name='Bun day',ref=23,mood='Burnt orange, cream and yellow, comic poster type, checker trim',main='#c2410c',onMain='#fff7e8',page='#ffe9c8',accent='#ffd23f',ink='#2b1406',muted='#6b4a33',font='Luckiest Guy',touch={'strip':'checker','caps':1}),
 dict(id='loco',inspired='Loco Loli',group='bright',new=1,name='Loco',ref=0,mood='Kelly green, magenta and black, stacked display type, candy stripe trim',main='#121212',onMain='#ffffff',page='#4fd66a',accent='#ff4fc8',ink='#121212',muted='#173a20',font='Bungee',touch={'strip': 'stripes', 'caps': 1, 'radiusCard': 14}),
 dict(id='chefgreen',inspired="Rana's restaurant",group='calm',new=1,name="Chef's green",ref=0,mood='Forest green, carrot orange and cream, friendly swash serif, ticket edge',main='#0f5132',onMain='#fff8ee',page='#f9e7d6',accent='#f47a2e',ink='#1d2a21',muted='#5e5547',font='Cherry Swash',touch={'strip': 'ticket', 'radiusCard': 18}),
 dict(id='taste',inspired='taste',group='bold',new=1,name='Taste red',ref=0,mood='Bright red and warm cream, soft fat rounded type, dotted trim',main='#d7261e',onMain='#fff6ea',page='#fff1e2',accent='#ffd9c4',ink='#1a1a1a',muted='#5e4a42',font='Fredoka',touch={'strip': 'dots', 'radiusCard': 24, 'radiusButton': 999}),
 dict(id='chocorange',inspired="Carmi's Bites",group='bold',new=1,name='Choco orange',ref=0,mood='Milk chocolate and bright orange on peach, cartoon type, wavy trim',main='#4a2418',onMain='#fff3e6',page='#fde9d6',accent='#ff6a2c',ink='#2d150c',muted='#6a4c3f',font='Chewy',touch={'strip': 'wave', 'radiusCard': 20}),
 dict(id='satori',inspired='the red and white cake posts',group='calm',new=1,name='Cake red',ref=0,mood='Cake red and white with blush pink, elegant display serif, double line',main='#8e0f1c',onMain='#ffffff',page='#fbf3ee',accent='#f5c2c7',ink='#2a0d10',muted='#6a4a4c',font='Yeseva One',touch={'strip': 'rule', 'radiusCard': 16}),
 dict(id='cookieblue',inspired='Meltie cookies',group='bright',new=1,name='Cookie blue',ref=0,mood='Royal blue on butter yellow, round bold type, scalloped trim',main='#2639a8',onMain='#ffffff',page='#fbefc4',accent='#ffd447',ink='#121c55',muted='#5a5640',font='Baloo 2',touch={'strip': 'scallop', 'radiusCard': 20, 'radiusButton': 999}),
 dict(id='menublue',inspired='the blue Our Menu card',group='calm',new=1,name='Menu blue',ref=0,mood='Dusty blue, cream and pale gold, flowing script headings',main='#2f4d8c',onMain='#fffaf0',page='#f6ead0',accent='#f4d29c',ink='#1c2a4a',muted='#5c5644',font='Lobster',touch={'scriptFont':1,'radiusCard': 18, 'radiusButton': 999}),
 dict(id='cherrypink',inspired='the pink cake shop site',group='bright',new=1,name='Cherry pink',ref=0,mood='Cherry red on soft pink, rounded retro type, drip trim',main='#b3122e',onMain='#ffffff',page='#ffe3ea',accent='#ffc2d1',ink='#2b0a12',muted='#6c4651',font='Righteous',touch={'strip': 'drip', 'radiusCard': 22, 'radiusButton': 999}),
 dict(id='candycart',inspired='Nectar candy cart',group='calm',new=1,name='Candy cart',ref=0,mood='Raspberry, blush and lilac, soft old style serif, scalloped trim',main='#7c1030',onMain='#fff7f8',page='#fde6ee',accent='#cbb8ff',ink='#2b0a14',muted='#6a4652',font='Young Serif',touch={'strip': 'scallop', 'radiusCard': 16}),
 dict(id='kernel',inspired='Kernel',group='bold',new=1,name='Kernel green',ref=0,mood='Kelly green, off white and black with a lime accent, heavy grotesk',main='#0d7a3b',onMain='#ffffff',page='#f4f4ef',accent='#d4f24a',ink='#0f0f0f',muted='#555550',font='Bricolage Grotesque',touch={'radiusButton': 999, 'radiusCard': 12}),
 dict(id='freshprep',inspired='the meal-prep site',group='bold',new=1,name='Fresh prep',ref=0,mood='Leaf green, lime page and orange, condensed type, zigzag trim',main='#1f5a32',onMain='#fffdf5',page='#e4f3c4',accent='#ff7a2f',ink='#16301d',muted='#4c5a3c',font='Antonio',touch={'strip': 'zigzag', 'caps': 1, 'radiusCard': 16}),
 dict(id='streetyellow',inspired='Gros Bec',group='street',new=1,name='Street yellow',ref=0,mood='Black on bright yellow with a red accent, tall condensed type, checker trim',main='#111111',onMain='#ffffff',page='#ffd84a',accent='#ff4a3d',ink='#111111',muted='#4a3d10',font='League Gothic',touch={'strip': 'checker', 'caps': 1, 'radiusCard': 6, 'radiusButton': 6}),
 dict(id='tangerine',inspired='Formora',group='street',new=1,name='Tangerine',ref=0,mood='Black on tangerine with cream, wide modern type, sharp corners',main='#1a1a1a',onMain='#fff4ea',page='#ff9a52',accent='#ffd2b0',ink='#1a1a1a',muted='#3d2414',font='Syne',touch={'strip': 'rule', 'radiusCard': 0, 'radiusButton': 0, 'radiusTile': 0}),
]
PAIRS=[('onMain','main','Cream text on bars, hero and buttons'),('main','page','Main colour text on the page'),('accent','main','Accent text and lines on bars'),('ink','page','Body text on the page'),('ink','onMain','Body text on cards and windows'),('muted','onMain','Small grey text on cards'),('muted','page','Small grey text on the page'),('onMain','announcement','Cream text on the announcement bar')]
out=[]
for t in T:
    t['announcement']=scale(t['main'],1.42) if lum(t['main'])<.05 else scale(t['main'],.8)
    for k in ('main',):
        n=0
        while (cr(t['onMain'],t['main'])<4.5 or cr(t['main'],t['page'])<4.5 or cr(t['accent'],t['main'])<4.5) and n<30: t['main']=scale(t['main'],.95); n+=1
    n=0
    while cr(t['onMain'],t['announcement'])<4.5 and n<30: t['announcement']=scale(t['announcement'],.95); n+=1
    if t.get('new'):
        # Dec 19 tuning after Sara's look: the references keep a clear gap between tones (near-black ink on pale
        # pages, cream on deep mains, bright accents used as fills), so the new templates aim above the 4.5 floor:
        # main against its text and the page 6.4:1, accent with main 5.2:1, ink 13:1 and grey 6.4:1, in 2% steps.
        n=0
        while (cr(t['onMain'],t['main'])<6.4 or cr(t['main'],t['page'])<6.4 or cr(t['accent'],t['main'])<5.2) and n<20: t['main']=scale(t['main'],.98); n+=1
        n=0
        while cr(t['ink'],t['page'])<13 and n<20: t['ink']=scale(t['ink'],.95); n+=1
        n=0
        while (cr(t['muted'],t['page'])<6.4 or cr(t['muted'],t['onMain'])<6.8) and n<20: t['muted']=scale(t['muted'],.95); n+=1
        t['announcement']=scale(t['main'],1.42) if lum(t['main'])<.05 else scale(t['main'],.85)
        n=0
        while cr(t['onMain'],t['announcement'])<6 and n<30: t['announcement']=scale(t['announcement'],.95); n+=1
    res=[(a,b,l,round(cr(t[a],t[b]),2)) for a,b,l in PAIRS]
    bad=[r for r in res if r[3]<4.5]
    print(t['id'].ljust(9),t['main'],t['announcement'],' '.join(f"{r[3]}" for r in res),'FAIL' if bad else 'ok')
    out.append(t)
    # contrast table shown in the mockup (classic in the committed JSON was measured on site.css's own band and panel colours)
    soft=mix(t['onMain'],t['page'],.5)
    t['contrast']={k:round(v,2) for k,v in {'Text on main colour':cr(t['onMain'],t['main']),'Icons/labels on tiles':cr(t['onMain'],t['main']),'Headings on page':cr(t['main'],t['page']),'Accent with main':cr(t['accent'],t['main']),'Body text on page':cr(t['ink'],t['page']),'Small grey text on page':cr(t['muted'],t['page']),'Small grey on tiles':cr(t['muted'],t['onMain']),'Text on announcement band':cr(t['onMain'],t['announcement']),'Main on soft panels':cr(t['main'],soft)}.items()}
from paths import PAL
import os
KEEP=('tokensJson','ui','uiPlain','kb','fontFile','sizeAdjust','metrics','arKb','arFile','arFont','arSizeAdjust','capRatio')
old={x['id']:x for x in json.load(open(PAL))} if os.path.exists(PAL) else {}
for t in out:
    for k in KEEP:
        if k in old.get(t['id'],{}): t[k]=old[t['id']][k]
    if t['id']=='classic' and 'classic' in old: t['contrast']=old['classic']['contrast']  # measured on site.css's own colours
json.dump(out,open(PAL,'w'),indent=1)
