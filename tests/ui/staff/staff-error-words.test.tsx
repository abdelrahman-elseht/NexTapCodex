import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "@/apps/shared";
import { failed, staffErrorWords, storedCodeText } from "@/apps/staff/features/staff-error-words";
import { StaffErrorState } from "@/apps/staff/features/staff-state";
import { auditActionLabel, auditEntityLabel } from "@/apps/staff/features/staff-wording";

/** Codes only the cashier counter, customer card and owner batch routes send; no staff route answers with them. */
const NOT_FOR_STAFF = new Set(["batch_too_large", "already_stamped", "below_minimum", "card_changed", "card_code_invalid", "cashier_daily_cap", "invalid_gift", "invalid_stamps",
  "ask_manager", "pin_exists", "pin_locked", "reset_invalid", "wrong_pin",
  "loyalty_not_configured", "loyalty_off", "minimum_confirm_required", "order_limit", "stamp_too_old", "too_soon", "undo_unavailable",
  // what is wrong with an owner's typed list of tables (domain/pager-tables.ts), reached here through the order book
  "empty", "invalid", "out_of_range"]);

const WORKER = path.resolve(process.cwd(), "workers/phase1-foundation/src");

/** Every code written out in the staff route files and in the domain and security modules they import. */
function workerCodes(): string[] {
  const queue = ["index.ts", "routes/domain.ts", "routes/staff-admin.ts", "routes/staff-presentation.ts", "routes/staff-qr.ts",
    "routes/staff-tracking.ts", "routes/staff-invitations.ts", "security/identity.ts", "security/authorization.ts"].map((file) => path.join(WORKER, file));
  const seen = new Set<string>();
  const codes = new Set<string>();
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/(?:DomainError\(\s*|\berror:\s*)"([a-z0-9_]+)"/g)) codes.add(match[1]!);
    for (const match of source.matchAll(/^import\s+(?!type\b)[^;]*?from\s+"(\.[^"]+)"/gm)) {
      const next = `${path.resolve(path.dirname(file), match[1]!)}.ts`;
      if (/[\\/](domain|security)[\\/]/.test(next) && existsSync(next)) queue.push(next);
    }
  }
  return [...codes].sort();
}

describe("staff words for Worker error codes", () => {
  it("has a sentence in both languages for every code the staff routes can send", () => {
    const codes = workerCodes();
    expect(codes).toEqual(expect.arrayContaining(["internal_error", "forbidden", "last_administrator", "publication_activation_conflict"]));
    expect(codes.filter((code) => !NOT_FOR_STAFF.has(code) && !staffErrorWords(code, "en"))).toEqual([]);
    for (const code of codes.filter((item) => staffErrorWords(item, "en"))) {
      expect(staffErrorWords(code, "en"), code).not.toContain("_");
      expect(staffErrorWords(code, "ar"), code).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("never shows a bare code for the codes staff have seen", () => {
    for (const [code, status] of [["publication_failed", 409], ["forbidden", 403], ["internal_error", 500], ["export_failed", 500], ["media_upload_failed", 500]] as const) {
      const shown = failed(new ApiRequestError({ code, message: code }, status), "ar").message.replace(/\(.*\)/, "");
      expect(shown, code).not.toMatch(/[a-z]+_[a-z]+/);
    }
  });

  it("gives an unknown code a general sentence and keeps the code and request id for support", () => {
    const failure = failed(new ApiRequestError({ code: "brand_new_code", message: "brand_new_code", requestId: "req-9" }, 409), "en");
    expect(failure.summary).toBe("Something went wrong. Try again, and if it keeps happening send NexTap the code shown.");
    expect(failure.message).toBe(`${failure.summary} (\u2068brand_new_code · req-9\u2069)`);
    const html = renderToStaticMarkup(<StaffErrorState error={failure} locale="en" onRetry={vi.fn()} />);
    expect(html).toContain(`>${failure.summary}</p>`);
    expect(html).toContain("For support: <bdi>brand_new_code · req-9</bdi>");
  });

  it("keeps only the request id as the reference for a server fault", () => {
    const failure = failed(new ApiRequestError({ code: "internal_error", message: "internal_error", requestId: "req-7" }, 500), "en");
    expect(failure.support).toBe("req-7");
    expect(failure.message).not.toContain("internal_error");
  });

  it("words codes stored in records, in Arabic too", () => {
    expect(storedCodeText("storage_failure", "ar")).not.toMatch(/[A-Za-z]/);
    expect(storedCodeText("catalog_reference_write_raced", "en")).not.toMatch(/catalog_reference/i);
  });

  it("words the activity log entries, with or without the business id in the name", () => {
    for (const operation of ["page.archive", "assigned", "catalog.product.update", "loyalty_program_changed", "page.order_stops.stop",
      "owner.issue.business-1", "owner.collaborator-grants.business-1", "business.site_template.owner_choose"]) {
      expect(auditActionLabel(operation, "ar"), operation).not.toBe("نشاط آخر");
      expect(auditActionLabel(operation, "en"), operation).not.toContain("business");
    }
    expect(auditEntityLabel("loyalty_card", "ar")).not.toBe("عنصر");
    expect(auditActionLabel("owner.section.reorder", "en")).toBe("Sections reordered");
  });
});
