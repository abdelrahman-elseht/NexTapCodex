import type { PublicationSnapshotInput } from "../publication-snapshot";

export type ResolvedLocalDateTime = {
  local: string;
  timezone: string;
  offsetMinutes: number;
  instant: string;
};

export type RecurringHours = {
  weekday: number;
  start: string;
  end: string;
  allDay: boolean;
};

export type ScheduleInterval = {
  id: string;
  startsAt: string;
  endsAt: string;
};

export type ProductOffer = ScheduleInterval & { eligibleProductIds: readonly string[] };

export function applyAcceptedScheduleProjection(
  snapshot: PublicationSnapshotInput,
  schedules: readonly Record<string, unknown>[],
  now: string,
): PublicationSnapshotInput | null {
  const active = schedules.filter((schedule) => isAcceptedScheduleActive(schedule, now));
  if (active.length > 100) return null;
  const sections = [...(snapshot.sections ?? [])];
  const hours = active.filter((schedule) => schedule.type === "weekly_hours");
  const overrides = active.filter((schedule) => schedule.type === "availability_override");
  const announcements = active.filter((schedule) => schedule.type === "announcement").map(scheduleItem);
  const offers = active.filter((schedule) => schedule.type === "offer").map(scheduleItem);
  const hoursItems = hours.flatMap((schedule) => Array.isArray(schedule.recurrence) ? schedule.recurrence : []);
  if (overrides.length) {
    const selected = overrides[0];
    const payload = isRecord(selected.payload) ? selected.payload : {};
    hoursItems.push({ id: selected.scheduleId, label: String(payload.label ?? payload.state ?? "Availability"), value: String(payload.state ?? "closed") });
  }
  if (hoursItems.length) sections.push({ kind: "hours", enabled: true, position: sections.length, title: "Hours", content: { items: hoursItems } });
  if (announcements.length) sections.push({ kind: "announcements", enabled: true, position: sections.length, title: "Announcements", content: { items: announcements } });
  if (offers.length) sections.push({ kind: "offers", enabled: true, position: sections.length, title: "Offers", content: { items: offers } });
  return { ...snapshot, sections };
}

function isAcceptedScheduleActive(schedule: Record<string, unknown>, now: string): boolean {
  if (!schedule.startsAtUtc || !schedule.endsAtUtc) return schedule.type === "weekly_hours";
  const instant = Date.parse(now);
  return Date.parse(String(schedule.startsAtUtc)) <= instant && instant < Date.parse(String(schedule.endsAtUtc));
}

function scheduleItem(schedule: Record<string, unknown>): Record<string, unknown> {
  const payload = isRecord(schedule.payload) ? schedule.payload : {};
  return { id: schedule.scheduleId, enabled: true, ...payload };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function canonicalizeIanaTimezone(timezone: string): string | null {
  if (!timezone || timezone.length > 80) return null;
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: timezone }).resolvedOptions().timeZone;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

export function validateIanaTimezone(timezone: string): boolean {
  return canonicalizeIanaTimezone(timezone) !== null;
}

export function resolveLocalDateTime(input: {
  local: string;
  timezone: string;
  offsetMinutes?: number;
}): ResolvedLocalDateTime | null {
  const localParts = parseLocal(input.local);
  const timezone = canonicalizeIanaTimezone(input.timezone);
  if (!localParts || !timezone) return null;
  const candidates = localCandidates(input.local, localParts, timezone);
  const selected = input.offsetMinutes === undefined
    ? candidates.length === 1 ? candidates[0] : undefined
    : candidates.find((candidate) => candidate.offsetMinutes === input.offsetMinutes);
  if (!selected) return null;
  return {
    ...selected,
    local: input.local,
    timezone,
    instant: new Date(selected.instant).toISOString(),
  };
}

export type LocalDateTimeValidity = "resolved" | "invalid" | "dst_gap" | "dst_ambiguous";

export function classifyLocalDateTime(input: {
  local: string;
  timezone: string;
  offsetMinutes?: number;
}): LocalDateTimeValidity {
  const localParts = parseLocal(input.local);
  const timezone = canonicalizeIanaTimezone(input.timezone);
  if (!localParts || !timezone) return "invalid";
  const candidates = localCandidates(input.local, localParts, timezone);
  if (input.offsetMinutes !== undefined) return candidates.some((candidate) => candidate.offsetMinutes === input.offsetMinutes) ? "resolved" : candidates.length ? "dst_ambiguous" : "dst_gap";
  if (candidates.length === 0) return "dst_gap";
  return candidates.length > 1 ? "dst_ambiguous" : "resolved";
}

