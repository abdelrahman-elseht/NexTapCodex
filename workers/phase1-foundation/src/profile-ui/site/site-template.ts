// Owns guest site template tokens, heading faces, trim and font preloads; site-templates.ts owns the catalog.
import { siteTemplate } from "../../domain/site-templates";

const latinHeadings = ".site-hero-name,.site-hero-line,.pop-sb,.pop-md,.flip-price,.hero-title,.offers-head h2,.section-title,span.chip-photo,.section-head h2,.deal-badge,.b-family,.b-limited,.product-price.deal-now,.deal-price b,.sheet-name,.pay-title,.sheet-price,.sheet-total-value,.cart-heading,.cf-merchant,.cf-total strong,.cf-steps-title";
const arabicHeadings = "h2.pop-sb,.site-hero-name,.section-title,.offers-head h2,.sheet-name,.cart-heading,.pay-title";
const trim: Record<string, string> = {
  stripes: "repeating-linear-gradient(-45deg,var(--accent) 0 7px,var(--primary) 7px 14px) 0 50px/100% 10px no-repeat",
  checker: "repeating-conic-gradient(var(--primary) 0 25%,var(--white) 0 50%) 0 48px/12px 12px repeat-x",
  rule: "linear-gradient(var(--primary),var(--primary)) 0 50px/100% 2px no-repeat,linear-gradient(var(--primary),var(--primary)) 0 55px/100% 2px no-repeat",
  ticket: "repeating-linear-gradient(90deg,var(--primary) 0 10px,transparent 10px 18px) 0 52px/100% 3px no-repeat",
  tape: "repeating-linear-gradient(-45deg,var(--white) 0 8px,var(--primary) 8px 16px) 0 48px/100% 12px no-repeat",
  zigzag: "linear-gradient(135deg,var(--primary) 25%,transparent 25%) -7px 48px/14px 14px repeat-x,linear-gradient(225deg,var(--primary) 25%,transparent 25%) -7px 48px/14px 14px repeat-x",
  scallop: "radial-gradient(circle at 50% 0,var(--primary) 7px,transparent 7.5px) 0 48px/16px 10px repeat-x",
  wave: "radial-gradient(circle at 50% 100%,transparent 5px,var(--primary) 5.5px 8px,transparent 8.5px) 0 46px/18px 9px repeat-x,radial-gradient(circle at 50% 0,transparent 5px,var(--primary) 5.5px 8px,transparent 8.5px) 9px 55px/18px 9px repeat-x",
  dots: "radial-gradient(circle,var(--primary) 2.5px,transparent 3px) 0 46px/16px 8px repeat-x,radial-gradient(circle,var(--accent) 2.5px,transparent 3px) 8px 54px/16px 8px repeat-x",
  drip: "radial-gradient(7px 9px at 50% 0,var(--primary) 98%,transparent 100%) 0 50px/22px 9px repeat-x,radial-gradient(5px 14px at 50% 0,var(--primary) 98%,transparent 100%) 11px 50px/34px 14px repeat-x,linear-gradient(var(--primary),var(--primary)) 0 45px/100% 6px no-repeat",
};

export function siteTemplateMarkup(id?: string | null): { id: string; vars: string; style: string; preloads: string[]; replacePoppinsPreload: string | null; colors: { main: string; accent: string } } {
  const template = siteTemplate(id);
  if (template.id === "classic") return { id: template.id, vars: "", style: "", preloads: [], replacePoppinsPreload: null, colors: { main: template.colors.main, accent: template.colors.accent } };
  const vars = Object.entries(template.tokens).map(([key, value]) => `${key}:${value}`).join(";");
  const path = "/profile-assets/fonts/templates/";
  let css = `html:not([dir=rtl]) :is(${latinHeadings}){font-family:'Poppins',sans-serif}html[dir=rtl] :is(${arabicHeadings}){font-family:'NexTapHeadAr','Tajawal',sans-serif!important}`;
  if (template.latin) {
    const f = template.latin;
    const file = `${path}${f.file}`;
    const metric = `font-display:swap;size-adjust:${(f.sizeAdjust * 100).toFixed(1)}%;ascent-override:${f.ascent}%;descent-override:${f.descent}%;line-gap-override:0%;unicode-range:U+0000-007E,U+00A0,U+00A9,U+00AE,U+00B7,U+00D7,U+2009-200A,U+2011,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+20AC,U+2122,U+2212`;
    for (const weight of [500, 600]) css += `@font-face{font-family:'Poppins';font-weight:${weight};src:url(${file}) format('woff2');${metric}}`;
  }
  if (template.arabic) css += `@font-face{font-family:'NexTapHeadAr';src:url(${path}${template.arabic.file}) format('woff2');font-display:swap;size-adjust:${(template.arabic.sizeAdjust * 100).toFixed(1)}%}`;
  if (template.touches.caps) css += `html:not([dir=rtl]) :is(${arabicHeadings}){text-transform:uppercase}`;
  if (typeof template.touches.strip === "string") css += `.update{background:${trim[template.touches.strip]},var(--secondary)}`;
  const latin = template.latin?.file ?? null;
  const preloads = template.arabic ? [`<link rel="preload" href="${path}${template.arabic.file}" as="font" type="font/woff2" crossorigin>`] : [];
  return { id: template.id, vars, style: `<style>${css}</style>`, preloads, replacePoppinsPreload: latin, colors: { main: template.colors.main, accent: template.colors.accent } };
}
