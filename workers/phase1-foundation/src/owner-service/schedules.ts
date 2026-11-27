import type { D1Database, D1PreparedStatement } from "../index";
import type { OwnerAccessIdentity, OwnerExpectedRevisions, OwnerPageCapability } from "./authorization";
import { authorizeOwnerPageOperation } from "./authorization";
import { applyAcceptedScheduleProjection as projectAcceptedScheduleSnapshot, canonicalizeIanaTimezone, classifyLocalDateTime, findOfferOverlaps, resolveLocalDateTime, validateRecurringHours, validateSingleActiveOverride } from "./schedule-domain";
import { prepareOwnerPublicationCandidate } from "./publication";
import type { PublicationSnapshotInput } from "../publication-snapshot";

type ScheduleType = "weekly_hours" | "availability_override" | "announcement" | "offer";
type ScheduleDraft = {
  type: ScheduleType;
  timezone: string;
  allDay: boolean;
  startsLocal: string | null;
  startsOffsetMinutes: number | null;
  startsAtUtc: string | null;
  endsLocal: string | null;
  endsOffsetMinutes: number | null;
  endsAtUtc: string | null;
  recurrence: unknown;
  payload: Record<string, unknown>;
};
type ScheduleRow = ScheduleDraft & {
  id: string;
  revision: number;
  generation: number;
  state: string;
  draftRevision: number;
  draftJson: string | null;
  nextTransitionUtc: string | null;
};
type ScheduleErrorCode = "not_found" | "forbidden" | "service_disabled" | "revision_conflict" | "stale_generation" | "idempotency_conflict" | "invalid_schedule" | "timezone_unavailable" | "local_time_invalid" | "dst_gap" | "dst_ambiguous" | "schedule_conflict" | "storage_unavailable";
type ScheduleServiceResult = { status: number; body: Record<string, unknown> };

const CAPABILITY_BY_TYPE: Record<ScheduleType, { capability: OwnerPageCapability; module: string }> = {
  weekly_hours: { capability: "hours:weekly_edit", module: "hours" },
  availability_override: { capability: "hours:override_edit", module: "hours" },
  announcement: { capability: "announcements:edit", module: "announcements" },
  offer: { capability: "catalog:offers_edit", module: "catalog" },
};
const SCHEDULE_COLUMNS = `j.id,j.schedule_type AS type,j.state,j.generation,j.revision,j.timezone,j.all_day AS allDay,
  j.starts_local AS startsLocal,j.starts_offset_minutes AS startsOffsetMinutes,j.starts_at_utc AS startsAtUtc,
  j.ends_local AS endsLocal,j.ends_offset_minutes AS endsOffsetMinutes,j.ends_at_utc AS endsAtUtc,
  j.recurrence_json AS recurrenceJson,j.payload_json AS payloadJson,d.revision AS draftRevision,d.draft_json AS draftJson,
  (SELECT MIN(w.due_at_utc) FROM page_schedule_work w WHERE w.schedule_id=j.id AND w.generation=j.generation
    AND w.accepted_schedule_revision=(SELECT accepted_revision FROM page_schedule_pages WHERE page_id=j.page_id)
    AND w.state IN ('pending','claimed')) AS nextTransitionUtc`;

export async function handleOwnerScheduleRoute(input: {
  request: Request;
  db: D1Database;
  identity: OwnerAccessIdentity;
  pageId: string;
  action: "list" | "create" | "draft" | "publish" | "cancel";
  scheduleId?: string;
}): Promise<Response | null> {
  if (input.action === "list" && input.request.method === "GET") return response(await listSchedules(input));
  if (input.action === "create" && input.request.method === "POST") return response(await createSchedule(input));
  if (input.action === "draft" && input.request.method === "PUT") return response(await saveScheduleDraft(input));
  if (input.action === "publish" && input.request.method === "POST") return response(await publishSchedule(input));
  if (input.action === "cancel" && input.request.method === "POST") return response(await cancelSchedule(input));
  return null;
}

async function listSchedules(input: {
  db: D1Database; identity: OwnerAccessIdentity; pageId: string; request: Request;
}): Promise<ScheduleServiceResult> {
  const businessId = new URL(input.request.url).searchParams.get("businessId") ?? "";
  const authorization = await authorizeOwnerPageOperation({
    db: input.db, identity: input.identity, businessId, pageId: input.pageId,
    requiredCapabilities: [], operation: "read",
  });
  if (!authorization.ok) return authorizationFailure(authorization.code);
  try {
    const [page, schedules] = await Promise.all([
      input.db.prepare("SELECT owner_timezone AS timezone FROM business_pages WHERE id=? AND business_id=?")
        .bind(input.pageId, businessId).first<{ timezone: string | null }>(),
      input.db.prepare(`SELECT ${SCHEDULE_COLUMNS} FROM page_schedule_jobs j
        LEFT JOIN page_schedule_drafts d ON d.schedule_id=j.id WHERE j.business_id=? AND j.page_id=? ORDER BY j.updated_at DESC`)
        .bind(businessId, input.pageId).all<ScheduleRow>(),
    ]);
    if (!page || !schedules.success) return failure("storage_unavailable", 503);
    return { status: 200, body: { ok: true, timezone: page.timezone, revisions: {
      draft: authorization.context.draftRevision, page: authorization.context.pageRevision,
      grant: authorization.context.grantRevision, assignment: authorization.context.assignmentRevision,
    }, schedules: (schedules.results ?? []).map(projectSchedule) } };
  } catch {
    return failure("storage_unavailable", 503);
  }
}

