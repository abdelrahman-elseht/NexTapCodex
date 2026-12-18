# Makes the heading font subsets in ../fonts from full Google Fonts files (all SIL Open Font License).
# Needs: pip install fonttools brotli; full font files in GT_SRC_FONTS (latin) and GT_SRC_FONTS/ar (arabic).
import json, subprocess, os
from fontTools.ttLib import TTFont
from paths import ASSETS as P, PAL, FONTS, SRC_FONTS
BASIC='U+0000-007E,U+00A0,U+00A9,U+00AE,U+00B7,U+00D7,U+2009-200A,U+2011,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+20AC,U+2122,U+2212'
AR='U+0020,U+00A0,U+060C,U+061B,U+061F,U+0621-0652,U+0660-066C,U+0640,U+200C-200F,U+2013-2014,U+0021,U+0025-002F,U+0030-0039,U+003A,U+00D7'
LAT={'Playfair Display':'Playfair_Display','DM Serif Display':'DM_Serif_Display','Titan One':'Titan_One','Anton':'Anton','Oswald':'Oswald','Rammetto One':'Rammetto_One','Chango':'Chango','Bebas Neue':'Bebas_Neue','Lilita One':'Lilita_One','Big Shoulders Display':'Big_Shoulders_Display','Barlow Condensed':'Barlow_Condensed','Unbounded':'Unbounded','Bagel Fat One':'Bagel_Fat_One','Archivo Black':'Archivo_Black','Kanit':'Kanit'}
ARF={'espresso':'El_Messiri_wght_700','olive':'El_Messiri_wght_700','ember':'Lemonada_wght_700','bakesale':'Baloo_Bhaijaan_2_wght_800','records':'Changa_wght_800','doughy':'Lemonada_wght_700','checker':'Baloo_Bhaijaan_2_wght_800','riot':'Changa_wght_800','crumbs':'Baloo_Bhaijaan_2_wght_800','night':'Changa_wght_800','sky':'Cairo_wght_800','clay':'Changa_wght_800','neon':'Marhey_wght_700','cobalt':'Cairo_wght_900','crimson':'Cairo_wght_900'}
ARN={'El_Messiri_wght_700':'El Messiri','Lemonada_wght_700':'Lemonada','Rakkas':'Rakkas','Changa_wght_800':'Changa','Baloo_Bhaijaan_2_wght_800':'Baloo Bhaijaan 2','Cairo_wght_800':'Cairo','Reem_Kufi_wght_700':'Reem Kufi','Marhey_wght_700':'Marhey','Cairo_wght_900':'Cairo Black'}
def sub(src,dst,rng):
    subprocess.run(['pyftsubset',src,f'--unicodes={rng}','--flavor=woff2',f'--output-file={dst}','--layout-features=kern,liga,calt,init,medi,fina,isol,rlig,mark,mkmk,ccmp,locl','--no-hinting','--desubroutinize'],check=True)
    return os.path.getsize(dst)
def width(path,text):
    f=TTFont(path); cmap=f.getBestCmap(); hm=f['hmtx']; upm=f['head'].unitsPerEm
    w=sum(hm[cmap[ord(c)]][0] for c in text if ord(c) in cmap); return w/upm
def cap(path):
    f=TTFont(path); o=f['OS/2']; upm=f['head'].unitsPerEm
    c=getattr(o,'sCapHeight',0) or 0
    if not c:
        g=f.getGlyphSet(); from fontTools.pens.boundsPen import BoundsPen; b=BoundsPen(g); g[f.getBestCmap()[ord('H')]].draw(b); c=b.bounds[3]
    return c/upm
def vm(path):
    f=TTFont(path); h=f['hhea']; upm=f['head'].unitsPerEm; return h.ascent/upm, -h.descent/upm
SAMPLE='Northside Coffee Top picks Our services Opening hours Flat white 85 EGP Add to cart'
ARS='نورث سايد كوفي الأكثر طلبا خدماتنا مواعيد العمل أضف إلى السلة'
pop=P+'/site/fonts/poppins-basic-600.woff2'; pw=width(pop,SAMPLE); pasc,pdesc=vm(pop)
taj=P+'/fonts/tajawal-600-700.af75b068ceb5b62b.woff2'; tw=width(taj,ARS); tasc,tdesc=vm(taj)
pal=json.load(open(PAL))
for t in pal:
    if t['font']=='Poppins': t['fontFile']=None; t['kb']=0; t['arFile']=None; t['arKb']=0; t['arFont']='Tajawal'; continue
    key=LAT[t['font']]; out=f"{FONTS}/{t['id']}-latin.woff2"
    t['kb']=round(sub(f'{SRC_FONTS}/{key}.woff2',out,BASIC)/1024,1); t['fontFile']=f"fonts/{t['id']}-latin.woff2"
    text=SAMPLE.upper() if t['touch'].get('caps') else SAMPLE
    sa=pw/width(out,text); pc=cap(pop); fc=cap(out); lim=(0.94 if t['touch'].get('caps') else 1.04)*pc/fc; sa=min(sa,lim); sa=max(.62,min(1.12,sa)); t['capRatio']=round(fc*sa/pc,2); t['sizeAdjust']=round(sa,3)
    a,d=vm(out); t['metrics']={'asc':round(pasc/sa*100,1),'desc':round(pdesc/sa*100,1)}
    ak=ARF[t['id']]; aout=f"{FONTS}/{t['id']}-arabic.woff2"
    t['arKb']=round(sub(f'{SRC_FONTS}/ar/{ak}.woff2',aout,AR)/1024,1); t['arFile']=f"fonts/{t['id']}-arabic.woff2"; t['arFont']=ARN[ak]
    asa=tw/max(.01,width(aout,ARS)); t['arSizeAdjust']=round(max(.75,min(1.15,asa)),3)
    print(t['id'].ljust(9),t['font'].ljust(22),t['kb'],'KB sa',t['sizeAdjust'],'| AR',t['arFont'],t['arKb'],'KB sa',t['arSizeAdjust'])
json.dump(pal,open(PAL,'w'),indent=1)
