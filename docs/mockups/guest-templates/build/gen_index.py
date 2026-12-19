import json,os,subprocess
from paths import PAL, SPEED, HERE, OUT, REPO
p=json.load(open(PAL))
sp=json.load(open(SPEED)) if os.path.exists(SPEED) else {}
commit=subprocess.run(['git','rev-parse','--short','HEAD'],cwd=REPO,capture_output=True,text=True).stdout.strip() or 'unknown'
TN={'radiusCard':'card corners','radiusButton':'button corners','radiusTile':'tile corners'}
SN={'stripes':'diagonal stripe trim under the news band','checker':'checker trim under the news band','rule':'double line trim under the news band','ticket':'dashed ticket edge under the news band','tape':'tape stripe trim under the news band','zigzag':'zigzag trim under the news band','scallop':'scalloped trim under the news band','wave':'wavy trim under the news band','dots':'sprinkle dot trim under the news band','drip':'drip trim under the news band'}
rows=[]
for t in p:
    ch=[]
    if t['id']!='classic':
        ch.append('Palette: main %s, text on main %s, page %s, accent %s'%(t['main'],t['onMain'],t['page'],t['accent']))
        ch.append('Heading font: %s (Arabic: %s)'%(t['font'],t['arFont']))
        ch.append('Font roles, the same on cards, the item window, the cart and the receipt: section headings, item names and prices in the heading font (body font on wide or script fonts); buttons, chips, FAQ questions, payment and social cards and footer actions in the label font; descriptions, options and paragraphs in the body font. Buttons keep the same shape, size and place on every template')
        if not t.get('qaFits'): ch.append('Quick action labels (Call, WhatsApp...) keep the body font, the heading font is too wide for their tiles')
        for k,v in t['touch'].items():
            if k in TN: ch.append('%s: %s'%(TN[k].capitalize(),'pill' if v==999 else '%spx'%v))
            elif k=='strip': ch.append(SN[v].capitalize())
            elif k=='caps': ch.append('Headings in capitals (English only)')
            elif k=='scriptFont': ch.append('Script font on headings and the footer name only; buttons keep the plain font so they stay easy to read')
    else: ch.append('No change. This is the page as it is on the demo today.')
    if t.get('uiPlain'): ch.append('Very wide font: kept for headings and the footer name; labels use the body font so they do not look stretched')
    elif t.get('ui'): ch.append('Condensed font: labels use it %d%% larger so they read at a normal size'%round((t['ui']['sizeAdjust']/t['sizeAdjust']-1)*100))
    tok=t.get('tokensJson') or t['tokens']
    rows.append(dict(id=t['id'],name=t['name'],ref=t['ref'],mood=t['mood'],group=t.get('group','calm'),new=t.get('new',0),inspired=t.get('inspired'),sw=[t['main'],t['onMain'],t['page'],t['accent']],changes=ch,
      font=t['font'],ar=t['arFont'],kb=t.get('kb',0),arKb=t.get('arKb',0),contrast=t['contrast'],speed=sp.get(t['id']),
      json=dict(id=t['id'],name=t['name'],tokens=tok,touches=t['touch'],headingFont=None if t['id']=='classic' else dict(latin=t['font'],latinFile=t.get('fontFile'),latinKB=t.get('kb'),sizeAdjust=t.get('sizeAdjust'),arabic=t['arFont'],arabicFile=t.get('arFile'),arabicKB=t.get('arKb'),arabicSizeAdjust=t.get('arSizeAdjust')))))
# business types (render.ts writes them from the repo's own presets and wording); the demo café first, as it is today
from paths import WORK
bt=json.load(open(os.path.join(WORK,'bt.json')))['types']
cafe=dict(id='cafe',label=dict(en='Café (today\'s demo)',ar='كافيه'),business=dict(en='Northside Coffee',ar='مقهى نورثسايد'),tier='T2',catalog=True,cart=True,modes=['onsite','pickup','delivery'],labels=[],search=None)
html=open(os.path.join(HERE,'index.tpl.html')).read().replace('/*DATA*/',json.dumps(rows)).replace('/*TYPES*/',json.dumps([cafe]+bt)).replace('/*COMMIT*/',commit)
open(os.path.join(OUT,'index.html'),'w').write(html)
print(len(html))
