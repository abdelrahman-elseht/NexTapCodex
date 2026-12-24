// Owns serialization of the owner schedule editor state into the API envelope.
import type { OwnerScheduleKind } from "@/apps/owner/schedule-editor";

type ScheduleMetadata = {
  timezone?: string;
  allDay?: boolean;
  localStart?: string | null;
  localEnd?: string | null;
  selectedUtcOffset?: string | null;
  startsAtUtc?: string | null;
  endsAtUtc?: string | null;
};

export function ownerScheduleSaveEnvelope(input: {
  kind: OwnerScheduleKind;
  expectedRevision: number;
  expectedGeneration: number;
  timezone: string;
  allDay: boolean;
  selectedUtcOffset: string;
  startsAtUtc: string;
  endsAtUtc: string;
  draft: unknown;
  idempotencyKey: string;
  existing?: ScheduleMetadata | null;
}) {
  const { existing } = input;
  // Local wall times kept from a whole-day schedule would contradict the new times once All day is turned off.
  const kept = existing?.allDay && !input.allDay ? null : existing;
  return {
    kind: input.kind,
    expectedRevision: input.expectedRevision,
    expectedGeneration: input.expectedGeneration,
    timezone: input.timezone || existing?.timezone || "Africa/Cairo",
    allDay: input.allDay,
    localStart: input.allDay && input.kind !== "weekly_hours" ? "00:00" : kept?.localStart ?? null,
    localEnd: input.allDay && input.kind !== "weekly_hours" ? "00:00" : kept?.localEnd ?? null,
    selectedUtcOffset: input.selectedUtcOffset || existing?.selectedUtcOffset || null,
    startsAtUtc: input.startsAtUtc || existing?.startsAtUtc || null,
    endsAtUtc: input.endsAtUtc || existing?.endsAtUtc || null,
    draft: input.draft,
    idempotencyKey: input.idempotencyKey,
  };
}
