// The tap counter's beacon (Phase 3 task 5; domain/taps.ts): a small inline script, only on a published page that
// tracks at least one button, never in the editor. It counts taps on elements marked data-analytics-action (one
// capturing click listener, no work until a tap) and, when the guest leaves or hides the page, sends one summary to
// /api/taps with navigator.sendBeacon (text/plain, so no extra preflight request). Nothing is sent when nobody tapped.
// Pages that track nothing get no script and no request. Inline, so it adds no file and no request to the page.
import { escapeHtml } from "../profile-view-model";

const BEACON = "(()=>{const s=document.currentScript,p=s.dataset.p;let t={},n=0;"
  + "addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('[data-analytics-action]');"
  + "if(a){const k=a.dataset.analyticsAction;t[k]=(t[k]||0)+1;n++}},true);"
  + "const f=()=>{if(n&&navigator.sendBeacon){navigator.sendBeacon('/api/taps',JSON.stringify({p,a:t}));t={};n=0}};"
  + "addEventListener('pagehide',f);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')f()})})()";

/** The beacon script tag, or "" when the page tracks nothing or is the editor. */
export function tapBeaconScript(pageId: string | undefined, actions: string[] | undefined, editor: boolean): string {
  if (editor || !pageId || !actions?.length) return "";
  return `<script data-p="${escapeHtml(pageId)}">${BEACON}</script>`;
}
