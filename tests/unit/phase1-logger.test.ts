import { describe, expect, it } from "vitest";
import { logRequestCompleted, logRequestFailure, type LogSink } from "../../workers/phase1-foundation/src/security/logger";

describe("phase 1 structured request logger", () => {
  it("writes one allowlisted completion event without query or route identifiers", () => {
    const lines: string[] = [];
    const sink: LogSink = (line) => lines.push(line);

    logRequestCompleted({
      requestId: "ray-12345",
      method: "GET",
      pathname: "/admin/businesses/customer-42/pages/page-secret?token=card-secret",
      statusCode: 204,
      elapsedMs: 12.6,
    }, sink);

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("\n");
    const event = JSON.parse(lines[0] ?? "{}");
    expect(event).toEqual({
      event: "request.completed",
      requestId: "ray-12345",
      method: "GET",
      path: "/admin/businesses/[REDACTED]/pages/[REDACTED]",
      statusCode: 204,
      elapsedMs: 13,
    });
    expect(lines[0]).not.toMatch(/customer-42|page-secret|card-secret|token=/);
  });

  it("writes sanitized failure identifiers and excludes unsafe values", () => {
    const lines: string[] = [];
    const sink: LogSink = (line) => lines.push(line);

    logRequestFailure({
      requestId: "request-secret-value with spaces",
      method: "get\nAuthorization: bearer-secret",
      pathname: "/local/live/c/card-token-123/contact.vcf?customer=private",
      statusCode: 503,
      elapsedMs: 4,
      errorCode: "failed\nsecret-token",
      errorName: "DatabaseError",
    }, sink);

    expect(lines).toHaveLength(1);
    const event = JSON.parse(lines[0] ?? "{}");
    expect(event).toEqual({
      event: "request.failed",
      requestId: "[REDACTED]",
      method: "UNKNOWN",
      path: "/local/live/c/[REDACTED]/contact.vcf",
      statusCode: 503,
      elapsedMs: 4,
      errorCode: "[REDACTED]",
      errorName: "DatabaseError",
    });
    expect(lines[0]).not.toMatch(/card-token-123|private|secret-token|Authorization|bearer-secret/);
  });
});
