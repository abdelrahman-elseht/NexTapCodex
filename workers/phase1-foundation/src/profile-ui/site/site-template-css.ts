// Owns the CSS every non-classic guest site template shares: the one type scale, the layout fixes that came with it, the
// ten trim lines under the news band, and the recolouring of the page's cream and gold icons. Copied from the mockup's
// build.py (docs/mockups/guest-templates/build); the classic page uses none of it. Per-template parts (fonts, tokens,
// intro fit) are assembled in site-template.ts.
import type { SiteTemplateStrip } from "../../domain/site-templates";
// One size, weight and line height per role (the mockup's TYPE_CSS), so a template's heading face never changes a box.
export const typeScaleCss = [
  "html{--t-section:22px;--t-title:20px;--t-name:16px;--t-price:16px;--t-button-lg:18px;--t-button:14px;--t-label-sm:12px;--t-body:14px;--t-meta:12px}",
  ":root body :is(h2.pop-sb,h2.pop-md,h2.h2,.section-title,.section-head h2,.offers-head h2,.hero-title){font-size:var(--t-section);font-weight:600;line-height:1.15;letter-spacing:0}",
  ":root body :is(.sheet-name,.cart-heading,.pay-title,.sheet-price,.sheet-total-value){font-size:var(--t-title);font-weight:600;line-height:1.2;letter-spacing:0}",
  ":root body :is(.product-name,.offer-title,.cart-name,.cf-name,.ptxt .text-1,.flip-ptxt .text-1,.flip-head .flip-item){font-size:var(--t-name);font-weight:600;line-height:1.25;letter-spacing:0}",
  ":root body :is(.product-price,.offer-price,.deal-price b,.cart-price,.cart-sum-price,.flip-price,.product-price.deal-now){font-size:var(--t-price);font-weight:600;line-height:1.2;letter-spacing:0}",
  ":root body :is(.deal-was,.deal-price s,.sheet-was,.sheet-total-was){font-size:var(--t-meta);font-weight:400;letter-spacing:0}",
  ":root body :is(.contacts-btn span,.add-cart,.cart-confirm,.pay-btn){font-size:var(--t-button-lg);font-weight:600;letter-spacing:0}",
  ":root body :is(.offer-cta,.flip-cta,.footer-action,.cart-group,.cf-done,.sheet-more,.see-more,.ftag){font-size:var(--t-button);font-weight:600;letter-spacing:0}",
  ":root body :is(.hours-row){font-size:var(--t-label-sm);font-weight:600;letter-spacing:0}",
  ":root body :is(.faq-a,.sheet-desc,.review p.body,.sel-row,.option-group .og-help){font-size:var(--t-body);font-weight:400;line-height:1.45;letter-spacing:0}",
  ":root body :is(.option-group .group-label,.faq-q,.cart-card-title){font-size:var(--t-body);font-weight:600;line-height:1.3;letter-spacing:0}",
  ":root body :is(.product-desc,.offer-detail,.cart-desc,.cart-label,.review .smalltxt,.review .caption,.sheet-tags,.sheet-includes,.cart-from,.cf-opt){font-size:var(--t-meta);font-weight:400;line-height:1.35;letter-spacing:0}",
  ":root body .social{height:68px}",
  ":root body .social .s-icon{top:7px}",
  ":root body .social .s-label{top:27px;font-size:12px;font-weight:600;letter-spacing:0.02em}",
  ":root body .social .s-handle{top:45px;font-size:12px;font-weight:600;width:calc(100% - 8px);overflow:hidden;text-overflow:ellipsis}",
  ":root body .pay span{font-size:13px;font-weight:600}",
  ":root body .footer-action{font-size:12px}",
  ":root body .chip-text{font-size:12px}",
  ":root body .qa .qa-label{font-size:12px;font-weight:600}",
  ":root body .see-more{font-size:12px;font-weight:600}",
  ":root body :is(.cart-seg,.cart-seg-ink){font-size:12px}",
].join("");

