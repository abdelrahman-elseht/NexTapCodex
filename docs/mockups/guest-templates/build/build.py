import json, re, shutil, os
from paths import ASSETS as R, OUT as O, PAL, FONTS, WORK
os.makedirs(O,exist_ok=True)
# template heading fonts (committed subsets)
if os.path.exists(f'{O}/fonts'): shutil.rmtree(f'{O}/fonts')
shutil.copytree(FONTS,f'{O}/fonts')
# static copy of our own page files
for sub in ('site','fonts'):
    d=f'{O}/profile-assets/{sub}'
    if os.path.exists(d): shutil.rmtree(d)
    shutil.copytree(f'{R}/{sub}',d,ignore=shutil.ignore_patterns('*.md','*.txt'))
for f in os.listdir(R):
    if f.endswith('.js'): shutil.copy(f'{R}/{f}',f'{O}/profile-assets/{f}')
# paths: the artifact serves files under its own folder, so absolute /profile-assets/ becomes relative
for root,_,files in os.walk(f'{O}/profile-assets'):
    for f in files:
        p=os.path.join(root,f)
        if f.endswith('.css'):
            depth=os.path.relpath(p,f'{O}/profile-assets').count('/')
            s=open(p).read().replace('/profile-assets/','../'*depth); open(p,'w').write(s)
        elif f.endswith('.js'):
            s=open(p).read(); s2=s.replace('"/profile-assets/','"profile-assets/').replace("'/profile-assets/","'profile-assets/").replace('`/profile-assets/','`profile-assets/')
            if s2!=s: open(p,'w').write(s2)
pal=json.load(open(PAL))
def rgb(h): return [int(h[i:i+2],16) for i in (1,3,5)]
def hx(c): return '#'+''.join('%02x'%max(0,min(255,round(v))) for v in c)
def mix(a,b,t): A,B=rgb(a),rgb(b); return hx([A[i]*(1-t)+B[i]*t for i in range(3)])
def trip(c): return ' '.join(str(max(0,min(255,round(v)))) for v in c)
def tokens(t):
    m=rgb(t['main'])
    v={'--primary':t['main'],'--secondary':t['page'],'--white':t['onMain'],'--accent':t['accent'],'--announcement':t['announcement'],
       '--black':t['ink'],'--ink-dark':t['ink'],'--small-txt':t['muted'],'--surface-soft':mix(t['onMain'],t['page'],.5),
       '--line':mix(t['ink'],t['page'],.3),'--badge-ink':t['onMain'],'--badge-ring':t['onMain'],
       '--on-dark-muted':'rgb(%s / 0.7)'%trip(rgb(t['onMain'])),'--shadow-card':'0 2px 2.5px '+mix(t['page'],t['ink'],.15),
       '--g-deep':trip([c*.8 for c in m]),'--g-lift':trip([c+(255-c)*.03 for c in m]),'--g-shade':trip([c*.73 for c in m]),
       '--g-base':trip([c*.47 for c in m]),'--g-sheen':trip([c+(255-c)*.33 for c in m])}
    tc=t['touch']
    if 'radiusCard' in tc: v['--radius-card']=f"{tc['radiusCard']}px"; v['--radius-inner']=f"{max(0,tc['radiusCard']-4)}px"
    if 'radiusButton' in tc: v['--radius-button']=f"{tc['radiusButton']}px"
    if 'radiusTile' in tc: v['--radius-tile']=f"{tc['radiusTile']}px"; v['--radius-sheet']=f"{max(tc['radiusTile'],8)}px"
    return v
DER=json.load(open(f'{WORK}/derived.json')) if os.path.exists(f'{WORK}/derived.json') else {}
for t in pal:
    t['tokens']=tokens(t)
    # derived tones the page itself computes from main and accent (render.ts, site-palette.ts): tints, glass, inks
    if t['id']!='classic': t['tokens'].update(DER.get(t['id'],{}))
