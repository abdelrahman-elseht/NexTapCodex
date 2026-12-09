// Covers the live editor's one-Publish flow: which request runs when, and the EN/AR message for a failed step.
// Excludes the HTTP routes (integration tests) and the editor UI that calls publishEverything.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "@/apps/shared/api-client";

const mocks = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPost: vi.fn() }));
vi.mock("@/apps/owner/api", () => ({ ownerGet: mocks.ownerGet, ownerPost: mocks.ownerPost, ownerErrorMissingFields: (error: { missing?: string[] }) => error.missing ?? [], OwnerAccessError: class extends Error { constructor(readonly status: number, message: string, readonly code: string) { super(message); } } }));
vi.mock("@/apps/owner/ui", () => ({ asError: (error: unknown) => (error instanceof Error ? error : new Error("Request failed. Try again.")) }));

import { OwnerAccessError } from "@/apps/owner/api";
import { PublishStepError, publishEverything, publishIssueFrom } from "@/apps/owner/screens/live-editor/publish";

const BUSINESS = "business-1";
const PAGE = "page-1";

describe("publishEverything", () => {
  beforeEach(() => {
    mocks.ownerGet.mockReset();
    mocks.ownerPost.mockReset();
  });

  it("stops before the page when the catalog step fails and says nothing was published", async () => {
    mocks.ownerGet.mockResolvedValue({ revision: 4, publishedRevision: 3, products: [{}] });
    mocks.ownerPost.mockRejectedValueOnce(new Error("catalog exploded"));

    const error = await publishEverything(BUSINESS, PAGE, 7).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(PublishStepError);
    expect(error).toMatchObject({ step: "catalog", catalogPublished: false });
    expect(mocks.ownerPost).toHaveBeenCalledTimes(1);
    expect(mocks.ownerPost.mock.calls[0]?.[2]).toBe("/catalog/publish");
    expect(publishIssueFrom(error, "en").message).toBe("Nothing was published. The catalog could not be published. Check the products and try again.");
    expect(publishIssueFrom(error, "ar").message).toBe("لم يُنشر شيء. تعذر نشر الكتالوج. تحقق من المنتجات وحاول مرة أخرى.");
  });

  it("says the catalog was published when the page step fails after it", async () => {
    mocks.ownerGet.mockResolvedValue({ revision: 4, publishedRevision: 3, products: [{}] });
    mocks.ownerPost.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("Page is not ready."));

    const error = await publishEverything(BUSINESS, PAGE, 7).catch((reason: unknown) => reason);

    expect(error).toMatchObject({ step: "page", catalogPublished: true });
    expect(mocks.ownerPost.mock.calls.map((call) => call[2])).toEqual(["/catalog/publish", "/publish"]);
    expect(publishIssueFrom(error, "en").message).toBe("The catalog was published, but the page was not. Page is not ready.");
    expect(publishIssueFrom(error, "ar").message).toBe("نُشر الكتالوج، لكن الصفحة لم تُنشر. Page is not ready.");
  });

  it("publishes only the page when the catalog draft is already published", async () => {
    mocks.ownerGet.mockResolvedValue({ revision: 4, publishedRevision: 4, products: [{}] });
    mocks.ownerPost.mockResolvedValue({});

    await publishEverything(BUSINESS, PAGE, 7);

    expect(mocks.ownerPost.mock.calls.map((call) => call[2])).toEqual(["/publish"]);
  });

  it("skips the catalog for a plan without one and publishes the page", async () => {
    mocks.ownerGet.mockRejectedValue(new ApiRequestError({ code: "catalog_not_entitled", message: "Not included." }, 403));
    mocks.ownerPost.mockResolvedValue({});

    await publishEverything(BUSINESS, PAGE, 7);

    expect(mocks.ownerPost.mock.calls.map((call) => call[2])).toEqual(["/publish"]);
  });
  it("skips an empty catalog and a translated entitlement denial", async () => {
    mocks.ownerGet.mockResolvedValueOnce({ revision: 1, publishedRevision: 0, products: [] }).mockRejectedValueOnce(new OwnerAccessError(403, "Denied", "catalog_not_entitled"));
    mocks.ownerPost.mockResolvedValue({});
    await publishEverything(BUSINESS, PAGE, 7);
    await publishEverything(BUSINESS, PAGE, 7);
    expect(mocks.ownerPost.mock.calls.map((call) => call[2])).toEqual(["/publish", "/publish"]);
  });

  it("maps profile validation section IDs to actionable sections", () => {
    expect(publishIssueFrom({ code: "profile_view_invalid", missing: ["profile-hero", "contact-actions"] }, "en").missingSections).toEqual(["profile-hero", "contact-actions"]);
    expect(publishIssueFrom({ code: "profile_view_invalid" }, "en").message).not.toContain("listed below");
  });

});