export function localCalendarDayBounds(input: {
  date: string;
  timezone: string;
}): { start: ResolvedLocalDateTime; end: ResolvedLocalDateTime } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return null;
  const date = new Date(`${input.date}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== input.date) return null;
  const nextDate = new Date(date.getTime() + 86_400_000).toISOString().slice(0, 10);
  const timezone = canonicalizeIanaTimezone(input.timezone);
  if (!timezone) return null;
  const start = firstLocalInstantOfDate(input.date, timezone);
  const end = firstLocalInstantOfDate(nextDate, timezone);
  return start && end ? { start, end } : null;
}

export function validateRecurringHours(entries: readonly RecurringHours[]): boolean {
  const segments: Array<[number, number]> = [];
  for (const entry of entries) {
    if (!Number.isInteger(entry.weekday) || entry.weekday < 0 || entry.weekday > 6) return false;
    const start = parseMinuteOfDay(entry.start);
    const end = parseMinuteOfDay(entry.end);
    if (start === null || end === null) return false;
    if (entry.allDay) {
      if (start !== 0 || end !== 0) return false;
      addWeeklySegment(segments, entry.weekday * 1440, 1440);
      continue;
    }
    if (start === end) return false;
    const duration = (end - start + 1440) % 1440;
    addWeeklySegment(segments, entry.weekday * 1440 + start, duration);
  }
  segments.sort((left, right) => left[0] - right[0]);
  return segments.every((segment, index) => index === 0 || segments[index - 1][1] <= segment[0]);
}

export function validateSingleActiveOverride(overrides: readonly { active: boolean }[]): boolean {
  return overrides.filter((override) => override.active).length <= 1;
}

export function findOfferOverlaps(offers: readonly ProductOffer[]): Array<[string, string]> {
  const conflicts: Array<[string, string]> = [];
  for (let leftIndex = 0; leftIndex < offers.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < offers.length; rightIndex += 1) {
      const left = offers[leftIndex];
      const right = offers[rightIndex];
      if (!validUtcInterval(left) || !validUtcInterval(right)) continue;
      if (Date.parse(left.startsAt) >= Date.parse(right.endsAt) || Date.parse(right.startsAt) >= Date.parse(left.endsAt)) continue;
      if (left.eligibleProductIds.some((productId) => right.eligibleProductIds.includes(productId))) {
        conflicts.push([left.id, right.id]);
      }
    }
  }
  return conflicts;
}

function parseLocal(local: string): [number, number, number, number, number, number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day
    || hour > 23 || minute > 59) return null;
  return [year, month - 1, day, hour, minute, 0];
}

function localCandidates(
  local: string,
  localParts: [number, number, number, number, number, number],
  timezone: string,
): Array<{ offsetMinutes: number; instant: number }> {
  const nominalUtc = Date.UTC(...localParts);
  const candidateOffsets = new Set<number>();
  for (let hours = -48; hours <= 48; hours += 6) {
    candidateOffsets.add(timezoneOffsetAt(nominalUtc + hours * 60 * 60 * 1000, timezone));
  }
  return [...candidateOffsets]
    .map((offsetMinutes) => ({ offsetMinutes, instant: nominalUtc - offsetMinutes * 60_000 }))
    .filter(({ instant }) => formatLocal(instant, timezone) === local);
}

function firstLocalInstantOfDate(date: string, timezone: string): ResolvedLocalDateTime | null {
  for (let minuteOfDay = 0; minuteOfDay < 1440; minuteOfDay += 1) {
    const hour = String(Math.floor(minuteOfDay / 60)).padStart(2, "0");
    const minute = String(minuteOfDay % 60).padStart(2, "0");
    const local = `${date}T${hour}:${minute}`;
    const localParts = parseLocal(local);
    if (!localParts) return null;
    const candidates = localCandidates(local, localParts, timezone);
    if (candidates.length === 0) continue;
    const first = candidates.reduce((earliest, candidate) => candidate.instant < earliest.instant ? candidate : earliest);
    return { local, timezone, offsetMinutes: first.offsetMinutes, instant: new Date(first.instant).toISOString() };
  }
  return null;
}

function timezoneOffsetAt(instant: number, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(instant);
  const fields = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]));
  const localAsUtc = Date.UTC(fields.year, fields.month - 1, fields.day, fields.hour, fields.minute, fields.second);
  return Math.round((localAsUtc - Math.floor(instant / 1000) * 1000) / 60_000);
}

function formatLocal(instant: number, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(instant);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
}

function parseMinuteOfDay(time: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour <= 23 && minute <= 59 ? hour * 60 + minute : null;
}

function addWeeklySegment(segments: Array<[number, number]>, start: number, duration: number): void {
  const weekMinutes = 7 * 1440;
  const normalizedStart = start % weekMinutes;
  const end = normalizedStart + duration;
  if (end <= weekMinutes) segments.push([normalizedStart, end]);
  else {
    segments.push([normalizedStart, weekMinutes]);
    segments.push([0, end - weekMinutes]);
  }
}

function validUtcInterval(interval: ScheduleInterval): boolean {
  const start = Date.parse(interval.startsAt);
  const end = Date.parse(interval.endsAt);
  return Number.isFinite(start) && Number.isFinite(end) && start < end;
}

