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
 dict(id='classic',name='NexTap classic',ref=0,mood="Today's burgundy and gold page",main='#490f24',onMain='#f8f4ec',page='#e7dac3',accent='#d7ad58',ink='#211b1c',muted='#6b635c',font='Poppins',touch={}),
 dict(id='espresso',name='Espresso',ref=1,mood='Dark roast browns with a caramel accent, elegant serif',main='#2e1a10',onMain='#f7f2ea',page='#ead9c4',accent='#c8915a',ink='#2b1a12',muted='#6e5a4c',font='Playfair Display',touch={'radiusButton':999}),
 dict(id='olive',name='Olive garden',ref=2,mood='Olive green and terracotta, soft serif, rounder cards',main='#343d1f',onMain='#f4efe4',page='#e6ddca',accent='#e9a27c',ink='#22261a',muted='#5f6253',font='DM Serif Display',touch={'radiusCard':20}),
 dict(id='ember',name='Ember green',ref=3,mood='Deep bottle green with butter yellow, chunky rounded type',main='#0b3b32',onMain='#f6e7b8',page='#ecdcaa',accent='#ffd966',ink='#0b2a24',muted='#4f5a45',font='Titan One',touch={'strip':'stripes'}),
 dict(id='bakesale',name='Bake sale',ref=4,mood='Cherry red, butter yellow and pink, tall poster type',main='#c62536',onMain='#fff8ec',page='#fbe0dc',accent='#f7c948',ink='#3a0d14',muted='#6b4a45',font='Anton',touch={'strip':'stripes','caps':1}),
 dict(id='records',name='Record shop',ref=5,mood='Brown, mustard and rust, condensed type, square corners',main='#3f2b26',onMain='#f6efe0',page='#e9dfc6',accent='#f2c230',ink='#2a1f1b',muted='#5e5248',font='Oswald',touch={'radiusCard':2,'radiusButton':2,'radiusTile':2,'strip':'rule','caps':1}),
 dict(id='doughy',name='Peach dough',ref=6,mood='Wine, peach and orange, playful heavy type',main='#4a0a14',onMain='#ffe9d6',page='#ffd5b8',accent='#ff7a2f',ink='#4a0a14',muted='#6e3a3a',font='Rammetto One',touch={'radiusCard':20}),
 dict(id='checker',name='Checker red',ref=7,mood='Tomato red and mustard with a checker trim',main='#d01e18',onMain='#fff6e6',page='#ffe6c2',accent='#ffc72c',ink='#1b1b1b',muted='#5a4c40',font='Chango',touch={'strip':'checker'}),
 dict(id='riot',name='Grill night',ref=8,mood='Charcoal, cream and gold, condensed poster type',main='#1e1d1b',onMain='#f3ead8',page='#e8dcc4',accent='#ffcf3a',ink='#1e1d1b',muted='#5b5246',font='Bebas Neue',touch={'strip':'checker','caps':1}),
 dict(id='crumbs',name='Amber crumbs',ref=9,mood='Espresso black and amber, soft bold type',main='#1c0d07',onMain='#fff4dc',page='#ffe5b0',accent='#ff9f0a',ink='#1c0d07',muted='#6b5444',font='Lilita One',touch={}),
 dict(id='night',name='Night shift',ref=10,mood='Black and orange, tall condensed type, warning stripes',main='#0d0d0d',onMain='#f5f5f0',page='#e8e6df',accent='#ff5a1f',ink='#0d0d0d',muted='#55534e',font='Big Shoulders Display',touch={'strip':'stripes','caps':1,'radiusCard':4,'radiusButton':4}),
 dict(id='sky',name='Sky checkers',ref=11,mood='Royal blue, sky blue and yellow, condensed type, checker trim',main='#2140c4',onMain='#ffffff',page='#d9e8fb',accent='#ffd400',ink='#0d1f6e',muted='#44507f',font='Barlow Condensed',touch={'strip':'checker','caps':1}),
 dict(id='clay',name='Clay studio',ref=12,mood='Ink black, warm clay and orange, wide modern type',main='#1b1918',onMain='#f6f1ee',page='#ebe1da',accent='#e2551d',ink='#1b1918',muted='#5f5753',font='Unbounded',touch={'radiusButton':999,'strip':'rule'}),
 dict(id='neon',name='Neon ticket',ref=13,mood='Black and acid lime, fat rounded type, ticket edges',main='#0b0b0b',onMain='#f2f2ee',page='#e4e4dc',accent='#d9ff3a',ink='#0b0b0b',muted='#4d4d48',font='Bagel Fat One',touch={'strip':'ticket','radiusCard':18}),
 dict(id='cobalt',name='Cobalt',ref=14,mood='Cobalt blue, white and black, heavy grotesk',main='#2448d8',onMain='#ffffff',page='#e3e9fb',accent='#c6f24a',ink='#0a0a0a',muted='#4a4a4a',font='Archivo Black',touch={'radiusButton':999}),
 dict(id='crimson',name='Crimson tape',ref=15,mood='Crimson, cream and black, slanted heavy type, sharp corners',main='#c8102e',onMain='#ffffff',page='#fbf0d8',accent='#ffe28a',ink='#141414',muted='#55504a',font='Kanit',touch={'radiusCard':0,'radiusButton':0,'radiusTile':0,'strip':'tape','caps':1}),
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
    res=[(a,b,l,round(cr(t[a],t[b]),2)) for a,b,l in PAIRS]
    bad=[r for r in res if r[3]<4.5]
    print(t['id'].ljust(9),t['main'],t['announcement'],' '.join(f"{r[3]}" for r in res),'FAIL' if bad else 'ok')
    out.append(t)
    # contrast table shown in the mockup (classic in the committed JSON was measured on site.css's own band and panel colours)
    soft=mix(t['onMain'],t['page'],.5)
    t['contrast']={k:round(v,2) for k,v in {'Text on main colour':cr(t['onMain'],t['main']),'Icons/labels on tiles':cr(t['onMain'],t['main']),'Headings on page':cr(t['main'],t['page']),'Accent with main':cr(t['accent'],t['main']),'Body text on page':cr(t['ink'],t['page']),'Small grey text on page':cr(t['muted'],t['page']),'Small grey on tiles':cr(t['muted'],t['onMain']),'Text on announcement band':cr(t['onMain'],t['announcement']),'Main on soft panels':cr(t['main'],soft)}.items()}
from paths import PAL
json.dump(out,open(PAL,'w'),indent=1)