async function createSchedule(input: {
  request: Request; db: D1Database; identity: OwnerAccessIdentity; pageId: string;
}): Promise<ScheduleServiceResult> {
  const body = await jsonBody(input.request);
  if (!body || !isRevisionSet(body.expectedRevisions) || !isInteger(body.expectedScheduleRevision) || body.expectedScheduleRevision !== 0
    || !isInteger(body.expectedGeneration) || body.expectedGeneration !== 0 || typeof body.businessId !== "string") return failure("invalid_request", 400);
  const draft = await validateDraft(input.db, input.pageId, body.businessId, body.schedule);
  if (!draft.ok) return failure(draft.code, draft.status);
  const identity = input.identity;
  const result = await saveDraftMutation({ ...input, body, draft: draft.value, scheduleId: crypto.randomUUID(), create: true, identity });
  return result;
}

async function saveScheduleDraft(input: {
  request: Request; db: D1Database; identity: OwnerAccessIdentity; pageId: string; scheduleId?: string;
}): Promise<ScheduleServiceResult> {
  const body = await jsonBody(input.request);
  if (!input.scheduleId || !body || !isRevisionSet(body.expectedRevisions) || !isInteger(body.expectedScheduleRevision)
    || !isInteger(body.expectedGeneration) || typeof body.businessId !== "string") return failure("invalid_request", 400);
  const draft = await validateDraft(input.db, input.pageId, body.businessId, body.schedule);
  if (!draft.ok) return failure(draft.code, draft.status);
  return saveDraftMutation({ ...input, body, draft: draft.value, scheduleId: input.scheduleId, create: false, identity: input.identity });
}

async function saveDraftMutation(input: {
  request: Request; db: D1Database; identity: OwnerAccessIdentity; pageId: string; scheduleId: string;
  body: Record<string, unknown>; draft: ScheduleDraft; create: boolean;
}): Promise<ScheduleServiceResult> {
  const idempotencyKey = input.request.headers.get("idempotency-key") ?? "";
  if (!idempotencyKey || idempotencyKey.length > 160) return failure("idempotency_key_required", 400);
  const authorization = await authorizeOwnerPageOperation({
    db: input.db, identity: input.identity, businessId: input.body.businessId as string, pageId: input.pageId,
    requiredCapabilities: [CAPABILITY_BY_TYPE[input.draft.type].capability],
    requiredModuleId: CAPABILITY_BY_TYPE[input.draft.type].module,
    operation: "mutation", expectedRevisions: input.body.expectedRevisions as OwnerExpectedRevisions,
  });
  if (!authorization.ok) return authorizationFailure(authorization.code);
  const context = authorization.context;
  const operation = input.create ? "owner.create_schedule_draft" : "owner.save_schedule_draft";
  const fingerprint = await fingerprintRequest({ pageId: input.pageId, expected: input.body, draft: input.draft });
  const prior = await readReceipt(input.db, input.identity.subject, operation, idempotencyKey);
  if (prior) return replayReceipt(prior, fingerprint);
  const existing = input.create ? null : await loadSchedule(input.db, input.scheduleId, input.pageId, input.body.businessId as string);
  if (!input.create && !existing) return failure("not_found", 404);
  if (existing && existing.draftRevision !== input.body.expectedScheduleRevision) return failure("revision_conflict", 409);
  if (existing && scheduleGeneration(existing) !== input.body.expectedGeneration) return failure("stale_generation", 409);
  const revision = input.create ? 0 : existing!.draftRevision + 1;
  const operationId = crypto.randomUUID();
  const now = new Date().toISOString();
  const result = { ok: true, scheduleId: input.scheduleId, revision, generation: existing ? scheduleGeneration(existing) : 0, state: "draft", operationId, replayed: false };
  const statements = scheduleDraftStatements({ ...input, operation, idempotencyKey, fingerprint, operationId, revision, now, result, context });
  return runScheduleBatch(input.db, statements, result, input.identity.subject, operation, idempotencyKey, fingerprint);
}

