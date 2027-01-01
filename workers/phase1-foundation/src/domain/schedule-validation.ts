// Owns schedule draft input rules: kind, time zone, weekly hours, dated intervals and the announcement and override payloads.
import { DomainError } from "./errors";
import type { SaveScheduleInput } from "./schedules";

export function validateScheduleInput(input: SaveScheduleInput): void {
  if (!(<string[]>["weekly_hours", "availability_override", "announcement", "offer"]).includes(input.kind)) {
    throw new DomainError("invalid_schedule_kind", 400);
  }
  try { new Intl.DateTimeFormat("en", { timeZone: input.timezone }); }
  catch { throw new DomainError("invalid_timezone", 400); }
  if (input.kind === "weekly_hours") validateWeeklyHours(input.draft, input.allDay);
  if (input.kind === "availability_override" || input.kind === "announcement" || input.kind === "offer") {
    validateDatedSchedule(input);
  }
  if ((input.kind === "availability_override" || input.kind === "offer") && (!input.startsAtUtc || !input.endsAtUtc)) {
    throw new DomainError("schedule_dates_required", 400);
  }
  if (input.kind === "announcement") validateAnnouncement(input.draft);
  if (input.kind === "availability_override") validateOverride(input.draft);
}

/** Longest announcement text, per language, that the page's update banner shows. */
export const ANNOUNCEMENT_MAX_LENGTH = 500;

/** The announcement's text per language. Accepts both stored shapes: `{ en, ar }` and the editors' `{ message: { en, ar } }`. */
export function announcementText(payload: unknown): { en: string; ar: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { en: "", ar: "" };
  const record = payload as Record<string, unknown>;
  const message = record.message && typeof record.message === "object" && !Array.isArray(record.message)
    ? record.message as Record<string, unknown> : record;
  const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
  return { en: text(message.en), ar: text(message.ar) };
}

/** An announcement needs text in at least one language; an empty one would publish a blank banner. */
function validateAnnouncement(draft: unknown): void {
  const text = announcementText(draft);
  if (!text.en && !text.ar) throw new DomainError("announcement_text_required", 400);
  if (text.en.length > ANNOUNCEMENT_MAX_LENGTH || text.ar.length > ANNOUNCEMENT_MAX_LENGTH) {
    throw new DomainError("announcement_too_long", 400);
  }
}

function validateOverride(draft: unknown): void {
  const state = draft && typeof draft === "object" && !Array.isArray(draft) ? (draft as Record<string, unknown>).state : undefined;
  if (state !== "open" && state !== "closed") throw new DomainError("invalid_availability_override", 400);
}

/** Also the hours the bot writes (opening-hours-edit.ts). */
export function validateWeeklyHours(value: unknown, allDay: boolean): void {
  if (!Array.isArray(value) || value.length > 14) throw new DomainError("invalid_weekly_hours", 400);
  const intervals = value.map((entry) => {
    if (!entry || typeof entry !== "object") throw new DomainError("invalid_weekly_hours", 400);
    const { weekday, startMinute, endMinute, allDay: intervalAllDay } = entry as Record<string, unknown>;
    if (!Number.isInteger(weekday) || Number(weekday) < 0 || Number(weekday) > 6 || typeof intervalAllDay !== "boolean") {
      throw new DomainError("invalid_weekly_hours", 400);
    }
    if (intervalAllDay) return { weekday: Number(weekday), start: 0, end: 1440 };
    if (!Number.isInteger(startMinute) || !Number.isInteger(endMinute) || Number(startMinute) < 0 ||
        Number(startMinute) >= 1440 || Number(endMinute) < 0 || Number(endMinute) >= 1440 || startMinute === endMinute) {
      throw new DomainError("invalid_weekly_hours", 400);
    }
    return { weekday: Number(weekday), start: Number(startMinute), end: Number(endMinute) };
  });
  const segments = intervals.flatMap((interval) => interval.end > interval.start
    ? [{ day: interval.weekday, start: interval.start, end: interval.end }]
    : [{ day: interval.weekday, start: interval.start, end: 1440 },
      { day: (interval.weekday + 1) % 7, start: 0, end: interval.end }]);
  for (let index = 0; index < segments.length; index += 1) {
    for (let other = index + 1; other < segments.length; other += 1) {
      const left = segments[index]!; const right = segments[other]!;
      if (left.day === right.day && left.start < right.end && right.start < left.end) {
        throw new DomainError("schedule_overlap", 400);
      }
    }
  }
  if (allDay && intervals.some((interval) => interval.start !== 0 || interval.end !== 1440)) {
    throw new DomainError("invalid_all_day_schedule", 400);
  }
}

function validateDatedSchedule(input: SaveScheduleInput): void {
  const start = normalizeInstant(input.startsAtUtc);
  const end = normalizeInstant(input.endsAtUtc);
  if ((start && end && Date.parse(end) <= Date.parse(start)) || (!start && end) || (start && !end)) {
    throw new DomainError("invalid_schedule_interval", 400);
  }
  if (input.allDay && (!input.localStart || !input.localEnd || input.localStart !== "00:00" || input.localEnd !== "00:00")) {
    throw new DomainError("invalid_all_day_schedule", 400);
  }
  if (input.localStart && start && !localTimeMatches(input.localStart, start, input.timezone, input.selectedUtcOffset)) {
    throw new DomainError("invalid_local_schedule_time", 400);
  }
  if (input.localEnd && end && !localTimeMatches(input.localEnd, end, input.timezone, input.selectedUtcOffset)) {
    throw new DomainError("invalid_local_schedule_time", 400);
  }
  if ((input.localStart || input.localEnd) && !input.selectedUtcOffset) {
    throw new DomainError("timezone_offset_required", 400);
  }
}

function localTimeMatches(local: string, instant: string, timezone: string, selectedOffset: string | null | undefined): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(local);
  if (!match) return false;
  const formatter = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "longOffset" });
  const parts = formatter.formatToParts(new Date(instant));
  const localMatches = parts.find((part) => part.type === "hour")?.value === match[1] &&
    parts.find((part) => part.type === "minute")?.value === match[2];
  const offset = parts.find((part) => part.type === "timeZoneName")?.value.replace("GMT", "") || "+00:00";
  return localMatches && selectedOffset === offset;
}

export function normalizeInstant(value: string | null | undefined): string | null {
  if (value == null) return null;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) throw new DomainError("invalid_schedule_interval", 400);
  return new Date(timestamp).toISOString();
}