// Layout fixes that go with the type scale (offer text at the card foot, footer word and social tiles, small stickers).
export const pageFixCss = [
  "html:root{--fs-caption:12px;--fs-micro:12px}",
  ".offer-body.glass-variant{top:auto;bottom:8px;height:auto}",
  ".offer-body.glass-variant .offer-title-row{height:auto;min-height:30px}",
  ".offer-body.glass-variant .offer-detail-row{height:auto;align-items:flex-end;gap:8px}",
  ".offer-body.glass-variant .offer-detail{line-height:1.3}",
  ".footer-word{margin-top:0;padding:18px 0 6px}",
  ".footer-social{width:35px;height:35px}",
  ".footer-social svg,.footer-social img{width:17.5px;height:17.5px}",
  ".footer-action svg{width:16px;height:16px}",
  "html:not([dir=rtl]) .qa .qa-label{text-transform:lowercase;letter-spacing:0}",
  "html:not([dir=rtl]) .qa .qa-label::first-letter{text-transform:uppercase}",
  ".deal-badge,.b-family,.b-limited,.b-new,.b-combo,.pay span{font-size:12px}",
  ".deal-badge{letter-spacing:.02em}",
  ".b-limited{letter-spacing:.08em}",
  ".b-combo{letter-spacing:.06em}",
  ".cur{font-size:max(12px,.8em)}",
  ".social{height:68px}",
  ".social .s-label{top:26px}",
  ".social .s-handle{top:44px}",
  ".social{border-color:transparent}",
].join("");

// The trim line under the news band, drawn as the mockup does (a background layer above --secondary on `.update`).
export const stripCss: Record<SiteTemplateStrip, string> = {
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

// Icons and gradients the page draws in its own cream and wine follow the template's colours (the palette rule of
// site-palette.ts already covers #490F24, #D7AD58, #2D0917 and the tab bubble; these are the rest the mockup recolours).
export const iconRecolorCss = '[fill="#D4AF6A" i]{fill:var(--accent)}[fill="#F8F4EC" i],[fill="#F7F4EB" i]{fill:var(--white)}'
  + '[stroke="#F8F4EC" i],[stroke="#F7F4EB" i]{stroke:var(--white)}[stop-color="#F8F4EC" i]{stop-color:var(--white)}[stroke="#3D1221" i]{stroke:rgb(var(--g-shade))}';

// Font roles. Display: section headings, item and offer names, prices (the template's heading face, `Poppins`). Label:
// buttons (the same face at its own size, `NexTapUi`, or the page's plain body face). Body: everything else.
export const headingSelectors = ".site-hero-name,.site-hero-line,.pop-sb,.pop-md,.flip-price,.hero-title,.offers-head h2,.section-title,span.chip-photo,.section-head h2,.deal-badge,.b-family,.b-limited,.product-price.deal-now,.deal-price b,.sheet-name,.pay-title,.sheet-price,.sheet-total-value,.cart-heading,.cf-merchant,.cf-total strong,.cf-steps-title";
export const capsSelectors = "h2.pop-sb,.site-hero-name,.section-title,.offers-head h2,.sheet-name,.cart-heading,.pay-title";
export const buttonSelectors = ".offer-cta,.flip-cta,.pay-btn,.contacts-btn span,.add-cart,.cart-confirm,.cart-group,.cf-done";
export const smallLabelSelectors = ".footer-action,.sheet-more,.see-more,.chip-text,.ftag,.cart-seg,.cart-seg-ink,.pay span,.social .s-label,.social .s-handle,.hours-row,.qa .qa-label,.b-new,.b-combo,.offer-label,.og-req,.faq-q,.faq-a,.cart-card-title";
export const nameAndPriceSelectors = ".product-name,.offer-title,.cart-name,.cf-name,.sheet-name,.ptxt .text-1,.flip-ptxt .text-1,.flip-head .flip-item,.product-price,.offer-price,.deal-price,.deal-price b,.deal-was,.cart-price,.cart-sum-price,.cart-sum-total,.sheet-price,.sheet-was,.sheet-total-value,.sheet-total-was,.flip-price,.product-price.deal-now";

// The characters the page's English copy uses (the "basic" faces of site/fonts/fonts.css) and the Arabic page's range.
export const basicRange = "U+0000-007E,U+00A0,U+00A9,U+00AE,U+00B7,U+00D7,U+2009-200A,U+2011,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+20AC,U+2122,U+2212";
export const arabicRange = "U+0600-06FF,U+FD3E-FD3F,U+200C-200F,U+0020-007E";
