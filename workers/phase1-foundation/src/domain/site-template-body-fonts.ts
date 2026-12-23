// Owns the four body font families the guest site templates pair with their heading font (rubik, plex, alexandria, readex):
// their size-adjust and ascent/descent metrics for Latin and Arabic and their content-hashed 400 and 600 files, copied from
// docs/mockups/guest-templates/data/body-fonts.json. Each template names its family in `body` (site-templates.ts); rendering is in profile-ui/site/site-template.ts.
export type SiteTemplateBody = "rubik" | "plex" | "alexandria" | "readex";
export interface SiteTemplateBodyFont { latin: { sizeAdjust: number; ascent: number; descent: number; files: { 400: string; 600: string } }; arabic: { sizeAdjust: number; ascent: number; descent: number; files: { 400: string; 600: string } }; }
export const siteTemplateBodyFonts: Record<SiteTemplateBody, SiteTemplateBodyFont> = {
  rubik: {
    latin: { sizeAdjust: 1.029, ascent: 104.0, descent: 28.3, files: { 400: "body-rubik-400.dcb67c644c153883.woff2", 600: "body-rubik-600.c60f3c62f99fa510.woff2" } },
    arabic: { sizeAdjust: 1.08, ascent: 62.9, descent: 29.7, files: { 400: "body-rubik-ar-400.f5f257ae456ef5ad.woff2", 600: "body-rubik-ar-600.a8451db0b6757837.woff2" } },
  },
  plex: {
    latin: { sizeAdjust: 1.037, ascent: 103.3, descent: 28.0, files: { 400: "body-plex-400.5f87c4b7308c9e54.woff2", 600: "body-plex-600.ce009036fa03c215.woff2" } },
    arabic: { sizeAdjust: 1.012, ascent: 69.9, descent: 28.9, files: { 400: "body-plex-ar-400.0b86eab60de7ecef.woff2", 600: "body-plex-ar-600.9588ef1ac320f5e3.woff2" } },
  },
  alexandria: {
    latin: { sizeAdjust: 1.008, ascent: 105.8, descent: 29.3, files: { 400: "body-alexandria-400.6d7634ba134e03a6.woff2", 600: "body-alexandria-600.eec50cf22b7abec0.woff2" } },
    arabic: { sizeAdjust: 0.915, ascent: 71.3, descent: 37.9, files: { 400: "body-alexandria-ar-400.6e11b6a35771e3cc.woff2", 600: "body-alexandria-ar-600.dbf13ffb18aa1d86.woff2" } },
  },
  readex: {
    latin: { sizeAdjust: 1.019, ascent: 104.9, descent: 28.8, files: { 400: "body-readex-400.1ca4791e895df6a4.woff2", 600: "body-readex-600.f1dca377ba9d31e0.woff2" } },
    arabic: { sizeAdjust: 0.93, ascent: 70.5, descent: 37.0, files: { 400: "body-readex-ar-400.1570d098436035bf.woff2", 600: "body-readex-ar-600.54cda11920f2027f.woff2" } },
  },
};
