// The tap counter's beacon (Phase 3 task 5; domain/taps.ts): a small inline script, only on a published page whose tier
// has the analytics pack (T3/T4, tier plan 2026-12-14), never in the editor. It counts taps on buttons marked
// data-analytics-action and on menu items marked data-i (one capturing click listener, no work until a tap) and, when the
// guest leaves or hides the page or 20 different buttons and items are waiting, sends one summary to /api/taps with
// navigator.sendBeacon (text/plain, so no extra preflight request). Nothing is sent when nobody tapped. T1/T2 pages get no
// script and no request. Inline, so it adds no file and no request to the page.
import { escapeHtml } from "../profile-view-model";

const BEACON = "(()=>{const s=document.currentScript,p=s.dataset.p;let t={},u={},n=0;"
  + "const f=()=>{if(n&&navigator.sendBeacon){navigator.sendBeacon('/api/taps',JSON.stringify({p,a:t,i:u}));t={};u={};n=0}};"
  + "addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('[data-analytics-action],[data-i]');"
  + "if(a){const d=a.dataset,m=d.i?u:t,k=d.i||d.analyticsAction;if(!m[k])n++;m[k]=(m[k]||0)+1;if(n>19)f()}},true);"
  + "addEventListener('pagehide',f);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')f()})})()";

/** The beacon script tag, or "" when the page's tier has no analytics pack or this is the editor. */
export function tapBeaconScript(pageId: string | undefined, enabled: boolean | undefined, editor: boolean): string {
  if (editor || !pageId || !enabled) return "";
  return `<script data-p="${escapeHtml(pageId)}">${BEACON}</script>`;
}
