// Covers the staff Overview cue that a page has draft edits that are not published yet. Excludes the Worker comparison
// (tests/integration/phase2-contracts/staff/staff-routes.test.ts).
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/apps/shared/locale";
import { BusinessWorkspace } from "@/apps/staff/features/screens/workspace-overview";
import { unpublishedChangesLabel } from "@/apps/staff/features/staff-wording";

const page = (pageId: string, title: string, hasUnpublishedChanges: boolean) => ({ pageId, parentPageId: null, pageKind: "main", title, slug: pageId, templateId: "profile-default",
  availabilityState: "available", draftRevision: 2, revision: 1, archivedAt: null, publicationVersion: 1, updatedAt: "2026-12-16T08:00:00.000Z", activeScheduleCount: 0,
  publishedPublicationId: "pub-1", hasUnpublishedChanges });
const overview = (pages: ReturnType<typeof page>[]) => ({ business: { businessId: "biz", name: "Sample", status: "active", planTier: "T1", revision: 1, updatedAt: "2026-12-16T08:00:00.000Z" },
  pages, recentActivity: [{ id: "a1", actorId: "staff", operation: "publication.activate", entityType: "publication", entityId: "p", outcome: "succeeded", createdAt: "2026-12-16T08:47:00.000Z" }], cardsByState: [] });

let current = overview([]);
vi.mock("@/apps/staff/features/staff-state", async (original) => ({
  ...(await original<typeof import("@/apps/staff/features/staff-state")>()),
  useRequest: () => ({ state: { status: "success", data: current }, reload: vi.fn() }),
}));

function render(locale: "en" | "ar" = "en") {
  return renderToStaticMarkup(<LocaleProvider locale={locale}><MemoryRouter initialEntries={["/business/biz"]}><Routes><Route path="/business/:businessId" element={<BusinessWorkspace />} /></Routes></MemoryRouter></LocaleProvider>);
}

describe("staff overview unpublished changes cue", () => {
  it("leaves the settings to the Settings screen and links to it", () => {
    current = overview([page("main", "Main Page", false)]);
    const html = render();
    expect(html).toContain('href="/business/biz/settings"');
    expect(html).not.toContain("Danger zone");
  });

  it("names the pages whose draft is ahead, next to the Page published activity line", () => {
    current = overview([page("main", "Main Page", true), page("branch", "Branch One", false)]);
    const html = render();
    expect(html).toContain("Page published");
    expect(html).toContain('data-testid="staff-unpublished-changes"');
    expect(html).toContain("Unpublished changes");
    expect(html).toMatch(/<bdi>Main Page<\/bdi>/);
    expect(html.match(/Unpublished changes/g)).toHaveLength(2);
  });

  it("shows nothing when every page matches its published page", () => {
    current = overview([page("main", "Main Page", false)]);
    expect(render()).not.toContain("Unpublished changes");
  });

  it("shows the Arabic wording on the Arabic screen", () => {
    current = overview([page("main", "Main Page", true)]);
    expect(unpublishedChangesLabel("ar")).toBe("تغييرات غير منشورة");
    expect(render("ar")).toContain("تغييرات غير منشورة");
  });
});
