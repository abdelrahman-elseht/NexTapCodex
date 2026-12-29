// Owns the guest site template's page parts: its tokens, its font faces and preloads (heading, label and body), the type scale,
// trim line and the intro fit. site-templates.ts owns the catalog; site-template-css.ts the CSS every template shares.
// A template page loads only its own fonts: the heading face (Latin; Arabic on an Arabic page, when it has one) and its body family. It leaves
// out the page's default font sheet (Open Sans, Poppins, Tajawal), whose family names the template's own faces take over.
// A template with no faces of its own (plum) changes colours only: the page keeps its default font sheet, sizes and intro.
// Classic returns nothing, so its page stays as it was. Map: siteTemplateMarkup, then the face, role and intro builders.
import { siteTemplate, type SiteTemplate } from "../../domain/site-templates";
import { siteTemplateBodyFonts } from "../../domain/site-template-body-fonts";
import {
  arabicRange, basicRange, buttonSelectors, capsSelectors, headingSelectors, iconRecolorCss, nameAndPriceSelectors, pageFixCss,
  smallLabelSelectors, stripCss, typeScaleCss,
} from "./site-template-css";

export { sitePriceStyle } from "./site-price-level";

export type SiteTemplateLanguage = "en" | "ar";
export interface SiteTemplateMarkup {
  id: string;
  /** Custom properties for the html tag's style. */
  vars: string;
  /** The `<style>` of the font faces, placed in the head after the page's own stylesheets (a later face of the same family wins). */
  fontStyle: string;
  /** The `<style>` that fits the intro word and counter to the heading face, placed right after the intro's own style. */
  introStyle: string;
  /** The `<style>` after site.css: type scale, font roles, caps and the trim line. */
  style: string;
  /** Preloads of the template's own fonts, replacing the page's default ones. */
  preloads: string[];
  /** False when the page keeps its default font sheet (classic, and a template that changes colours only). */
  ownFonts: boolean;
  colors: { main: string; accent: string };
  /** The Arabic heading face piles joined letters upwards, so the footer word needs more room (site-profile-frame.ts). */
  stackedArabic?: boolean;
}

const path = "/profile-assets/fonts/templates/";
const percent = (value: number) => (value * 100).toFixed(1);
const metrics = (adjust: number, ascent: number, descent: number) => `size-adjust:${percent(adjust)}%;ascent-override:${ascent}%;descent-override:${descent}%;line-gap-override:0%`;
const preload = (file: string) => `<link rel="preload" href="${path}${file}" as="font" type="font/woff2" crossorigin>`;
const face = (family: string, weight: string | number, file: string, display: string, tail: string) =>
  `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};font-display:${display};src:url(${path}${file}) format('woff2');${tail}}`;
const sans = "'Open Sans',sans-serif";
const arabicSans = "'Tajawal',system-ui,sans-serif!important";
const arabicHeading = "'NexTapHeadAr','Tajawal',system-ui,sans-serif!important";

// Whether labels and names use the page's plain body face instead of the heading face (a script heading, or a plain label).
const plainLabels = (template: SiteTemplate) => template.touches.scriptFont === 1 || template.uiPlain === true;

/** The faces for one page language: the heading (Latin on both, for the intro), the label cut, the Arabic heading and the body family. */
function fontFaces(template: SiteTemplate, language: SiteTemplateLanguage): string {
  const body = template.body ? siteTemplateBodyFonts[template.body] : null;
  const latin = template.latin;
  let css = "";
  if (latin) css += face("Poppins", "500 600", latin.file, "swap", `${metrics(latin.sizeAdjust, latin.ascent, latin.descent)};unicode-range:${basicRange}`);
  if (language === "en") {
    if (latin && template.ui && !plainLabels(template)) css += face("NexTapUi", "500 600", latin.file, "swap", `${metrics(template.ui.sizeAdjust, template.ui.ascent, template.ui.descent)};unicode-range:${basicRange}`);
    if (body) for (const weight of [400, 600] as const) css += face("Open Sans", weight, body.latin.files[weight], "block", `${metrics(body.latin.sizeAdjust, body.latin.ascent, body.latin.descent)};unicode-range:${basicRange}`);
    return css;
  }
  if (template.arabic) css += face("NexTapHeadAr", "normal", template.arabic.file, "swap", `size-adjust:${percent(template.arabic.sizeAdjust)}%`);
  if (body) for (const [range, weight] of [["400 500", 400], ["600 700", 600]] as const) css += face("Tajawal", range, body.arabic.files[weight], "swap", `${metrics(body.arabic.sizeAdjust, body.arabic.ascent, body.arabic.descent)};unicode-range:${arabicRange}`);
  return css;
}

/** Which family the display roles use: the heading face, or the page's plain body face for a script heading. */
function displayFamily(template: SiteTemplate): string {
  return plainLabels(template) ? "'Open Sans'" : "'Poppins'";
}

