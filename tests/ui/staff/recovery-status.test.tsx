import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RecoveryStatus } from "@/apps/staff/features/screens";

describe("staff recovery status", () => {
  it("explains an empty recovery queue and offers a status refresh", () => {
    const html = renderToStaticMarkup(<RecoveryStatus
      data={{ publicationCandidates: [], publications: [], pendingCatalogRepairs: [] }}
      locale="en"
      onRefresh={vi.fn()}
    />);

    expect(html).toContain("No recovery items need attention");
    expect(html).toContain("Refresh recovery status");
    expect(html).toContain('type="button"');
  });

  it("treats verified publications as history, not items needing attention", () => {
    const html = renderToStaticMarkup(<RecoveryStatus
      data={{ publicationCandidates: [], publications: [{ publicationId: "publication-1" }], pendingCatalogRepairs: [] }}
      locale="en"
      onRefresh={vi.fn()}
    />);

    expect(html).toContain("No recovery items need attention");
    expect(html).toContain("publication-1");
  });

  it("keeps recovery details visible when there are records", () => {
    const html = renderToStaticMarkup(<RecoveryStatus
      data={{ publicationCandidates: [{ candidateId: "candidate-1" }], publications: [], pendingCatalogRepairs: [] }}
      locale="en"
      onRefresh={vi.fn()}
    />);

    expect(html).toContain("candidate-1");
    expect(html).toContain("This view is read-only.");
    expect(html).not.toMatch(/\{\s*&quot;|candidateId/);
    expect(html).not.toContain("No recovery items need attention");
  });
});