json.dump(pal,open(PAL,'w'),indent=1)
POP=".site-hero-name,.site-hero-line,.pop-sb,.pop-md,.flip-price,.hero-title,.offers-head h2,.section-title,span.chip-photo,.section-head h2,.deal-badge,.b-family,.b-limited,.product-price.deal-now,.deal-price b,.sheet-name,.pay-title,.sheet-price,.sheet-total-value,.cart-heading,.cf-merchant,.cf-total strong,.cf-steps-title"
HEADS="h2.pop-sb,.site-hero-name,.section-title,.offers-head h2,.sheet-name,.cart-heading,.pay-title"
data=[{k:t.get(k) for k in ('id','tokens','touch','fontFile','sizeAdjust','metrics','arFile','arSizeAdjust','font','italic','ui','uiPlain','qaFits')} for t in pal]
# the font files keep their names when their metrics change, so a short content hash stops a stale cached copy
import hashlib
def ver(f): return f+'?v='+hashlib.sha1(open(os.path.join(os.path.dirname(FONTS),f),'rb').read()).hexdigest()[:8] if f else f
for d in data:
    d['fontFile']=ver(d['fontFile']); d['arFile']=ver(d['arFile'])
    if d.get('ui'): d['ui']=dict(d['ui'],file=ver(d['ui']['file']))
# body font per template (Sara, Dec 19: the shared Open Sans looked too plain): body_fonts.py picks one of four readable
# families per template. Its files take the place of the page's Open Sans "basic" faces (English) and Tajawal (Arabic)
# with the same characters, so every role, the label role included, uses it and the page still loads one body font.
BF=json.load(open(os.path.join(os.path.dirname(PAL),'body-fonts.json')))
BASIC_RANGE='U+0000-007E,U+00A0,U+00A9,U+00AE,U+00B7,U+00D7,U+2009-200A,U+2011,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+20AC,U+2122,U+2212'
AR_RANGE='U+0600-06FF,U+FD3E-FD3F,U+200C-200F,U+0020-007E'
def body_css(fam):
    b=BF[fam]; m,am=b['metrics'],b['arMetrics']; c=''
    for w in (400,600):
        c+=("@font-face{font-family:'Open Sans';font-style:normal;font-weight:%d;font-display:block;src:url(%s) format('woff2');"
            "size-adjust:%.1f%%;ascent-override:%s%%;descent-override:%s%%;line-gap-override:0%%;unicode-range:%s}")%(w,ver('fonts/'+b['file%d'%w]),b['sizeAdjust']*100,m['asc'],m['desc'],BASIC_RANGE)
    for w,rng in ((400,'400 500'),(600,'600 700')):
        c+=("@font-face{font-family:'Tajawal';font-style:normal;font-weight:%s;font-display:swap;src:url(%s) format('woff2');"
            "size-adjust:%.1f%%;ascent-override:%s%%;descent-override:%s%%;line-gap-override:0%%;unicode-range:%s}")%(rng,ver('fonts/'+b['ar%d'%w]),b['arSizeAdjust']*100,am['asc'],am['desc'],AR_RANGE)
    return c
FIT=json.load(open(os.path.join(os.path.dirname(PAL),'intro-fit.json')))['scale']
for d,t in zip(data,pal):
    d['introScale']=FIT.get(t['id'],1)
    hx=t['tokens']['--primary'].lstrip('#'); lum=[ (int(hx[i:i+2],16)/255) for i in (0,2,4)]; lum=[c/12.92 if c<=0.04045 else ((c+0.055)/1.055)**2.4 for c in lum]
    d['darkMain']=int(0.2126*lum[0]+0.7152*lum[1]+0.0722*lum[2]<0.03)
    d['introDigits']=json.load(open(os.path.join(os.path.dirname(PAL),'intro-fit.json'))).get('digits',{}).get(t['id'])
    d['bodyCss']=body_css(t['body']) if t.get('body') else ''
