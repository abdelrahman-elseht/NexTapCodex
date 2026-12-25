import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/apps/shared/locale";
import { deliveryMessage, invitationDetail, invitationState } from "@/apps/staff/features/screens/operations/invitations";
import { AsyncRegion, StaffErrorState } from "@/apps/staff/features/staff-state";

const now = new Date("2026-12-13T12:00:00.000Z");
const invitation = { invitationId: "inv-1", invitedEmailKey: "owner@example.test", expiresAt: "2026-12-20T12:00:00.000Z", redeemedAt: null, revokedAt: null };

describe("owner invitation states", () => {
  it("tells waiting, expired, cancelled and accepted invitations apart", () => {
    expect(invitationState(invitation, now)).toBe("pending");
    expect(invitationState({ ...invitation, expiresAt: "2026-12-13T11:59:59.000Z" }, now)).toBe("expired");
    expect(invitationState({ ...invitation, revokedAt: "2026-12-12T00:00:00.000Z" }, now)).toBe("cancelled");
    expect(invitationState({ ...invitation, redeemedAt: "2026-12-12T00:00:00.000Z", revokedAt: "2026-12-12T01:00:00.000Z" }, now)).toBe("accepted");
  });

  it("says what to do next for an expired invitation and a failed email", () => {
    expect(invitationDetail({ ...invitation, expiresAt: "2026-12-01T12:00:00.000Z" }, "expired", "en")).toContain("Send a new invitation to the same email.");
    expect(deliveryMessage("sent", "en")).toEqual({ text: "Invitation sent.", error: false });
    expect(deliveryMessage("sent", "en", true).text).toBe("Invitation sent again. The old link no longer works.");
    expect(deliveryMessage("failed", "ar")).toMatchObject({ error: true, text: expect.stringContaining("إرسال مرة أخرى") });
  });
});

describe("staff loading and error states", () => {
  it("shows the retry and request id in Arabic", () => {
    const html = renderToStaticMarkup(<StaffErrorState locale="ar" onRetry={vi.fn()} error={{ code: "network_error", message: "تعذر الوصول", requestId: "req-9" }} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("رقم الطلب");
    expect(html).toContain("req-9");
    expect(html).toContain("إعادة المحاولة");
  });

  it("labels the loading skeleton in the staff language", () => {
    const html = renderToStaticMarkup(<LocaleProvider locale="ar"><AsyncRegion state={{ status: "loading" }} empty={null}>{() => null}</AsyncRegion></LocaleProvider>);
    expect(html).toContain('aria-label="جارٍ التحميل"');
  });
});
