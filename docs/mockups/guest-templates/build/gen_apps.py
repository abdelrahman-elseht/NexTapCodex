import json,shutil,os
from paths import OUT as O, SHOTS as S, SCREENS, HERE
# Screenshots are not kept in the repo. tools/screens.mjs takes them into GT_SHOTS.
if os.path.exists(O+'/apps'): shutil.rmtree(O+'/apps')
os.makedirs(O+'/apps')
n=0
if os.path.isdir(S):
    for f in os.listdir(S):
        if f.endswith('.webp'): shutil.copy(os.path.join(S,f),O+'/apps/'+f); n+=1
        elif f.endswith('.jpg') and not os.path.exists(os.path.join(S,f[:-4]+'.webp')):
            try:
                from PIL import Image
                Image.open(os.path.join(S,f)).save(O+'/apps/'+f[:-4]+'.webp',quality=70); n+=1
            except ImportError: print('Pillow missing, skipped',f)
print(n,'screenshots copied' if n else 'screenshots missing: apps.html will show empty frames (run tools/screens.mjs first)')
def load(n): return json.load(open(f'{SCREENS}/{n}.json'))
data={}
for app in ('owner','staff'):
  for lang in ('en','ar'):
    data[f'{app}-{lang}']=[{'t':x['title'],'r':x['route'].replace('/owner/businesses/biz-test-001/pages/page-test-001/','…/').replace('/business/biz-test-001','/business/…'),'f':'apps/'+x['file'][:-4]+'.webp'} for x in load(f'{app}-{lang}')]
tpl=[{'t':'Palette picker (before the first pick)','r':'…/pages','f':'apps/owner-en-pages.webp'},
     {'t':'Tapping Harbor opens a sample sketch','r':'…/pages','f':'apps/owner-en-pages-harbor.webp'},
     {'t':'Page editor after picking Harbor','r':'…/pages','f':'apps/owner-en-pages-after-harbor.webp'},
     {'t':'Tapping Terracotta','r':'…/pages','f':'apps/owner-en-pages-terracotta.webp'}]
data['tpl-en']=tpl; data['tpl-ar']=tpl
issues={
'owner':['Palette sheet says "see your page in it" but shows a generic sample sketch, not their page (screens: Pages, Plan & usage).',
 'The palette picker shows in two places (page editor and Plan & usage).',
 'Hero photo tint is a fixed burgundy-brown (site.css line 63), so it looks brown on Harbor and other palettes.',
 'Arabic: the Edit buttons on the page preview stay English.',
 'Arabic: staff names in cashier mode stay English (sample data, not a code bug).'],
'staff':['Arabic: most screens show the same general sentence under the title instead of their own description.',
 'Arabic: some card titles stay English (Analytics, Audit log, Support & recovery).',
 'Directory says "0 branches" while the branch tree lists the main page (count may mean extra branches only).',
 'Business overview and Branches log a Base UI button warning in the browser console (dev only, nothing visible).']}
page=open(os.path.join(HERE,'apps.tpl.html')).read().replace('/*DATA*/',json.dumps(data,ensure_ascii=False)).replace('/*ISSUES*/',json.dumps(issues,ensure_ascii=False))
open(O+'/apps.html','w').write(page); print('apps.html',len(page))