TYPE_CSS='html{--t-section:22px;--t-title:20px;--t-name:16px;--t-price:16px;--t-button-lg:18px;--t-button:14px;--t-label-sm:12px;--t-body:14px;--t-meta:12px}:root body :is(h2.pop-sb,h2.pop-md,h2.h2,.section-title,.section-head h2,.offers-head h2,.hero-title){font-size:var(--t-section);font-weight:600;line-height:1.15;letter-spacing:0}:root body :is(.sheet-name,.cart-heading,.pay-title,.sheet-price,.sheet-total-value){font-size:var(--t-title);font-weight:600;line-height:1.2;letter-spacing:0}:root body :is(.product-name,.offer-title,.cart-name,.cf-name,.ptxt .text-1,.flip-ptxt .text-1,.flip-head .flip-item){font-size:var(--t-name);font-weight:600;line-height:1.25;letter-spacing:0}:root body :is(.product-price,.offer-price,.deal-price b,.cart-price,.cart-sum-price,.flip-price,.product-price.deal-now){font-size:var(--t-price);font-weight:600;line-height:1.2;letter-spacing:0}:root body :is(.deal-was,.deal-price s,.sheet-was,.sheet-total-was){font-size:var(--t-meta);font-weight:400;letter-spacing:0}:root body :is(.contacts-btn span,.add-cart,.cart-confirm,.pay-btn){font-size:var(--t-button-lg);font-weight:600;letter-spacing:0}:root body :is(.offer-cta,.flip-cta,.footer-action,.cart-group,.cf-done,.sheet-more,.see-more,.ftag){font-size:var(--t-button);font-weight:600;letter-spacing:0}:root body :is(.hours-row){font-size:var(--t-label-sm);font-weight:600;letter-spacing:0}:root body :is(.faq-a,.sheet-desc,.review p.body,.sel-row,.option-group .og-help){font-size:var(--t-body);font-weight:400;line-height:1.45;letter-spacing:0}:root body :is(.option-group .group-label,.faq-q,.cart-card-title){font-size:var(--t-body);font-weight:600;line-height:1.3;letter-spacing:0}:root body :is(.product-desc,.offer-detail,.cart-desc,.cart-label,.review .smalltxt,.review .caption,.sheet-tags,.sheet-includes,.cart-from,.cf-opt){font-size:var(--t-meta);font-weight:400;line-height:1.35;letter-spacing:0}:root body .social{height:68px}:root body .social .s-icon{top:7px}:root body .social .s-label{top:27px;font-size:12px;font-weight:600;letter-spacing:0.02em}:root body .social .s-handle{top:45px;font-size:12px;font-weight:600;width:calc(100% - 8px);overflow:hidden;text-overflow:ellipsis}:root body .pay span{font-size:13px;font-weight:600}:root body .footer-action{font-size:12px}:root body .chip-text{font-size:12px}:root body .qa .qa-label{font-size:12px;font-weight:600}:root body .see-more{font-size:12px;font-weight:600}:root body :is(.cart-seg,.cart-seg-ink){font-size:12px}'
injector="""<script>
{const T=%s,q=new URLSearchParams(location.search),t=T.find(x=>x.id===q.get('t'));
if(t&&t.id!=='classic'){const h=document.documentElement,v=t.tokens;h.style.backgroundColor=v['--primary'];for(const k in v)h.style.setProperty(k,v[k]);
const m=document.querySelector('meta[name=theme-color]');if(m)m.content=v['--primary'];
let c='';
if(t.fontFile){const d='font-display:swap;size-adjust:'+(t.sizeAdjust*100).toFixed(1)+'%%;ascent-override:'+t.metrics.asc+'%%;descent-override:'+t.metrics.desc+'%%;line-gap-override:0%%;unicode-range:U+0000-007E,U+00A0,U+00A9,U+00AE,U+00B7,U+00D7,U+2009-200A,U+2011,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+20AC,U+2122,U+2212';
 for(const w of [500,600])c+="@font-face{font-family:'Poppins';font-weight:"+w+";src:url("+t.fontFile+") format('woff2');"+d+"}";}
if(t.arFile){c+="@font-face{font-family:'TplAr';src:url("+t.arFile+") format('woff2');font-display:swap;size-adjust:"+(t.arSizeAdjust*100).toFixed(1)+"%%}html[dir=rtl] :is(%s){font-family:'TplAr','Tajawal',system-ui,sans-serif!important}";}
// font roles: headings take the template face (it stands in for Poppins), labels (buttons, chips, footer actions, payment and social cards) take the label face, paragraphs keep the body font
const L=".offer-cta,.flip-cta,.pay-btn,.contacts-btn span,.add-cart,.cart-confirm,.cart-group,.cf-done",Q="",SL=".footer-action,.sheet-more,.see-more,.chip-text,.ftag,.cart-seg,.cart-seg-ink,.pay span,.social .s-label,.social .s-handle,.hours-row,.qa .qa-label,.b-new,.b-combo,.offer-label,.og-req,.faq-q,.faq-a,.cart-card-title";c+="html:not([dir=rtl]) :is("+SL+"){font-family:'Open Sans',sans-serif}html[dir=rtl] :is("+SL+"){font-family:'Tajawal',system-ui,sans-serif!important}";if(t.fontFile){c+="html:not([dir=rtl]) .footer-word text{font-family:'Poppins',sans-serif}";let f="'Poppins'";if(t.touch.scriptFont||t.uiPlain)f="'Open Sans'";else if(t.ui){f="'TplUi'";const u=t.ui,d="font-display:swap;size-adjust:"+(u.sizeAdjust*100).toFixed(1)+"%%;ascent-override:"+u.metrics.asc+"%%;descent-override:"+u.metrics.desc+"%%;line-gap-override:0%%;unicode-range:U+0000-007E,U+00A0,U+00A9,U+00AE,U+00B7,U+00D7,U+2009-200A,U+2011,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+20AC,U+2122,U+2212";for(const w of [500,600])c+="@font-face{font-family:'TplUi';font-weight:"+w+";src:url("+u.file+") format('woff2');"+d+"}";}c+="html:not([dir=rtl]) :is("+L+Q+"){font-family:"+f+",'Open Sans',sans-serif}";}if(t.arFile)c+="html[dir=rtl] :is(.footer-word text,"+L+"){font-family:'TplAr','Tajawal',system-ui,sans-serif!important}";
// role table, the same in every context (card, sheet, cart, receipt): display = section headings, item/service/offer names and prices; label = buttons, chips, footer actions, payment and social cards, small stickers; body = descriptions, options, meta, paragraphs
const N=".product-name,.offer-title,.cart-name,.cf-name,.sheet-name,.ptxt .text-1,.flip-ptxt .text-1,.flip-head .flip-item,.product-price,.offer-price,.deal-price,.deal-price b,.deal-was,.cart-price,.cart-sum-price,.cart-sum-total,.sheet-price,.sheet-was,.sheet-total-value,.sheet-total-was,.flip-price,.product-price.deal-now";if(t.fontFile)c+="html:not([dir=rtl]) :is("+N+"){font-family:"+(t.touch.scriptFont||t.uiPlain?"'Open Sans'":"'Poppins'")+",'Open Sans',sans-serif}";if(t.fontFile)c+="#preloader{--font:"+(t.touch.scriptFont||t.uiPlain?"'Open Sans'":"'Poppins'")+",'Open Sans',sans-serif}";if(t.arFile)c+="html[dir=rtl] :is("+N+"){font-family:'TplAr','Tajawal',system-ui,sans-serif!important}";
if(t.bodyCss)c+=t.bodyCss;c+='.cf-done{background:var(--accent);color:var(--primary)}';   // the receipt's WhatsApp button in the accent, so it stands apart from Cancel on the dark sheet (Sara, Dec 19)
\n// intro: each column as wide as its own letter of 'welcome' (the digits that roll through it are centred and may run wider, since the letters are hidden while they count), so a proportional heading font reads as one word (Sara, Dec 19: 'wel come')\nif(t.introScale<1)c+='#preloader p{font-size:calc(var(--fs) * '+t.introScale+')}';c+='#preloader .pl-col{width:max-content;overflow:visible;overflow-y:clip}#preloader .pl-rows i{contain:inline-size;display:flex;justify-content:center;overflow:visible;overflow-y:clip}#preloader .pl-rows i:nth-last-child(2){contain:none}#preloader p{font-variant-numeric:tabular-nums}';
if(t.introDigits)['hundreds','tens','ones'].forEach((k,n)=>{c+='#preloader .pl-'+k+' .pl-rows i:not(:nth-last-child(-n+2)){transform:translateX('+t.introDigits[n]+'em)}'});\nif(t.touch.caps)c+="html:not([dir=rtl]) :is(%s){text-transform:uppercase}";
c+='[fill="#490F24" i]{fill:var(--primary)}[stroke="#490F24" i]{stroke:var(--primary)}[fill="#D7AD58" i],[fill="#D4AF6A" i]{fill:var(--accent)}[stroke="#D7AD58" i]{stroke:var(--accent)}[fill="#F8F4EC" i],[fill="#F7F4EB" i]{fill:var(--white)}[stroke="#F8F4EC" i],[stroke="#F7F4EB" i]{stroke:var(--white)}[stop-color="#F8F4EC" i]{stop-color:var(--white)}[stroke="#3D1221" i]{stroke:rgb(var(--g-shade))}.tab-bubble circle{fill:var(--accent)}.tab-bubble g{stroke:var(--primary)}';
const S={stripes:'repeating-linear-gradient(-45deg,var(--accent) 0 7px,var(--primary) 7px 14px) 0 50px/100%% 10px no-repeat',checker:'repeating-conic-gradient(var(--primary) 0 25%%,var(--white) 0 50%%) 0 48px/12px 12px repeat-x',rule:'linear-gradient(var(--primary),var(--primary)) 0 50px/100%% 2px no-repeat,linear-gradient(var(--primary),var(--primary)) 0 55px/100%% 2px no-repeat',ticket:'repeating-linear-gradient(90deg,var(--primary) 0 10px,transparent 10px 18px) 0 52px/100%% 3px no-repeat',tape:'repeating-linear-gradient(-45deg,var(--white) 0 8px,var(--primary) 8px 16px) 0 48px/100%% 12px no-repeat',zigzag:'linear-gradient(135deg,var(--primary) 25%%,transparent 25%%) -7px 48px/14px 14px repeat-x,linear-gradient(225deg,var(--primary) 25%%,transparent 25%%) -7px 48px/14px 14px repeat-x',scallop:'radial-gradient(circle at 50%% 0,var(--primary) 7px,transparent 7.5px) 0 48px/16px 10px repeat-x',wave:'radial-gradient(circle at 50%% 100%%,transparent 5px,var(--primary) 5.5px 8px,transparent 8.5px) 0 46px/18px 9px repeat-x,radial-gradient(circle at 50%% 0,transparent 5px,var(--primary) 5.5px 8px,transparent 8.5px) 9px 55px/18px 9px repeat-x',dots:'radial-gradient(circle,var(--primary) 2.5px,transparent 3px) 0 46px/16px 8px repeat-x,radial-gradient(circle,var(--accent) 2.5px,transparent 3px) 8px 54px/16px 8px repeat-x',drip:'radial-gradient(7px 9px at 50%% 0,var(--primary) 98%%,transparent 100%%) 0 50px/22px 9px repeat-x,radial-gradient(5px 14px at 50%% 0,var(--primary) 98%%,transparent 100%%) 11px 50px/34px 14px repeat-x,linear-gradient(var(--primary),var(--primary)) 0 45px/100%% 6px no-repeat'};
if(t.touch.strip)c+='.update{background:'+S[t.touch.strip]+',var(--secondary)}';
const s=document.createElement('style');s.id='tpl';s.textContent=c;h.firstChild?document.head.appendChild(s):0;window.__tplCss=c;}}
</script>"""%(json.dumps(data,separators=(',',':')),POP,HEADS)
assert "let c='';" in injector
injector=injector.replace("let c='';",'let c='+json.dumps(TYPE_CSS)+';',1)  # type scale for every non-classic template
# injected after the page's own stylesheets: appended at the end of head now and again at DOMContentLoaded (after body links)
late="""<script>{if(window.__tplCss){const add=()=>{let s=document.getElementById('tpl');if(s)s.remove();s=document.createElement('style');s.id='tpl';s.textContent=window.__tplCss;document.body.appendChild(s)};add();document.addEventListener('DOMContentLoaded',add)}}</script>"""
# one type scale for the whole page (Sara, Dec 19): every component takes its size, weight and line height from its role.
# The fonts per role are set by the injector (display / label / body); the classic template keeps today's page.
FIX='html:root{--fs-caption:12px;--fs-micro:12px}.offer-body.glass-variant{top:auto;bottom:8px;height:auto}.offer-body.glass-variant .offer-title-row{height:auto;min-height:30px}.offer-body.glass-variant .offer-detail-row{height:auto;align-items:flex-end;gap:8px}.offer-body.glass-variant .offer-detail{line-height:1.3}.footer-word{margin-top:0;padding:18px 0 6px}.footer-social{width:35px;height:35px}.footer-social svg,.footer-social img{width:17.5px;height:17.5px}.footer-action svg{width:16px;height:16px}html:not([dir=rtl]) .qa .qa-label{text-transform:lowercase;letter-spacing:0}html:not([dir=rtl]) .qa .qa-label::first-letter{text-transform:uppercase}.deal-badge,.b-family,.b-limited,.b-new,.b-combo,.pay span{font-size:12px}.deal-badge{letter-spacing:.02em}.b-limited{letter-spacing:.08em}.b-combo{letter-spacing:.06em}.cur{font-size:max(12px,.8em)}.social{height:68px}.social .s-label{top:26px}.social .s-handle{top:44px}.social{border-color:transparent}html[dir=rtl] .about-hl span{background-position:100% 0}.about-hl span{background-color:color-mix(in srgb,var(--primary) 22%,transparent)}html[dir=rtl] .cur{vertical-align:.32em}.deal-save{white-space:nowrap}'
late=late.replace('<script>','<style id=fix>'+FIX+'</style><script>',1)
# raw-en/ar: the demo café; raw-<type>-<lang>: the business-type samples (render.ts, business-types.ts)
for raw in sorted(f for f in os.listdir(WORK) if f.startswith('raw-') and f.endswith('.html')):
    name=raw[4:-5]
    s=open(f'{WORK}/{raw}').read()
    s=re.sub(r'<script src="/profile-assets/site/sw-register.js"[^>]*></script>','',s)
    s=re.sub(r'<link[^>]+sw-register.js[^>]*>','',s)
    s=s.replace('"/profile-assets/','"profile-assets/').replace("'/profile-assets/","'profile-assets/").replace('url(/profile-assets/','url(profile-assets/')
    s=s.replace('<head>','<head>'+injector,1)
    s=s.replace('</body>',late+'</body>',1)
    open(f'{O}/guest-{name}.html','w').write(s)
