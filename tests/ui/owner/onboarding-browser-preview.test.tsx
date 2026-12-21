// Covers the setup preview drawn in the owner's browser: a frame given a drawing shows it in place (no Worker load), falls back to the
// Worker's preview when the drawing is not there, and the context is read again only for a photo it has never been asked about.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { LANGUAGE_HASH, needsNewContext } from "@/apps/owner/screens/onboarding/browser-preview";
import { pageSrc, SiteFrame } from "@/apps/owner/screens/onboarding/site-frame";
import type { PreviewContext } from "@/workers/phase1-foundation/src/domain/preview-page";

const target = { businessId: "b1", pageId: "p1" };
const context = (media: string[]) => ({ media: Object.fromEntries(media.map((id) => [id, {}])) }) as unknown as PreviewContext;
const withLogo = normalizeProfileModel({ businessName: "Griffin", logo: { src: "", alt: "logo", mediaAssetId: "logo-1" } }, "ltr");

describe("setup preview drawn in the browser", () => {
  it("shows the drawn page in place of the Worker's preview", () => {
    const html = renderToStaticMarkup(<SiteFrame src={pageSrc(target, { nonce: 1 })} draw={() => "<p>drawn here</p>"} title="Preview" loadingLabel="Loading" />);
    expect(html).toContain('data-drawn="browser"');
    expect(html).toContain("srcDoc=\"&lt;p&gt;drawn here&lt;/p&gt;\"");
    expect(html).not.toContain("/preview?");
  });

  it("loads the Worker's preview when there is no drawing, or the drawing fails", () => {
    for (const draw of [null, () => null]) {
      const html = renderToStaticMarkup(<SiteFrame src={pageSrc(target, { nonce: 1, lang: "ar" })} draw={draw} title="Preview" loadingLabel="Loading" />);
      expect(html).toContain('data-drawn="worker"');
      expect(html).toContain("lang=ar");
    }
  });

  it("reads the context again for a new photo, but never twice for the same one", () => {
    expect(needsNewContext(withLogo, context(["logo-1"]))).toBe(false);
    expect(needsNewContext(withLogo, context([]))).toBe(true);
    expect(needsNewContext(withLogo, context([]), new Set(["logo-1"]))).toBe(false);
  });

  it("keeps the language switch inside the drawn page", () => {
    expect(LANGUAGE_HASH.startsWith("#")).toBe(true);
  });
});