function scheduleDraftStatements(input: {
  db: D1Database; identity: OwnerAccessIdentity; pageId: string; scheduleId: string; body: Record<string, unknown>;
  draft: ScheduleDraft; create: boolean; operation: string; idempotencyKey: string; fingerprint: string;
  operationId: string; revision: number; now: string; result: Record<string, unknown>; context: { membershipId: string; grantRevision: number };
}): D1PreparedStatement[] {
  const businessId = input.body.businessId as string;
  const authGate = `EXISTS (SELECT 1 FROM owner_identities i JOIN owner_memberships m ON m.identity_id=i.id
    JOIN owner_service_settings s ON s.business_id=m.business_id
    WHERE i.issuer=? AND i.subject=? AND i.active=1 AND m.business_id=? AND m.id=? AND m.active=1
      AND s.enabled=1 AND s.grant_revision=?)`;
  const authValues = [input.identity.issuer, input.identity.subject, businessId, input.context.membershipId, input.context.grantRevision];
  const draftJson = JSON.stringify(input.draft);
  const revisionGate = input.create ? "" : " AND EXISTS(SELECT 1 FROM page_schedule_drafts d WHERE d.schedule_id=? AND d.revision=?)";
  const revisionValues = input.create ? [] : [input.scheduleId, input.body.expectedScheduleRevision as number];
  const job = input.create
    ? input.db.prepare(`INSERT INTO page_schedule_jobs(
        id,business_id,page_id,schedule_type,state,generation,timezone,all_day,
        starts_local,starts_offset_minutes,starts_at_utc,ends_local,ends_offset_minutes,ends_at_utc,
        recurrence_json,payload_json,revision,created_by_subject,updated_at)
      SELECT ?,?,?,?,'draft',1,?,?,?,?,?,?,?,?,?,'{}',0,?,?
      WHERE ${authGate} AND NOT EXISTS(
        SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=?)`)
      .bind(input.scheduleId,businessId,input.pageId,input.draft.type,input.draft.timezone,input.draft.allDay?1:0,input.draft.startsLocal,input.draft.startsOffsetMinutes,input.draft.startsAtUtc,input.draft.endsLocal,input.draft.endsOffsetMinutes,input.draft.endsAtUtc,input.draft.recurrence===null?null:JSON.stringify(input.draft.recurrence),input.identity.subject,input.now,...authValues,input.identity.subject,input.operation,input.idempotencyKey)
    : input.db.prepare(`UPDATE page_schedule_jobs SET updated_at=? WHERE id=? AND page_id=? AND business_id=? AND EXISTS(SELECT 1 FROM page_schedule_drafts d WHERE d.schedule_id=? AND d.revision=?) AND ${authGate}`)
      .bind(input.now,input.scheduleId,input.pageId,businessId,input.scheduleId,input.body.expectedScheduleRevision as number,...authValues);
  const draft = input.create
    ? input.db.prepare(`INSERT INTO page_schedule_drafts(schedule_id,revision,draft_json,updated_by_subject,updated_at)
      SELECT ?,0,?,?,? WHERE ${authGate} AND EXISTS(SELECT 1 FROM page_schedule_jobs WHERE id=? AND page_id=? AND business_id=?)`)
      .bind(input.scheduleId,draftJson,input.identity.subject,input.now,...authValues,input.scheduleId,input.pageId,businessId)
    : input.db.prepare(`UPDATE page_schedule_drafts SET revision=?,draft_json=?,updated_by_subject=?,updated_at=?
      WHERE schedule_id=? AND revision=? AND ${authGate}`)
      .bind(input.revision,draftJson,input.identity.subject,input.now,input.scheduleId,input.body.expectedScheduleRevision as number,...authValues);
  return [job,draft,
    input.db.prepare(`INSERT INTO owner_operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM page_schedule_drafts WHERE schedule_id=? AND revision=?)`)
      .bind(input.identity.subject,input.operation,input.idempotencyKey,input.fingerprint,input.operationId,input.scheduleId,JSON.stringify(input.result),input.now,input.scheduleId,input.revision),
    input.db.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'owner.schedule_draft_saved','schedule',?,?,? WHERE EXISTS(SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND request_fingerprint=?)`)
      .bind(crypto.randomUUID(),input.identity.subject,input.scheduleId,JSON.stringify({businessId,pageId:input.pageId,type:input.draft.type,revision:input.revision}),input.now,input.identity.subject,input.operation,input.idempotencyKey,input.fingerprint)];
}

async function cancelSchedule(input: {
  request: Request; db: D1Database; identity: OwnerAccessIdentity; pageId: string; scheduleId?: string;
}): Promise<ScheduleServiceResult> {
  const body = await jsonBody(input.request);
  if (!input.scheduleId || !body || !isRevisionSet(body.expectedRevisions) || !isInteger(body.expectedScheduleRevision)
    || !isInteger(body.expectedGeneration) || typeof body.businessId !== "string") return failure("invalid_request", 400);
  return saveScheduleTransition(input, body, "cancel");
}

async function publishSchedule(input: {
  request: Request; db: D1Database; identity: OwnerAccessIdentity; pageId: string; scheduleId?: string;
}): Promise<ScheduleServiceResult> {
  const body = await jsonBody(input.request);
  if (!input.scheduleId || !body || !isRevisionSet(body.expectedRevisions) || !isInteger(body.expectedScheduleRevision)
    || !isInteger(body.expectedGeneration) || typeof body.businessId !== "string") return failure("invalid_request", 400);
  return saveScheduleTransition(input, body, "publish");
}

async function saveScheduleTransition(
  input: { request: Request; db: D1Database; identity: OwnerAccessIdentity; pageId: string; scheduleId?: string },
  body: Record<string, unknown>,
  transition: "publish" | "cancel",
): Promise<ScheduleServiceResult> {
  const idempotencyKey = input.request.headers.get("idempotency-key") ?? "";
  if (!idempotencyKey || idempotencyKey.length > 160) return failure("idempotency_key_required", 400);
  const businessId = body.businessId as string;
  const schedule = input.scheduleId ? await loadSchedule(input.db, input.scheduleId, input.pageId, businessId) : null;
  if (!schedule) return failure("not_found", 404);
  const fingerprint = await fingerprintRequest({ pageId: input.pageId, scheduleId: input.scheduleId, transition, body });
  const operation = transition === "publish" ? "owner.publish_schedule" : "owner.cancel_schedule";
  const prior = await readReceipt(input.db, input.identity.subject, operation, idempotencyKey);
  const draft = transition === "publish" ? parseDraft(schedule.draftJson) : schedule;
  if (transition === "publish" && !draft) return failure("invalid_schedule", 409);
  const selected = draft ?? schedule;
  const capability = CAPABILITY_BY_TYPE[prior ? schedule.type : selected.type];
  const authorizationInput = {
    db: input.db, identity: input.identity, businessId, pageId: input.pageId,
    requiredCapabilities: [capability.capability, "page:publish"] as OwnerPageCapability[], requiredModuleId: capability.module,
  };
  const authorization = prior
    ? await authorizeOwnerPageOperation({ ...authorizationInput, operation: "read" })
    : await authorizeOwnerPageOperation({
      ...authorizationInput, operation: "mutation", expectedRevisions: body.expectedRevisions as OwnerExpectedRevisions,
    });
  if (!authorization.ok) return authorizationFailure(authorization.code);
  if (prior) return replayReceipt(prior, fingerprint);
  if (schedule.draftRevision !== body.expectedScheduleRevision) return failure("revision_conflict", 409);
  if (scheduleGeneration(schedule) !== body.expectedGeneration) return failure("stale_generation", 409);
  const revisionState = await loadPageScheduleRevision(input.db, input.pageId, businessId);
  if (!revisionState) return failure("storage_unavailable", 503);
  const nextPageScheduleRevision = revisionState.revision + 1;
  const nextGeneration = scheduleGeneration(schedule) + 1;
  const acceptedSchedules = await loadAcceptedSchedules(input.db, input.pageId, businessId, input.scheduleId!);
  if (transition === "publish") acceptedSchedules.push({ scheduleId: input.scheduleId!, generation: nextGeneration, ...selected });
  if (!validateScheduleSet(acceptedSchedules)) return failure("schedule_conflict", 409);
  const now = new Date().toISOString();
  const operationId = crypto.randomUUID();
  const prepared = await prepareOwnerPublicationCandidate({
    db: input.db, identity: input.identity, businessId, pageId: input.pageId,
    expectedRevisions: body.expectedRevisions as OwnerExpectedRevisions, idempotencyKey,
    operationId: () => operationId,
    allowScheduleBaseline: true,
    catalogPublicationMode: "preserve",
  });
  if (!prepared.ok) return failure(prepared.code, prepared.code === "revision_conflict" ? 409 : 400);
  const approved = JSON.stringify({
    version: 1, businessId, pageId: input.pageId, ownerTimezone: selected.timezone,
    acceptedScheduleRevision: nextPageScheduleRevision, snapshot: prepared.sourceSnapshot,
    schedules: acceptedSchedules.map(({ scheduleId, generation, ...value }) => ({ scheduleId, generation, ...value })),
  });
  if (new TextEncoder().encode(approved).byteLength > 262144) return failure("invalid_schedule", 413);
  const acceptedGeneration = JSON.stringify({
    version: 1, scheduleId: input.scheduleId, generation: nextGeneration, type: selected.type,
    timezone: selected.timezone, allDay: selected.allDay, startsLocal: selected.startsLocal,
    startsOffsetMinutes: selected.startsOffsetMinutes, startsAtUtc: selected.startsAtUtc,
    endsLocal: selected.endsLocal, endsOffsetMinutes: selected.endsOffsetMinutes,
    endsAtUtc: selected.endsAtUtc, recurrence: selected.recurrence, payload: selected.payload,
  });
  const work = scheduleBoundaries(selected, transition, now).map((entry) => ({
    ...entry,
    id: `${input.scheduleId}:${nextGeneration}:${entry.transition}:${entry.dueAtUtc}`,
    operationId: `schedule:${input.scheduleId}:${nextGeneration}:${entry.transition}:${entry.dueAtUtc}`,
  }));
  const resultBody = {
    ok: true, scheduleId: input.scheduleId, generation: nextGeneration,
    state: transition === "cancel" ? "cancelled" : "scheduled",
    candidateId: prepared.candidateId, operationId, replayed: false,
  };
  const statements = [
    ...prepared.statements,
    ...acceptedScheduleStatements(input.db, {
      businessId, pageId: input.pageId, schedule, selected, transition, generation: nextGeneration,
      acceptedRevision: nextPageScheduleRevision, previousAcceptedRevision: revisionState.revision,
      ownerTimezone: selected.timezone, candidateId: prepared.candidateId, approved, acceptedGeneration, subject: input.identity.subject,
      now, expectedScheduleRevision: schedule.draftRevision, draftJson: JSON.stringify(selected), work,
      acceptedSchedules, identity: input.identity, membershipId: authorization.context.membershipId,
      expectedRevisions: body.expectedRevisions as OwnerExpectedRevisions, requiredCapability: capability.capability,
      requiredModule: capability.module, businessRevision: prepared.businessRevision,
    }),
    input.db.prepare(`INSERT INTO owner_operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM page_schedule_generations WHERE schedule_id=? AND generation=? AND candidate_id=?)`)
      .bind(input.identity.subject,operation,idempotencyKey,fingerprint,operationId,input.scheduleId,JSON.stringify(resultBody),now,input.scheduleId,nextGeneration,prepared.candidateId),
    input.db.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'owner.schedule_accepted','schedule',?,?,? WHERE EXISTS(SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=? AND request_fingerprint=?)`)
      .bind(operationId,input.identity.subject,input.scheduleId,JSON.stringify({businessId,pageId:input.pageId,generation:nextGeneration,acceptedScheduleRevision:nextPageScheduleRevision,transition}),now,input.identity.subject,operation,idempotencyKey,fingerprint),
  ];
  return runScheduleBatch(input.db, statements, resultBody, input.identity.subject, operation, idempotencyKey, fingerprint);
}

