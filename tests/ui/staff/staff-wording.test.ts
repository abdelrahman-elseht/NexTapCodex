import { describe, expect, it } from "vitest";
import { activityLine, auditActionLabel, auditActorLabel, auditEntityLabel, businessStatusLabel, mediaEmptyState, overviewFacts, photoChoiceLabel, planTierLabel, republishNote, schedulesCountLabel } from "@/apps/staff/features/staff-wording";
import { scheduleKindLabel, scheduleStateLabel, scheduleSummaryLines } from "@/apps/staff/features/screens/operations/schedule-summary";

const record = { kind: "weekly_hours" as const, state: "active" as const, draft: null as unknown, startsAtUtc: null, endsAtUtc: null, cancelledAt: null };

describe("staff plain wording", () => {
  it("names plan tiers one way everywhere", () => {
    expect(planTierLabel("T3", "en")).toBe("Tier 3");
    expect(planTierLabel(3, "en")).toBe("Tier 3");
    expect(planTierLabel("T2", "ar")).toBe("الباقة 2");
    expect(planTierLabel(null, "en")).toBe("Not set");
  });

  it("counts schedules with the right plural", () => {
    expect(schedulesCountLabel(1, "en")).toBe("1 schedule");
    expect(schedulesCountLabel(3, "en")).toBe("3 schedules");
    expect(schedulesCountLabel(1, "ar")).not.toMatch(/\d schedules/);
  });

  it("turns audit codes into words and hides ids", () => {
    expect(auditActionLabel("publication.activate", "en")).not.toContain(".");
    expect(auditActionLabel("some.new_code", "en")).toBe("Some new code");
    expect(auditActorLabel("1f0c3e4a-9b1d-4e7a-8f00-0123456789ab", "en")).toBe("Signed-in user");
    expect(auditActorLabel("staff@example.com", "en")).toBe("staff@example.com");
    const line = activityLine({ operation: "schedule.cancel", entityType: "schedule", outcome: "succeeded" }, "en");
    expect(`${line.action} ${line.detail}`).not.toMatch(/[._]/);
  });

  it("names what changed when a write was recorded under its request id", () => {
    const id = "5f3e5fda-b9ee-4aad-a06e-53d32e3e7ff6";
    expect(auditActionLabel(id, "en", "business_page")).toBe("Page changed");
    expect(auditActionLabel(id, "ar", "business_page")).toBe("تغيير: الصفحة");
    expect(activityLine({ operation: id, entityType: "something_new", outcome: "succeeded" }, "en").action).toBe("Change");
  });

  it("labels plan tier automatic republishing in both languages", () => {
    expect(auditActionLabel("publication.plan_tier_republish", "en")).toBe("Page republished for the plan change");
    expect(auditActionLabel("publication.plan_tier_republish", "ar")).toBe("أُعيد نشر الصفحة بسبب تغيير الخطة");
  });

  it("translates business statuses", () => {
    expect(businessStatusLabel("active", "ar")).toBe("نشط");
    expect(businessStatusLabel("archived", "ar")).toBe("مؤرشف");
  });

  it("never shows English words for activity in Arabic", () => {
    for (const code of ["wifi_lead.search", "wifi_lead_access", "schedule.save", "some.unknown_code"]) expect(auditActionLabel(code, "ar")).not.toMatch(/[A-Za-z]/);
    for (const code of ["page_schedule", "wifi_lead_access", "unknown_entity"]) expect(auditEntityLabel(code, "ar")).not.toMatch(/[A-Za-z]/);
    expect(auditActionLabel("schedule.save", "en")).toBe("Schedule saved");
    expect(auditEntityLabel("page_schedule", "en")).toBe("Schedule");
  });

  it("names a logo or cover choice by page, size and date, never by id", () => {
    const label = photoChoiceLabel({ pageTitle: "Main menu", width: 800, height: 600, createdAt: "2026-12-01T10:00:00Z" }, "en", () => "Dec 1");
    expect(label).toBe("Main menu · 800×600 · Dec 1");
  });

  it("labels the Overview card facts in Arabic", () => {
    const facts = overviewFacts({ business: { businessId: "b", name: "Café", status: "active", planTier: "T3", revision: 1, updatedAt: "" }, pages: [] }, "ar");
    expect(facts.map(([label]) => label)).toEqual(["النشاط التجاري", "الحالة", "الخطة", "الصفحات"]);
    expect(facts[2]![1]).toBe("الباقة 3");
    for (const [label] of facts) expect(label).not.toMatch(/[A-Za-z]/);
  });

  it("only says 'no matching media' after a search", () => {
    expect(mediaEmptyState("", "en").title).toBe("No media yet");
    expect(mediaEmptyState("  ", "en").title).toBe("No media yet");
    expect(mediaEmptyState("logo", "en").title).toBe("No matching media");
  });
});

describe("staff schedule summary", () => {
  it("shows weekly hours as days and times instead of JSON", () => {
    const lines = scheduleSummaryLines({ ...record, draft: [{ weekday: 4, startMinute: 540, endMinute: 1020, allDay: false }, { weekday: 1, startMinute: 0, endMinute: 0, allDay: true }] }, "en");
    expect(lines).toEqual(["Mon All day", "Thu 09:00–17:00"]);
    expect(lines.join(" ")).not.toMatch(/[{}"]|weekday|minute/i);
  });

  it("says a cancelled schedule was cancelled instead of showing {}", () => {
    const lines = scheduleSummaryLines({ ...record, kind: "announcement", state: "cancelled", draft: {}, cancelledAt: "2026-12-01T10:00:00Z" }, "en");
    expect(lines.some((line) => line.startsWith("Cancelled on"))).toBe(true);
    expect(lines.join(" ")).not.toContain("{}");
  });

  it("describes offers, overrides and empty drafts in plain words", () => {
    expect(scheduleSummaryLines({ ...record, kind: "offer", draft: { productIds: ["a", "b"], discount: { type: "percent", value: 10 } } }, "en")[0]).toBe("2 products · 10% off");
    expect(scheduleSummaryLines({ ...record, kind: "availability_override", draft: { state: "closed" } }, "en")[0]).toBe("Closed");
    expect(scheduleSummaryLines({ ...record, kind: "announcement", draft: null }, "en")).toEqual(["No details saved."]);
    expect(scheduleKindLabel("weekly_hours", "en")).toBe("Weekly hours");
    expect(scheduleStateLabel("active", "ar")).toBe("منشور");
  });

  it("tells staff, in both languages, that a colour change reaches guests after the owner's next publish", () => {
    expect(republishNote("en")).toContain("next publish");
    expect(republishNote("ar")).toContain("النشر التالي");
  });
});
