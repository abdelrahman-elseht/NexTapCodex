// Covers the live editor's one-Publish flow: which request runs when, and the EN/AR message for a failed step.
// Excludes the HTTP routes (integration tests) and the editor UI that calls publishEverything.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "@/apps/shared/api-client";

const mocks = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPost: vi.fn() }));
vi.mock("@/apps/owner/api", () => ({ ownerGet: mocks.ownerGet, ownerPost: mocks.ownerPost, ownerRequestErrorCode: (error: { code?: string }) => error.code ?? "offline", ownerErrorMissingFields: (error: { missing?: string[] }) => error.missing ?? [], OwnerAccessError: class extends Error { constructor(readonly status: number, message: string, readonly code: string) { super(message); } }, OwnerConflictError: class extends Error { constructor(readonly code: string) { super("changed"); } } }));
vi.mock("@/apps/owner/ui", () => ({ asError: (error: unknown) => (error instanceof Error ? error : new Error("Request failed. Try again.")) }));

import { OwnerAccessError } from "@/apps/owner/api";
import { PublishStepError, publishEverything, publishIssueFrom } from "@/apps/owner/screens/live-editor/publish";

const BUSINESS = "business-1";
const PAGE = "page-1";
const READY_DRAFT = { sections: [{ kind: "profile-view", content: { businessName: "Cafe Nile", contact: { phone: "01012345678" } } }] };

/** Answers the draft read (publish readiness) and the catalog read separately; catalog is a value or an error to throw. */
function answerReads(catalog: unknown, draft: unknown = READY_DRAFT) {
  mocks.ownerGet.mockImplementation((_business: string, _page: string, path: string) =>
    path === "/draft" ? Promise.resolve(draft) : catalog instanceof Error ? Promise.reject(catalog) : Promise.resolve(catalog));
}

