import { describe, expect, it, vi } from "vitest";
import { createSentryScheduleCheckInReporter } from "../../workers/owner-service/sentry-checkin";

const dsn = "https://public-key@o4512186544029696.ingest.de.sentry.io/4512186692075600";

describe("Sentry schedule check-ins", () => {
  it("sends one in-progress and one terminal check-in without schedule identifiers", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 200 }));
    const reporter = createSentryScheduleCheckInReporter({ dsn, environment: "phase45-acceptance", fetcher, createId: () => "check-in-1" });
    const checkInId = await reporter?.start();
    await reporter?.finish({ checkInId: checkInId!, status: "error", durationSeconds: 2.5 });

    expect(fetcher).toHaveBeenCalledTimes(2);
    const [firstUrl, firstRequest] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(firstUrl).toContain("sentry_key=public-key");
    const firstEnvelope = String(firstRequest.body).split("\n");
    expect(JSON.parse(firstEnvelope[1])).toEqual({ type: "check_in" });
    expect(JSON.parse(firstEnvelope[2])).toMatchObject({
      check_in_id: "check-in-1",
      monitor_slug: "nextap-phase45-owner-scheduler",
      status: "in_progress",
      environment: "phase45-acceptance",
      monitor_config: { schedule: { type: "crontab", value: "* * * * *" }, max_runtime: 1 },
    });
    const [, finalRequest] = fetcher.mock.calls[1] as unknown as [string, RequestInit];
    expect(JSON.parse(String(finalRequest.body).split("\n")[2])).toMatchObject({
      check_in_id: "check-in-1",
      monitor_slug: "nextap-phase45-owner-scheduler",
      status: "error",
      duration: 2.5,
      environment: "phase45-acceptance",
    });
    expect(String(finalRequest.body)).not.toMatch(/business|page|content|email|subject/i);
  });

  it("omits reporting when the DSN is not configured", () => {
    expect(createSentryScheduleCheckInReporter({})).toBeUndefined();
  });

  it.each([
    "not a url",
    "http://public-key@o123.ingest.sentry.io/123",
    "https://public-key@example.com/123",
    "https://@o123.ingest.sentry.io/123",
  ])("rejects an invalid Sentry DSN (%s)", (invalidDsn) => {
    expect(() => createSentryScheduleCheckInReporter({ dsn: invalidDsn })).toThrow("SENTRY_DSN");
  });

  it("surfaces rejected check-ins for observability without including response text", async () => {
    const reporter = createSentryScheduleCheckInReporter({
      dsn,
      fetcher: vi.fn(async () => new Response("secret body", { status: 429 })),
      createId: () => "check-in-2",
    });
    await expect(reporter?.start()).rejects.toThrow("HTTP 429");
  });
});
