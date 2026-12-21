// Owns rendering a publication's HTML: the page in its own language and, when the owner turned on the language switch,
// the same page in the other language, each with its content-hashed site files; plus that second page's manifest entries
// and R2 writes. The page is written at b/<slug>, the other language at b/<slug>/<language>, each linking to the other.
// Off: one page, as before, with no switch and no second-language text. The page at b/<slug> is in the language the owner
// chose for guests (guestFirstProfile), which may be the other one from the language the page's text was written in.
// Excludes the rest of a publish (publication.ts) and keeping b/<slug>/<language> in step with the live publication
// (public-static-host.ts). Second-language text and its rules: profile-translations.ts.
import type { Fetcher, R2Bucket } from "@cloudflare/workers-types";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { sha256Hex } from "./digests";
import { DomainError } from "./errors";
import { withoutBlankServices } from "./profile-language-bound";
import { guestLanguageOf, languageSwitchOn, otherLanguage, rebasedProfile, translatedProfile, withoutTranslations, type PageLanguage } from "./profile-translations";
import { writeAndVerify } from "./publication-media/derivatives";
import { assetsSource, fingerprintSitePage, storeSiteAssets, type SiteAssetFile } from "./publication-site-assets";
import { staticPageKey } from "./public-static-host";
import { staticLanguagePageKey } from "./public-static-language";

export type RenderedPage = { files: SiteAssetFile[]; bytes: Uint8Array<ArrayBuffer>; sha256: string };
export type LanguagePage = RenderedPage & { language: PageLanguage; key: string };
type ManifestArtifact = { key: string; contentType: string; byteLength: number; sha256: string };

export interface PageRenderInput {
  slug: string;
  profile: BusinessProfileViewModel;
  manifestPrefix: string;
  /** The page's public address, or null when the origin is not set (the page then carries no og:url). */
  pageUrl: string | null;
  assets: Fetcher | undefined;
  /** The template's render with this publish's options; only the model and address differ between the two pages. */
  render: (model: BusinessProfileViewModel, pageUrl: string | null) => string;
}

/** The profile in the language guests see (first): the owner's Arabic, English or first-of-both choice. */
export function guestFirstProfile<T extends { language: PageLanguage; direction: "ltr" | "rtl"; guestLanguage?: unknown }>(profile: T): T {
  return rebasedProfile(profile, guestLanguageOf(profile));
}

async function renderOne(input: PageRenderInput, model: BusinessProfileViewModel, pageUrl: string | null): Promise<RenderedPage> {
  let html: string;
  try {
    html = input.render(model, pageUrl);
  } catch {
    // loadProfile only checks the stored shape; a profile the template cannot render is invalid input, not a server fault.
    throw new DomainError("profile_view_invalid", 422);
  }
  // The page names its site CSS, JS and fonts by content hash; those files are kept in R2 next to the page (never
  // overwritten), so this version keeps loading exactly these files offline and after later deploys.
  const assets = await fingerprintSitePage(html, assetsSource(input.assets));
  const bytes = new TextEncoder().encode(assets.html) as Uint8Array<ArrayBuffer>;
  return { files: assets.files, bytes, sha256: await sha256Hex(bytes) };
}

/** The page, and the other-language page when the switch is on. Neither carries the draft's `i18n` blocks. */
export async function renderPublicationPages(input: PageRenderInput): Promise<{ primary: RenderedPage; second: LanguagePage | null }> {
  const secondLanguage = languageSwitchOn(input.profile) ? otherLanguage(input.profile.language) : null;
  // cards that hold only the other language's text (a page rebased on the guests' language) are left off this view
  const primaryModel = withoutBlankServices(withoutTranslations(input.profile));
  if (secondLanguage) primaryModel.languageSwitchHref = `/${staticLanguagePageKey(input.slug, secondLanguage)}#lang`;
  const primary = await renderOne(input, primaryModel, input.pageUrl);
  if (!secondLanguage) return { primary, second: null };
  const model = translatedProfile(input.profile, secondLanguage);
  model.languageSwitchHref = `/${staticPageKey(input.slug)}#lang`;
  const rendered = await renderOne(input, model, input.pageUrl ? `${input.pageUrl}/${secondLanguage}` : null);
  return { primary, second: { ...rendered, language: secondLanguage, key: `${input.manifestPrefix}/${secondLanguage}/${rendered.sha256}.html` } };
}

/** The second page's manifest artifacts (its HTML and any site files the first page does not already list) and its entry. */
export function languagePageManifest(primaryFiles: SiteAssetFile[], second: LanguagePage | null): {
  artifacts: ManifestArtifact[];
  languagePage: { language: PageLanguage; key: string; byteLength: number; sha256: string } | null;
} {
  if (!second) return { artifacts: [], languagePage: null };
  const extraFiles = second.files.filter((file) => !primaryFiles.some((own) => own.key === file.key));
  return {
    artifacts: [
      { key: second.key, contentType: "text/html; charset=utf-8", byteLength: second.bytes.byteLength, sha256: second.sha256 },
      ...extraFiles.map((file) => ({ key: file.key, contentType: file.contentType, byteLength: file.bytes.byteLength, sha256: file.sha256 })),
    ],
    languagePage: { language: second.language, key: second.key, byteLength: second.bytes.byteLength, sha256: second.sha256 },
  };
}

/** Writes the second page and its site files, verified, before the manifest that names them. */
export async function storeLanguagePage(bucket: R2Bucket, second: LanguagePage | null): Promise<void> {
  if (!second) return;
  await storeSiteAssets(bucket, second.files);
  await writeAndVerify(bucket, second.key, second.bytes, second.sha256, "text/html; charset=utf-8");
}
