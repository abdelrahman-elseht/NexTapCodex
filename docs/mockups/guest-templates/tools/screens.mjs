/* global process, console, setTimeout, document, getComputedStyle, localStorage */
// Screenshots every owner or staff app screen (390 px phone, EN or AR) from the LOCAL dev servers
// (`npm run dev:staff`, `npm run dev:owner`, local D1 seed). Never point it at demo, staging or production.
// Usage: node screens.mjs owner|staff en|ar   (install puppeteer-core and @sparticuz/chromium in a scratch folder first)
// Writes JPGs plus <app>-<lang>.json into GT_SHOTS; ../build/gen_apps.py turns them into apps.html.
import chromium from '@sparticuz/chromium'; import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [app,lang]=process.argv.slice(2);
const O=process.env.GT_SHOTS||'/tmp/nextap-guest-templates-shots';
fs.mkdirSync(O,{recursive:true});
const base=app==='owner'?'http://127.0.0.1:5174':'http://127.0.0.1:5173';
const ob='/owner/businesses/biz-test-001/pages/page-test-001/';
const routes=app==='owner'?[...['overview','pages','catalog','order-history','loyalty','pager-devices','share','schedules','media','analytics','leads','wifi','requests','collaborators','usage','help'].map(x=>ob+x),'/owner/staff']
 :['/','/business/biz-test-001','/business/biz-test-001/branches','/business/biz-test-001/profile','/business/biz-test-001/grants','/business/biz-test-001/media','/business/biz-test-001/schedules','/business/biz-test-001/analytics','/business/biz-test-001/leads','/business/biz-test-001/cards','/business/biz-test-001/manufacturing','/business/biz-test-001/slug-review','/business/biz-test-001/audit','/business/biz-test-001/recovery','/palettes','/staff-access','/business/biz-test-001/settings'];
const b=await puppeteer.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true});
const out=[];
for(const r of routes){const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,120)));p.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text().slice(0,120))});
 await p.setViewport({width:390,height:844,isMobile:true,deviceScaleFactor:2});
 if(lang==='ar')await p.evaluateOnNewDocument(()=>{try{for(const k of ['nextap-owner-locale','nextap-staff-locale','nextap-locale','locale'])localStorage.setItem(k,'ar')}catch{/* storage blocked: the language button below still switches */}});
 try{await p.goto(base+r,{waitUntil:'networkidle0',timeout:45000});}catch(e){errs.push('goto '+e.message.slice(0,60))}
 await new Promise(r=>setTimeout(r,3000));
 if(lang==='ar'){const t=await p.$$eval('button',bs=>bs.findIndex(x=>x.textContent.trim()==='العربية'));if(t>=0){await p.evaluate(i=>document.querySelectorAll('button')[i].click(),t);await new Promise(r=>setTimeout(r,2000));}}
 const h=await p.evaluate(()=>{let m=document.documentElement.scrollHeight;for(const e of document.querySelectorAll('*')){const s=getComputedStyle(e);if(/(auto|scroll)/.test(s.overflowY)&&e.scrollHeight>e.clientHeight+4&&e.clientWidth>300)m=Math.max(m,e.scrollHeight+(e.getBoundingClientRect().top||0))}return Math.ceil(m)});
 const H=Math.min(Math.max(h,844),7000);await p.setViewport({width:390,height:H,isMobile:true,deviceScaleFactor:2});await new Promise(r=>setTimeout(r,1500));
 const title=await p.evaluate(()=>(document.querySelector('main h1, h1, h2')?.textContent||document.title).trim().slice(0,60));
 const name=app+'-'+(lang||'en')+'-'+(r.replace(ob,'').replace(/\//g,'_')||'root').replace(/^_+/,'')+'.jpg';
 await p.screenshot({path:O+'/'+name,type:'jpeg',quality:78});
 const bad=await p.evaluate(()=>{const W=document.documentElement.clientWidth;const o=[];for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect();if(r.width&&(r.right>W+2)&&getComputedStyle(e).position!=='fixed'&&!e.closest('[style*=overflow],[class*=overflow-x],[class*=scroll],table'))o.push((e.className.baseVal??e.className).toString().slice(0,40)+':'+Math.round(r.right))}return o.slice(0,5)});
 out.push({app,lang:lang||'en',route:r,url:p.url(),title,file:name,h:H,errs,overflow:bad});console.log(r,'|',title,'|',H,errs.length,bad.length);await p.close();}
fs.writeFileSync(`${O}/${app}-${lang||'en'}.json`,JSON.stringify(out,null,1));await b.close();