function acceptedScheduleStatements(db: D1Database, input: {
  businessId: string; pageId: string; schedule: ScheduleRow; selected: ScheduleDraft; transition: "publish"|"cancel";
  generation: number; acceptedRevision: number; previousAcceptedRevision: number; ownerTimezone: string;
  candidateId: string; approved: string; acceptedGeneration: string; subject: string; now: string; expectedScheduleRevision: number;
  draftJson: string; acceptedSchedules: Array<Record<string,unknown>>;
  identity: OwnerAccessIdentity; membershipId: string; expectedRevisions: OwnerExpectedRevisions;
  requiredCapability: OwnerPageCapability; requiredModule: string;
  businessRevision: number;
  work: Array<ScheduleBoundary & { id: string; operationId: string }>;
}): D1PreparedStatement[] {
  const authorized = `EXISTS(SELECT 1 FROM owner_identities i JOIN owner_memberships m ON m.identity_id=i.id
    JOIN owner_service_settings s ON s.business_id=m.business_id
    WHERE i.issuer=? AND i.subject=? AND i.active=1 AND m.id=? AND m.business_id=? AND m.active=1
      AND s.enabled=1 AND s.grant_revision=?
      AND EXISTS(SELECT 1 FROM business_pages p WHERE p.id=? AND p.business_id=? AND p.draft_revision=?)
      AND COALESCE((SELECT revision FROM page_assignment_revisions WHERE page_id=? AND business_id=?),0)=?
      AND (m.role='owner' OR EXISTS(SELECT 1 FROM owner_page_grants g WHERE g.membership_id=m.id AND g.page_id=? AND g.business_id=? AND g.capability=?))
      AND EXISTS(SELECT 1 FROM page_module_assignments a WHERE a.page_id=? AND a.business_id=? AND a.module_id=? AND a.assigned=1))`;
  const authorizationValues = [input.identity.issuer,input.identity.subject,input.membershipId,input.businessId,
    input.expectedRevisions.grant,input.pageId,input.businessId,input.expectedRevisions.page,input.pageId,input.businessId,
    input.expectedRevisions.assignment,input.pageId,input.businessId,input.requiredCapability,input.pageId,input.businessId,input.requiredModule];
  const initializePageRevision = db.prepare(`INSERT INTO page_schedule_pages(page_id,business_id,accepted_revision,updated_at)
    SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM page_schedule_pages WHERE page_id=?) AND ${authorized}`)
    .bind(input.pageId,input.businessId,input.previousAcceptedRevision,input.now,input.pageId,...authorizationValues);
  const pageRevision = db.prepare(`UPDATE page_schedule_pages SET accepted_revision=?,updated_at=?
    WHERE page_id=? AND business_id=? AND accepted_revision=?
      AND ${authorized} AND EXISTS(SELECT 1 FROM page_schedule_jobs WHERE id=? AND page_id=? AND business_id=? AND generation=? AND EXISTS(SELECT 1 FROM page_schedule_drafts WHERE schedule_id=? AND revision=?))`)
    .bind(input.acceptedRevision,input.now,input.pageId,input.businessId,input.previousAcceptedRevision,
      ...authorizationValues,input.schedule.id,input.pageId,input.businessId,input.schedule.generation,input.schedule.id,input.expectedScheduleRevision);
  const jobUpdate = db.prepare(`UPDATE page_schedule_jobs SET state=?,generation=?,timezone=?,all_day=?,starts_local=?,starts_offset_minutes=?,starts_at_utc=?,ends_local=?,ends_offset_minutes=?,ends_at_utc=?,recurrence_json=?,payload_json=?,revision=revision+1,updated_at=?
    WHERE id=? AND page_id=? AND business_id=? AND generation=? AND EXISTS(SELECT 1 FROM page_schedule_drafts d WHERE d.schedule_id=? AND d.revision=?)
      AND EXISTS(SELECT 1 FROM page_schedule_pages pg WHERE pg.page_id=? AND pg.accepted_revision=?)`)
    .bind(input.transition === "cancel" ? "cancelled" : "scheduled",input.generation,input.ownerTimezone,input.selected.allDay?1:0,input.selected.startsLocal,input.selected.startsOffsetMinutes,input.selected.startsAtUtc,input.selected.endsLocal,input.selected.endsOffsetMinutes,input.selected.endsAtUtc,input.selected.recurrence===null?null:JSON.stringify(input.selected.recurrence),JSON.stringify(input.selected.payload),input.now,input.schedule.id,input.pageId,input.businessId,input.schedule.generation,input.schedule.id,input.expectedScheduleRevision,input.pageId,input.acceptedRevision);
  const generation = db.prepare(`INSERT INTO page_schedule_generations(schedule_id,generation,business_id,page_id,owner_timezone,candidate_id,accepted_schedule_revision,approved_json,accepted_at,accepted_by_subject)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM page_schedule_pages WHERE page_id=? AND accepted_revision=?)`)
    .bind(input.schedule.id,input.generation,input.businessId,input.pageId,input.ownerTimezone,input.candidateId,input.acceptedRevision,input.approved,input.now,input.subject,input.pageId,input.acceptedRevision);
  const pageSnapshot = db.prepare(`INSERT INTO page_schedule_page_generations(page_id,business_id,accepted_revision,owner_timezone,baseline_candidate_id,business_revision,page_revision,draft_revision,grant_revision,assignment_revision,approved_json,accepted_by_subject,accepted_at)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM page_schedule_pages WHERE page_id=? AND accepted_revision=?)`)
    .bind(input.pageId,input.businessId,input.acceptedRevision,input.ownerTimezone,input.candidateId,
      input.businessRevision,input.expectedRevisions.page,input.expectedRevisions.draft,input.expectedRevisions.grant,
      input.expectedRevisions.assignment,input.approved,input.subject,input.now,input.pageId,input.acceptedRevision);
  const rebindPending = db.prepare(`UPDATE page_schedule_work SET accepted_schedule_revision=?,candidate_id=NULL
    WHERE schedule_id IN (SELECT id FROM page_schedule_jobs WHERE page_id=? AND business_id=?)
      AND state='pending' AND accepted_schedule_revision=?
      AND EXISTS(SELECT 1 FROM page_schedule_page_generations WHERE page_id=? AND accepted_revision=?)`)
    .bind(input.acceptedRevision,input.pageId,input.businessId,input.previousAcceptedRevision,input.pageId,input.acceptedRevision);
  const work = input.work.map((entry) => db.prepare(`INSERT INTO page_schedule_work(id,schedule_id,generation,transition,due_at_utc,state,operation_id,created_at,candidate_id,priority,accepted_schedule_revision)
    SELECT ?,?,?,?,?,'pending',?,?,NULL,?,? WHERE EXISTS(SELECT 1 FROM page_schedule_page_generations WHERE page_id=? AND accepted_revision=?)`)
    .bind(entry.id,input.schedule.id,input.generation,entry.transition,entry.dueAtUtc,entry.operationId,input.now,entry.priority,input.acceptedRevision,input.pageId,input.acceptedRevision));
  return [initializePageRevision,pageRevision,pageSnapshot,rebindPending,jobUpdate,generation,...work];
}

