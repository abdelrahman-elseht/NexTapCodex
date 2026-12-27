// Covers what the owner sees while and after publishing: the busy button, the second tap, the slow line, and the true words
// for each way a publish can end. Excludes the Worker's answer itself (tests/integration/phase1-owner-catalog-publish.test.ts)
// and the page editor's failure sentences (tests/unit/owner-publish-steps.test.ts).
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OwnerAccessError, OwnerConflictError } from "@/apps/owner/api";
import { createSingleRun, publishUnconfirmed, PublishingLabel, SLOW_PUBLISH_MS, whenSlow } from "@/apps/owner/publish-feedback";
import { catalogPublishOutcome, CatalogPublishStatus, type CatalogPublishOutcome } from "@/apps/owner/screens/catalog/publish-status";
import { ConfirmBody } from "@/apps/owner/screens/onboarding/confirm-sheet";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { publishSheet } from "@/apps/owner/screens/onboarding/sheets";
import { PagePublishBar, type PublishBarProps } from "@/apps/owner/screens/live-editor/home/publish-bar";
import { ApiRequestError } from "@/apps/shared/api-client";

const status = (outcome: CatalogPublishOutcome | null, locale: "en" | "ar" = "en", more: { publishing?: boolean; newerChanges?: boolean } = {}) => renderToStaticMarkup(
  <MemoryRouter><CatalogPublishStatus businessId="b1" pageId="p1" locale={locale} publishing={more.publishing ?? false} outcome={outcome} newerChanges={more.newerChanges ?? false} /></MemoryRouter>,
);
const answered = (answer: Parameters<typeof catalogPublishOutcome>[0] extends () => Promise<infer A> ? A : never) => catalogPublishOutcome(async () => answer, "sent");
const refused = (error: Error) => catalogPublishOutcome(async () => { throw error; }, "sent");

afterEach(() => vi.useRealTimers());

describe("while publishing", () => {
  it("shows a spinner and the word on the button, in both languages", () => {
    expect(renderToStaticMarkup(<PublishingLabel locale="en" />)).toMatch(/animate-spin.*Publishing…/);
    expect(renderToStaticMarkup(<PublishingLabel locale="ar" />)).toContain("جارٍ النشر…");
  });

  it("sends nothing for a second tap while the first is running, and takes a tap again after it ends or fails", async () => {
    const once = createSingleRun();
    let finish = () => {};
    const send = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const first = once(send);
    await expect(once(send)).resolves.toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    finish();
    await expect(first).resolves.toBe(true);
    await expect(once(async () => { throw new Error("no"); })).rejects.toThrow("no");
    await expect(once(async () => undefined)).resolves.toBe(true);
  });

  it("adds the still-publishing line after 8 seconds, not before, and not once it has ended", () => {
    vi.useFakeTimers();
    const slow = vi.fn();
    whenSlow(slow);
    const ended = vi.fn();
    whenSlow(ended)();
    vi.advanceTimersByTime(SLOW_PUBLISH_MS - 1);
    expect(slow).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(slow).toHaveBeenCalledTimes(1);
    expect(ended).not.toHaveBeenCalled();
    expect(SLOW_PUBLISH_MS).toBe(8000);
  });

  it("is announced from a live region that is in the page before anything happens", () => {
    expect(status(null)).toContain('aria-live="polite"');
    expect(status(null, "en", { publishing: true })).toContain("Publishing…");
  });

  it("disables the page editor's button and says Publishing…", () => {
    const none = () => undefined;
    const props: PublishBarProps = { locale: "en", status: "saved", waiting: true, neverPublished: false, savedSection: null, publishing: true, slow: false,
      publishState: "publishing", issue: null, notice: "", conflict: false, liveUrl: null, onPublish: none, onOpen: none, onKeepMine: none, onTakeLatest: none, onDismiss: none };
    const html = renderToStaticMarkup(<PagePublishBar {...props} />);
    const button = html.match(/<button[^>]*data-help="pages.publish"[^>]*>/)?.[0];
    expect(button).toContain('disabled=""');
    expect(button).toContain('aria-busy="true"');
    expect(html).toContain("Publishing…");
  });

  it("shows it inside the setup wizard's publish sheet too, with Cancel off", () => {
    const on = { review: () => undefined, without: () => undefined, publish: () => undefined, cancel: () => undefined };
    for (const reds of [0, 2]) {
      const sheet = publishSheet(copyFor("en"), { reds, url: "x", busy: true }, on);
      expect(sheet.actions.filter((action) => action.busy).map((action) => action.label)).toEqual(["Publishing…"]);
      expect(sheet.actions.every((action) => action.disabled)).toBe(true);
      expect(renderToStaticMarkup(<ConfirmBody {...sheet} />)).toContain("animate-spin");
    }
    expect(publishSheet(copyFor("ar"), { reds: 0, url: "x", busy: true }, on).slowText).toBe("لا يزال النشر جاريًا. اترك هذه الشاشة مفتوحة.");
  });
});

