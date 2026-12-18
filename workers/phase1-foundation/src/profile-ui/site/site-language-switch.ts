// Owns the guest page's language switch (owner decision 2026-12-15): an "EN | ع" pill at the end of the brand bar, drawn
// only when the owner turned it on (domain/profile-translations.ts languageSwitchOn), so a one-language café shows nothing
// and its page carries no extra bytes. It is a plain link to the same page in the other language; no script.
// Motion with a purpose, CSS only: a press nudges the thumb towards the other language, and the page it opens slides the
// thumb into place from the side it came from (#lang, :target), so the slide plays only after a switch, never on a
// normal visit. Colours are the palette tokens: the pill on --primary, its line and thumb in --white (the on-main colour),
// the chosen label in --primary on the thumb. Reduced motion: no slide.
import { escapeHtml } from "../profile-view-model";
import type { SiteCopyLanguage } from "./site-copy";

/** Width of the pill in the brand bar, plus its gap to the name. The name's box shrinks by this when the switch shows. */
export const LANGUAGE_SWITCH_ROOM = 76;

// Thumb: 28px wide, travels 32px. In an Arabic page the row is mirrored by dir="rtl", so the same rules hold.
const STYLE = "<style>"
  + ".site-lang{position:absolute;inset-inline-end:16px;top:18px;display:flex;align-items:center;width:64px;height:30px;padding:0 2px;"
  + "box-sizing:border-box;border:1px solid var(--white);border-radius:15px;color:var(--white);text-decoration:none;"
  + "font:600 13px/1 Poppins,Tajawal,sans-serif;-webkit-tap-highlight-color:transparent}"
  + ".site-lang-thumb{position:absolute;inset-inline-start:2px;top:2px;width:28px;height:24px;border-radius:12px;background:var(--white);"
  + "transition:transform .18s var(--md-ease)}"
  + ".site-lang-l{position:relative;flex:1;text-align:center}"
  + ".site-lang-o{color:var(--primary)}"
  + ".site-lang:active .site-lang-thumb{transform:translateX(calc(4px*var(--lang-dir,1)))}"
  + ".site-lang:target .site-lang-thumb{animation:site-lang-in .42s var(--jelly-ease)}"
  + "[dir=rtl] .site-lang{--lang-dir:-1}"
  + "@keyframes site-lang-in{from{transform:translateX(calc(32px*var(--lang-dir,1)))}}"
  + "@media (prefers-reduced-motion:reduce){.site-lang-thumb{transition:none;animation:none!important}}"
  + "</style>";

/**
 * The switch for a page in `language` that links to `href` (the other language's page). The page's own language is the
 * first label, under the thumb; the other is the second. The link's name is the other language, written in it.
 */
export function renderLanguageSwitch(language: SiteCopyLanguage, href: string): string {
  const target = language === "ar" ? "en" : "ar";
  const own = language === "ar" ? "ع" : "EN";
  const other = language === "ar" ? "EN" : "ع";
  const name = target === "ar" ? "العربية" : "English";
  return STYLE + `<a id="lang" class="site-lang" href="${escapeHtml(href)}" hreflang="${target}" lang="${target}" aria-label="${name}">`
    + `<span class="site-lang-thumb" aria-hidden="true"></span>`
    + `<span class="site-lang-l site-lang-o" aria-hidden="true">${own}</span><span class="site-lang-l" aria-hidden="true">${other}</span></a>`;
}