type ScheduleBoundary = {
  transition: "start" | "end" | "cancel" | "reconcile";
  priority: "deactivation" | "normal";
  dueAtUtc: string;
};

function scheduleBoundaries(schedule: ScheduleDraft, operation: "publish" | "cancel", now: string): ScheduleBoundary[] {
  if (operation === "cancel") return [{ transition: "cancel", priority: "deactivation", dueAtUtc: now }];
  if (!schedule.startsAtUtc || !schedule.endsAtUtc || schedule.endsAtUtc <= now) {
    return [{ transition: "reconcile", priority: "normal", dueAtUtc: now }];
  }
  const startPriority = schedule.type === "availability_override" && schedule.payload.state === "closed" ? "deactivation" : "normal";
  return [
    { transition: "start", priority: startPriority, dueAtUtc: schedule.startsAtUtc > now ? schedule.startsAtUtc : now },
    { transition: "end", priority: "normal", dueAtUtc: schedule.endsAtUtc },
  ];
}

function validateScheduleSet(schedules: readonly Record<string, unknown>[]): boolean {
  const overrides = schedules.filter((schedule) => schedule.type === "availability_override")
    .map((schedule) => ({ active: schedule.state !== "cancelled" }));
  if (!validateSingleActiveOverride(overrides)) return false;
  const offers = schedules.filter((schedule) => schedule.type === "offer").map((schedule) => ({
    id: String(schedule.scheduleId), startsAt: String(schedule.startsAtUtc ?? ""), endsAt: String(schedule.endsAtUtc ?? ""),
    eligibleProductIds: Array.isArray((schedule.payload as Record<string, unknown> | null)?.eligibleProductIds)
      ? (schedule.payload as Record<string, unknown>).eligibleProductIds as string[] : [],
  }));
  return findOfferOverlaps(offers).length === 0;
}