describe("publishEverything", () => {
  beforeEach(() => {
    mocks.ownerGet.mockReset();
    mocks.ownerPost.mockReset();
  });

  it("stops before the page when the catalog step fails and says nothing was published", async () => {
    answerReads({ revision: 4, publishedRevision: 3, products: [{}] });
    mocks.ownerPost.mockRejectedValueOnce(new ApiRequestError({ code: "catalog_artifact_write_failed", message: "catalog exploded" }, 502));

    const error = await publishEverything(BUSINESS, PAGE, 7).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(PublishStepError);
    expect(error).toMatchObject({ step: "catalog", catalogPublished: false });
    expect(mocks.ownerPost).toHaveBeenCalledTimes(1);
    expect(mocks.ownerPost.mock.calls[0]?.[2]).toBe("/catalog/publish");
    expect(publishIssueFrom(error, "en").message).toBe("Nothing was published. The catalog could not be published. Check the products and try again.");
    expect(publishIssueFrom(error, "ar").message).toBe("لم يُنشر شيء. تعذر نشر الكتالوج. تحقق من المنتجات وحاول مرة أخرى.");
  });

  it("says the catalog was published when the page step fails after it", async () => {
    answerReads({ revision: 4, publishedRevision: 3, products: [{}] });
    mocks.ownerPost.mockResolvedValueOnce({}).mockRejectedValueOnce(new ApiRequestError({ code: "publication_artifact_integrity_failed", message: "Page is not ready." }, 502));

    const error = await publishEverything(BUSINESS, PAGE, 7).catch((reason: unknown) => reason);

    expect(error).toMatchObject({ step: "page", catalogPublished: true });
    expect(mocks.ownerPost.mock.calls.map((call) => call[2])).toEqual(["/catalog/publish", "/publish"]);
    expect(publishIssueFrom(error, "en").message).toBe("The catalog was published, but the page was not. Page is not ready.");
    expect(publishIssueFrom(error, "ar").message).toBe("نُشر الكتالوج، لكن الصفحة لم تُنشر. Page is not ready.");
  });

  it.each([
    ["catalog", [], "We couldn't confirm that it was published; it may have worked. Check your page, or publish again."],
    ["page", [{}], "The catalog was published. We couldn't confirm that it was published; it may have worked. Check your page, or publish again."],
  ])("does not say nothing was published when the server fails without an answer at the %s step", async (step, before, message) => {
    answerReads({ revision: 4, publishedRevision: 3, products: [{}] });
    for (const answer of before) mocks.ownerPost.mockResolvedValueOnce(answer);
    mocks.ownerPost.mockRejectedValueOnce(new ApiRequestError({ code: "internal_error", message: "Something went wrong." }, 500));

    const error = await publishEverything(BUSINESS, PAGE, 7).catch((reason: unknown) => reason);

    expect(error).toMatchObject({ step, sent: true });
    expect(publishIssueFrom(error, "en").message).toBe(message);
    expect(publishIssueFrom(error, "ar").message).toContain("لم نتمكن من التأكد من النشر");
  });

  it("says the connection was lost when the publish request gets no answer", async () => {
    answerReads({ revision: 4, publishedRevision: 4, products: [{}] });
    mocks.ownerPost.mockRejectedValueOnce(new Error("Couldn't reach NexTap."));

    const error = await publishEverything(BUSINESS, PAGE, 7).catch((reason: unknown) => reason);

    expect(publishIssueFrom(error, "en").message).toBe("Couldn't reach NexTap. Check your internet connection. It may have been published, so check your page, or publish again.");
    expect(publishIssueFrom(error, "ar").message).toContain("تعذّر الوصول إلى NexTap");
  });

  it("says the connection was lost, not that the products are wrong, when the catalog cannot be read", async () => {
    answerReads(new Error("Couldn't reach NexTap. Check your internet connection and try again."));

    const error = await publishEverything(BUSINESS, PAGE, 7).catch((reason: unknown) => reason);

    expect(mocks.ownerPost).not.toHaveBeenCalled();
    expect(publishIssueFrom(error, "en").message).toBe("Nothing was published. Couldn't reach NexTap. Check your internet connection and try again.");
  });

  it("keeps the products message when the catalog itself is refused", async () => {
    answerReads(new ApiRequestError({ code: "catalog_invalid", message: "Bad catalog." }, 422));

    const error = await publishEverything(BUSINESS, PAGE, 7).catch((reason: unknown) => reason);

    expect(publishIssueFrom(error, "en").message).toBe("Nothing was published. The catalog could not be published. Check the products and try again.");
  });

  it("publishes only the page when the catalog draft is already published", async () => {
    answerReads({ revision: 4, publishedRevision: 4, products: [{}] });
    mocks.ownerPost.mockResolvedValue({});

    await publishEverything(BUSINESS, PAGE, 7);

    expect(mocks.ownerPost.mock.calls.map((call) => call[2])).toEqual(["/publish"]);
  });

  it("skips the catalog for a plan without one and publishes the page", async () => {
    answerReads(new ApiRequestError({ code: "catalog_not_entitled", message: "Not included." }, 403));
    mocks.ownerPost.mockResolvedValue({});

    await publishEverything(BUSINESS, PAGE, 7);

    expect(mocks.ownerPost.mock.calls.map((call) => call[2])).toEqual(["/publish"]);
  });
  it("skips an empty catalog and a translated entitlement denial", async () => {
    answerReads({ revision: 1, publishedRevision: 0, products: [] });
    mocks.ownerPost.mockResolvedValue({});
    await publishEverything(BUSINESS, PAGE, 7);
    answerReads(new OwnerAccessError(403, "Denied", "catalog_not_entitled"));
    await publishEverything(BUSINESS, PAGE, 7);
    expect(mocks.ownerPost.mock.calls.map((call) => call[2])).toEqual(["/publish", "/publish"]);
  });

  it.each([
    ["no phone or WhatsApp", { businessName: "Cafe Nile", contact: { phone: "", whatsapp: " " } }, ["contact-actions"], "Before you publish, add a mobile or WhatsApp number.", "قبل النشر، أضف رقم محمول أو واتساب."],
    ["no business name", { businessName: " ", contact: { whatsapp: "01012345678" } }, ["profile-hero"], "Your page is not ready to publish yet.", "صفحتك ليست جاهزة للنشر بعد."],
  ])("publishes nothing when the page has %s, so the catalog is not published first", async (_label, content, sections, english, arabic) => {
    answerReads({ revision: 4, publishedRevision: 3, products: [{}] }, { sections: [{ kind: "profile-view", content }] });

    const error = await publishEverything(BUSINESS, PAGE, 7).catch((reason: unknown) => reason);

    expect(mocks.ownerPost).not.toHaveBeenCalled();
    const issue = publishIssueFrom(error, "en");
    expect(issue.missingSections).toEqual(sections);
    expect(issue.message.startsWith(english)).toBe(true);
    expect(publishIssueFrom(error, "ar").message.startsWith(arabic)).toBe(true);
  });

  it("leaves the check to the Worker when the draft cannot be read", async () => {
    answerReads({ revision: 4, publishedRevision: 4, products: [{}] }, undefined);
    mocks.ownerGet.mockImplementationOnce(() => Promise.reject(new Error("offline")));
    mocks.ownerPost.mockResolvedValue({});

    await publishEverything(BUSINESS, PAGE, 7);

    expect(mocks.ownerPost.mock.calls.map((call) => call[2])).toEqual(["/publish"]);
  });

  it("maps profile validation section IDs to actionable sections", () => {
    expect(publishIssueFrom({ code: "profile_view_invalid", missing: ["profile-hero", "contact-actions"] }, "en").missingSections).toEqual(["profile-hero", "contact-actions"]);
    expect(publishIssueFrom({ code: "profile_view_invalid" }, "en").message).not.toContain("listed below");
  });

});