function roleCss(template: SiteTemplate, language: SiteTemplateLanguage): string {
  const latin = Boolean(template.latin);
  if (language === "ar") {
    let css = `html[dir=rtl] :is(${smallLabelSelectors}){font-family:${arabicSans}}`;
    // Names and prices come last, so they win over the heading rule.
    if (template.arabic) css += `html[dir=rtl] :is(${headingSelectors}){font-family:${arabicHeading}}html[dir=rtl] :is(.footer-word text,${buttonSelectors}){font-family:${arabicHeading}}`
      + `html[dir=rtl] :is(${nameAndPriceSelectors}){font-family:${arabicHeading}}`;
    // Without one, the body face draws the two-line menu headings, where the dots under line 1 reach the alef below: the category
    // name gets 4px more (inline-block, so a Latin name stays at the right; the section's fixed height has room for it).
    else css += "html[dir=rtl] .section-name{display:inline-block;margin-top:4px}";
    return css;
  }
  let css = `html:not([dir=rtl]) :is(${smallLabelSelectors}){font-family:${sans}}`;
  if (!latin) return css;
  const label = plainLabels(template) ? "'Open Sans'" : template.ui ? "'NexTapUi'" : "'Poppins'";
  css += `html:not([dir=rtl]) .footer-word text{font-family:'Poppins',sans-serif}html:not([dir=rtl]) :is(${buttonSelectors}){font-family:${label},${sans}}`;
  css += `html:not([dir=rtl]) :is(${nameAndPriceSelectors}){font-family:${displayFamily(template)},${sans}}`;
  return css;
}

/** The intro's fit (mockup: intro-fit.json): each counter column as wide as its own letter, the word scaled to stay within 4.4 em, the
 * digits nudged to the centre of their column. It sets sizes and offsets only; the intro's timings and keyframes stay as they are. */
function introCss(template: SiteTemplate, language: SiteTemplateLanguage): string {
  const font = language === "ar" && plainLabels(template) ? "'Tajawal'" : displayFamily(template);
  let css = `#preloader{--font:${font},${sans}}`;
  if (template.intro.scale < 1) css += `#preloader p{font-size:calc(var(--fs) * ${template.intro.scale})}`;
  css += "#preloader .pl-col{width:max-content;overflow:visible;overflow-y:clip}#preloader .pl-rows i{contain:inline-size;display:flex;justify-content:center;overflow:visible;overflow-y:clip}"
    + "#preloader .pl-rows i:nth-last-child(2){contain:none}#preloader p{font-variant-numeric:tabular-nums}";
  const digits = template.intro.digits;
  if (digits) (["hundreds", "tens", "ones"] as const).forEach((column, index) => { css += `#preloader .pl-${column} .pl-rows i:not(:nth-last-child(-n+2)){transform:translateX(${digits[index]}em)}`; });
  return css;
}

export function siteTemplateMarkup(id?: string | null, language: SiteTemplateLanguage = "en"): SiteTemplateMarkup {
  const template = siteTemplate(id);
  const colors = { main: template.colors.main, accent: template.colors.accent };
  if (template.id === "classic") return { id: template.id, vars: "", fontStyle: "", introStyle: "", style: "", preloads: [], ownFonts: false, colors };
  // --primary and --accent come from sitePalette (render-site-page.ts), which shows a main colour that misses a contrast pair
  // in its nearest readable version (readablePalette); the other tokens, derived from that version, are the template's own.
  const vars = Object.entries(template.tokens).filter(([key]) => key !== "--primary" && key !== "--accent").map(([key, value]) => `${key}:${value}`).join(";");
  if (!template.body && !template.latin) return { id: template.id, vars, fontStyle: "", introStyle: "", style: `<style>${iconRecolorCss}</style>`, preloads: [], ownFonts: false, colors };
  const body = template.body ? siteTemplateBodyFonts[template.body] : null;
  let css = pageFixCss + typeScaleCss + roleCss(template, language);
  if (language === "en" && template.touches.caps) css += `html:not([dir=rtl]) :is(${capsSelectors}){text-transform:uppercase}`;
  css += iconRecolorCss;
  if (template.touches.strip) css += `.home-do{padding-bottom:40px}.home-do::after{content:"";position:absolute;inset:auto 0 0;height:19px;background:${stripCss[template.touches.strip]}}`;
  // Preload order follows the page's first view: body text, then the heading (English); Arabic adds its heading and body cuts.
  const preloads = language === "en"
    ? [body && preload(body.latin.files[400]), template.latin && preload(template.latin.file), body && preload(body.latin.files[600])]
    : [template.latin && preload(template.latin.file), template.arabic && preload(template.arabic.file), body && preload(body.arabic.files[400]), body && preload(body.arabic.files[600])];
  return {
    id: template.id, vars, colors, ownFonts: true, stackedArabic: language === "ar" && template.arabic?.stacked === true,
    fontStyle: `<style>${fontFaces(template, language)}</style>`,
    introStyle: `<style>${introCss(template, language)}</style>`,
    style: `<style>${css}</style>`,
    preloads: preloads.filter((link): link is string => typeof link === "string"),
  };
}