async function loadPageScheduleRevision(db: D1Database, pageId: string, businessId: string): Promise<{revision:number}|null> {
  const row = await db.prepare("SELECT accepted_revision AS revision FROM page_schedule_pages WHERE page_id=? AND business_id=?")
    .bind(pageId,businessId).first<{revision:number}>();
  return row ?? { revision:0 };
}

async function loadAcceptedSchedules(db: D1Database, pageId: string, businessId: string, replacingId: string) {
  const rows = await db.prepare(`SELECT j.id AS scheduleId,j.schedule_type AS type,j.generation,j.timezone,j.all_day AS allDay,
      j.starts_local AS startsLocal,j.starts_offset_minutes AS startsOffsetMinutes,j.starts_at_utc AS startsAtUtc,
      j.ends_local AS endsLocal,j.ends_offset_minutes AS endsOffsetMinutes,j.ends_at_utc AS endsAtUtc,
      j.recurrence_json AS recurrenceJson,j.payload_json AS payloadJson
    FROM page_schedule_jobs j JOIN page_schedule_generations g ON g.schedule_id=j.id AND g.generation=j.generation
    WHERE j.page_id=? AND j.business_id=? AND j.state IN ('scheduled','live') AND j.id<>? ORDER BY j.id`)
    .bind(pageId,businessId,replacingId).all<Record<string,unknown>>();
  if (!rows.success) throw new Error("schedule_set_unavailable");
  return (rows.results??[]).map((row) => ({
    scheduleId:String(row.scheduleId),generation:Number(row.generation),type:row.type as ScheduleType,
    timezone:String(row.timezone),allDay:Number(row.allDay)===1,startsLocal:row.startsLocal as string|null,
    startsOffsetMinutes:row.startsOffsetMinutes as number|null,startsAtUtc:row.startsAtUtc as string|null,
    endsLocal:row.endsLocal as string|null,endsOffsetMinutes:row.endsOffsetMinutes as number|null,
    endsAtUtc:row.endsAtUtc as string|null,recurrence:parseJson(row.recurrenceJson),payload:parseRecord(row.payloadJson),
  }));
}