describe("when the products publish ends", () => {
  it("says customers see it now, with a link to the live page", async () => {
    const outcome = await answered({ guestPage: "live", publicUrl: "https://nextap.example/b/cafe" });
    expect(status(outcome)).toContain("Published. Your customers see it now.");
    expect(status(outcome, "ar")).toContain("تم النشر. يراه عملاؤك الآن.");
    expect(status(outcome)).toMatch(/href="https:\/\/nextap\.example\/b\/cafe" target="_blank"[^>]*>Open the live page/);
    expect(status(outcome)).not.toContain("not included");
  });

  it("says when changes on the screen were left out", async () => {
    const outcome = await answered({ guestPage: "live", publicUrl: null });
    expect(status(outcome, "en", { newerChanges: true })).toContain("Your newest changes are not included. Save them, then publish again.");
    expect(status(outcome, "ar", { newerChanges: true })).toContain("آخر تعديلاتك غير مضمَّنة.");
    expect(status(outcome)).not.toContain("href=");
  });

  it("says guests see nothing yet on a page never published, and links to the page editor", async () => {
    const html = status(await answered({ guestPage: "not_published", publicUrl: null }));
    expect(html).toContain("until you publish the page.");
    expect(html).toMatch(/href="\/owner\/businesses\/b1\/pages\/p1\/pages"[^>]*>Publish your page/);
    expect(html).not.toContain("see it now");
  });

  it("does not say now when the guest copies are written late, or when the answer does not say", async () => {
    for (const answer of [{ guestPage: "delayed" as const }, {}]) {
      const html = status(await answered(answer));
      expect(html).toContain("Published. Your customers may see it in a few minutes.");
      expect(html).not.toContain("see it now");
    }
  });

  it("says it was not published when the Worker refuses, with the reason", async () => {
    const outcome = await refused(new ApiRequestError({ code: "catalog_artifact_write_failed", message: "Something went wrong. Try again." }, 502));
    expect(status(outcome)).toContain("Not published. Something went wrong. Try again. Customers see no change, and your saved products are safe.");
    expect(status(outcome, "ar")).toContain("لم يتم النشر.");
    expect((await refused(new OwnerConflictError("revision_conflict"))).kind).toBe("failed");
  });

  it("does not say it failed when the connection drops", async () => {
    const outcome = await refused(new Error("Couldn't reach NexTap."));
    expect(outcome.kind).toBe("unconfirmed");
    const html = status(outcome);
    expect(html).toContain("Couldn&#x27;t reach NexTap. Check your internet connection. It may have been published");
    expect(html).not.toContain("Not published");
    expect(html).toContain('href="/owner/businesses/b1/pages/p1/share"');
    expect(status(outcome, "ar")).toContain("تعذّر الوصول إلى NexTap");
    // A server failure with no named answer is not a lost connection.
    expect(status(await refused(new ApiRequestError({ code: "internal_error", message: "x" }, 500)))).toContain("may have worked. Check your page, or publish again.");
  });

  it("counts an answer the Worker did not name as unconfirmed, and a refusal as not", () => {
    expect(publishUnconfirmed(new ApiRequestError({ code: "request_failed", message: "x" }, 524))).toBe(true);
    expect(publishUnconfirmed(new ApiRequestError({ code: "internal_error", message: "x" }, 500))).toBe(true);
    expect(publishUnconfirmed(new ApiRequestError({ code: "invalid_request", message: "x" }, 400))).toBe(false);
    expect(publishUnconfirmed(new OwnerAccessError(403, "x"))).toBe(false);
  });
});