p=f'{O}/profile-assets/site/lazy-loader.js'; x=open(p).read(); assert "name.startsWith('/')" in x; open(p,'w').write(x.replace("name.startsWith('/')","name.startsWith('profile-assets/')"))
shutil.copy(f'{R}/northside-contact.vcf',f'{O}/profile-assets/')
# mockup only: the template frames sit inside other frames, where IntersectionObserver never reports a number as seen, so every flow-number would stay at 0.00. Start them as visible (the live page keeps its observer).
p=f'{O}/profile-assets/site/flow-number.js'; x=open(p).read(); a="this._vis = false;"; assert x.count(a)==1; open(p,'w').write(x.replace(a,"this._vis = true;   // mockup: nested frames never report visibility"))
import cart_order_rows; cart_order_rows.patch(f'{O}/profile-assets/site')   # offers before taxes in the cart summary (Sara, Dec 19)
p=f'{O}/profile-assets/site/catalog-data.js'; x=open(p).read(); a="const money = (minor) => `${(minor / 100).toFixed(2)} ${currency}`;"; assert a in x; open(p,'w').write(x.replace(a,a.replace('} ${currency}','}\\u00a0${currency}')))

for fn in ('catalog.js','cart.js'):
    p=f'{O}/profile-assets/site/'+fn; x=open(p).read(); n=x.count('} ${CURRENCY}')+x.count(')} <span class="cur">')
    x=x.replace('} ${CURRENCY}','}\\u00a0${CURRENCY}').replace(')} <span class="cur">',')}\\u00a0<span class="cur">'); open(p,'w').write(x); print(fn,n,'nbsp')
print(sum(len(f) for _,_,f in os.walk(O)),'files')