export function applyAcceptedScheduleProjection(
  approvedJson: string,
  now: string,
): PublicationSnapshotInput | null {
  let accepted: { version: number; snapshot: PublicationSnapshotInput; schedules: Array<Record<string, unknown>> };
  try {
    accepted = JSON.parse(approvedJson) as typeof accepted;
  } catch {
    return null;
  }
  if (accepted.version !== 1 || !accepted.snapshot || !Array.isArray(accepted.schedules)) return null;
  return projectAcceptedScheduleSnapshot(accepted.snapshot, accepted.schedules, now);
}

async function validateDraft(db: D1Database, pageId: string, businessId: string, raw: unknown): Promise<{ ok: true; value: ScheduleDraft } | { ok: false; code: ScheduleErrorCode; status: number }> {
  if (!isRecord(raw) || !isScheduleType(raw.type) || typeof raw.allDay !== "boolean" || !isRecord(raw.payload)) return { ok: false, code: "invalid_schedule", status: 400 };
  const page = await db.prepare("SELECT owner_timezone AS timezone FROM business_pages WHERE id=? AND business_id=?")
    .bind(pageId,businessId).first<{ timezone: string | null }>();
  if (!page) return { ok: false, code: "not_found", status: 404 };
  const timezone = canonicalizeIanaTimezone(page.timezone ?? "");
  if (!timezone) return { ok: false, code: "timezone_unavailable", status: 409 };
  const localTimes = resolveScheduleTimes(raw, timezone);
  if (!localTimes.ok) return localTimes;
  const recurrence = raw.type === "weekly_hours" ? raw.recurrence : null;
  if (raw.type === "weekly_hours" && (!Array.isArray(recurrence) || !validateRecurringHours(recurrence as never))) return { ok: false, code: "invalid_schedule", status: 400 };
  if (raw.type !== "weekly_hours" && recurrence !== undefined && recurrence !== null) return { ok: false, code: "invalid_schedule", status: 400 };
  const payloadJson = JSON.stringify(raw.payload);
  if (new TextEncoder().encode(payloadJson).byteLength > 60000) return { ok: false, code: "invalid_schedule", status: 413 };
  const payload = { ...raw.payload };
  if (raw.type === "offer" && (!Array.isArray(payload.eligibleProductIds) || !payload.eligibleProductIds.length
    || payload.eligibleProductIds.length > 100 || !payload.eligibleProductIds.every((id) => typeof id === "string"))) return { ok: false, code: "invalid_schedule", status: 400 };
  return { ok: true, value: { type: raw.type, timezone, allDay: raw.allDay, ...localTimes.value, recurrence, payload } };
}

function resolveScheduleTimes(raw: Record<string, unknown>, timezone: string): { ok: true; value: Pick<ScheduleDraft,"startsLocal"|"startsOffsetMinutes"|"startsAtUtc"|"endsLocal"|"endsOffsetMinutes"|"endsAtUtc"> } | { ok: false; code: ScheduleErrorCode; status: number } {
  if (raw.type === "weekly_hours") return { ok: true, value: { startsLocal:null,startsOffsetMinutes:null,startsAtUtc:null,endsLocal:null,endsOffsetMinutes:null,endsAtUtc:null } };
  if (typeof raw.startsLocal !== "string" || typeof raw.endsLocal !== "string") return { ok: false, code:"invalid_schedule",status:400 };
  const startValidity = classifyLocalDateTime({ local:raw.startsLocal, timezone, ...(isInteger(raw.startsOffsetMinutes)?{offsetMinutes:raw.startsOffsetMinutes}:{}) });
  const endValidity = classifyLocalDateTime({ local:raw.endsLocal, timezone, ...(isInteger(raw.endsOffsetMinutes)?{offsetMinutes:raw.endsOffsetMinutes}:{}) });
  const invalidValidity = [startValidity, endValidity].find((validity) => validity !== "resolved");
  if (invalidValidity) return { ok: false, code: invalidValidity === "dst_gap" ? "dst_gap" : invalidValidity === "dst_ambiguous" ? "dst_ambiguous" : "local_time_invalid",status:400 };
  const start = resolveLocalDateTime({ local:raw.startsLocal, timezone, ...(isInteger(raw.startsOffsetMinutes)?{offsetMinutes:raw.startsOffsetMinutes}:{}) });
  const end = resolveLocalDateTime({ local:raw.endsLocal, timezone, ...(isInteger(raw.endsOffsetMinutes)?{offsetMinutes:raw.endsOffsetMinutes}:{}) });
  if (!start || !end) return { ok: false, code:"local_time_invalid",status:400 };
  if (Date.parse(start.instant) >= Date.parse(end.instant)) return { ok: false, code:"invalid_schedule",status:400 };
  return { ok:true,value:{startsLocal:start.local,startsOffsetMinutes:start.offsetMinutes,startsAtUtc:start.instant,endsLocal:end.local,endsOffsetMinutes:end.offsetMinutes,endsAtUtc:end.instant} };
}

async function loadSchedule(db: D1Database, scheduleId: string, pageId: string, businessId: string): Promise<ScheduleRow | null> {
  const row = await db.prepare(`SELECT ${SCHEDULE_COLUMNS} FROM page_schedule_jobs j LEFT JOIN page_schedule_drafts d ON d.schedule_id=j.id
    WHERE j.id=? AND j.page_id=? AND j.business_id=?`).bind(scheduleId,pageId,businessId).first<Record<string, unknown>>();
  return row ? parseScheduleRow(row) : null;
}

function parseScheduleRow(row: Record<string, unknown>): ScheduleRow {
  let payload: Record<string, unknown> = {};
  let recurrence: unknown = null;
  try { payload = JSON.parse(String(row.payloadJson)) as Record<string, unknown>; } catch { payload = {}; }
  try { recurrence = row.recurrenceJson === null ? null : JSON.parse(String(row.recurrenceJson)); } catch { recurrence = null; }
  return { id:String(row.id),type:row.type as ScheduleType,state:String(row.state),generation:Number(row.generation),revision:Number(row.revision),timezone:String(row.timezone),allDay:Number(row.allDay)===1,startsLocal:row.startsLocal as string|null,startsOffsetMinutes:row.startsOffsetMinutes as number|null,startsAtUtc:row.startsAtUtc as string|null,endsLocal:row.endsLocal as string|null,endsOffsetMinutes:row.endsOffsetMinutes as number|null,endsAtUtc:row.endsAtUtc as string|null,recurrence,payload,draftRevision:Number(row.draftRevision??0),draftJson:row.draftJson as string|null,nextTransitionUtc:row.nextTransitionUtc as string|null };
}

function parseDraft(draftJson: string | null): ScheduleDraft | null {
  if (!draftJson) return null;
  const draft = parseRecord(draftJson);
  if (!draft || !isScheduleType(draft.type) || typeof draft.timezone !== "string" || !isRecord(draft.payload)) return null;
  return draft as unknown as ScheduleDraft;
}

function scheduleGeneration(schedule: ScheduleRow): number {
  return schedule.generation;
}

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return null;
  try { return JSON.parse(value); } catch { return null; }
}

function parseRecord(value: unknown): Record<string, unknown> | null {
  const parsed = typeof value === "string" ? parseJson(value) : value;
  return isRecord(parsed) ? parsed : null;
}

function projectSchedule(schedule: ScheduleRow): Record<string, unknown> {
  let draft: unknown = null;
  try { draft = schedule.draftJson ? JSON.parse(schedule.draftJson) : null; } catch { draft = null; }
  return { id:schedule.id,type:schedule.type,state:schedule.state,generation:schedule.generation,revision:schedule.draftRevision,timezone:schedule.timezone,allDay:schedule.allDay,startsLocal:schedule.startsLocal,startsOffsetMinutes:schedule.startsOffsetMinutes,startsAtUtc:schedule.startsAtUtc,endsLocal:schedule.endsLocal,endsOffsetMinutes:schedule.endsOffsetMinutes,endsAtUtc:schedule.endsAtUtc,recurrence:schedule.recurrence,payload:schedule.payload,draft,nextTransitionUtc:schedule.nextTransitionUtc };
}

async function jsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const body: unknown = await request.json().catch(() => null);
  return isRecord(body) ? body : null;
}

function isRevisionSet(value: unknown): value is OwnerExpectedRevisions {
  return isRecord(value) && isInteger(value.draft) && isInteger(value.page) && isInteger(value.grant) && isInteger(value.assignment);
}

function isInteger(value: unknown): value is number { return Number.isSafeInteger(value) && Number(value) >= 0; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function isScheduleType(value: unknown): value is ScheduleType { return value === "weekly_hours" || value === "availability_override" || value === "announcement" || value === "offer"; }

async function fingerprintRequest(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2,"0")).join("");
}

type Receipt = { fingerprint: string; result: string };
async function readReceipt(db: D1Database, actorSubject: string, operation: string, key: string): Promise<Receipt|null> {
  return db.prepare("SELECT request_fingerprint AS fingerprint,result_json AS result FROM owner_operation_receipts WHERE actor_subject=? AND operation=? AND idempotency_key=?")
    .bind(actorSubject,operation,key).first<Receipt>();
}

function replayReceipt(receipt: Receipt, fingerprint: string): ScheduleServiceResult {
  if (receipt.fingerprint !== fingerprint) return failure("idempotency_conflict",409);
  try { return { status:200,body:{...(JSON.parse(receipt.result) as Record<string,unknown>),replayed:true} }; }
  catch { return failure("storage_unavailable",503); }
}

async function runScheduleBatch(db: D1Database, statements: D1PreparedStatement[], result: Record<string, unknown>, actorSubject: string, operation: string, key: string, fingerprint: string): Promise<ScheduleServiceResult> {
  try {
    const batch = await db.batch(statements);
    if (batch.every((entry) => entry.success && entry.meta.changes === 1)) return { status:201,body:result };
    const receipt = await readReceipt(db,actorSubject,operation,key);
    if (receipt) {
      if (receipt.fingerprint !== fingerprint) return failure("idempotency_conflict",409);
      try { return { status:201, body: JSON.parse(receipt.result) as Record<string, unknown> }; }
      catch { return failure("storage_unavailable",503); }
    }
    return failure("revision_conflict",409);
  } catch {
    const receipt = await readReceipt(db,actorSubject,operation,key).catch(() => null);
    return receipt ? replayReceipt(receipt,fingerprint) : failure("storage_unavailable",503);
  }
}

function authorizationFailure(code: string): ScheduleServiceResult {
  if (code === "service_disabled") return failure(code,403);
  if (code === "forbidden" || code === "module_unassigned") return failure("forbidden",403);
  if (code === "revision_conflict") return failure(code,409);
  if (code === "page_not_found") return failure("not_found",404);
  return failure("storage_unavailable",503);
}

function failure(error: string, status: number): ScheduleServiceResult { return { status,body:{error} }; }
function response(result: ScheduleServiceResult): Response { return new Response(JSON.stringify(result.body),{status:result.status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"private, no-store, max-age=0"}}); }
