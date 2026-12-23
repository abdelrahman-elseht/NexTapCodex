import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { DomainError } from "./errors";

export type CardState = "inactive" | "active" | "disabled" | "retired";

export interface AssignCardInput {
  actorId: string;
  businessId: string;
  cardId: string;
  pageId: string;
  expectedRevision: number;
  reason: string;
}

export interface ChangeCardStateInput {
  actorId: string;
  businessId: string;
  cardId: string;
  state: "inactive" | "disabled" | "retired";
  expectedRevision: number;
  reason: string;
}

export interface CardMutationResult {
  cardId: string;
  state: CardState;
  assignedPageId: string | null;
  revision: number;
}

interface CardRow extends CardMutationResult {
  businessId: string;
}

function opaqueId(): string {
  return crypto.randomUUID();
}

async function readCard(db: D1Database, cardId: string, businessId: string): Promise<CardRow | null> {
  return db.prepare(`SELECT c.id AS cardId, b.business_id AS businessId, c.state,
      c.assigned_page_id AS assignedPageId, c.revision
    FROM cards c JOIN card_batches b ON b.id = c.batch_id
    WHERE c.id = ? AND b.business_id = ?`).bind(cardId, businessId).first<CardRow>();
}

function mutationStatements(
  db: D1Database,
  card: CardRow,
  actorId: string,
  state: CardState,
  pageId: string | null,
  operation: "assigned" | "reassigned" | "activated" | "deactivated" | "disabled" | "retired",
  expectedRevision: number,
  reason: string,
): D1PreparedStatement[] {
  const now = new Date().toISOString();
  const operationId = opaqueId();
  const historyId = opaqueId();
  const update = db.prepare(`UPDATE cards SET state = ?, assigned_page_id = ?, revision = revision + 1,
      updated_at = ?, last_operation_id = ?
    WHERE id = ? AND revision = ?`).bind(state, pageId, now, operationId, card.cardId, expectedRevision);
  const history = db.prepare(`INSERT INTO card_assignment_history
    (id, card_id, previous_page_id, next_page_id, operation, actor_id, created_at, reason)
    SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (
      SELECT 1 FROM cards WHERE id = ? AND last_operation_id = ?
    )`).bind(historyId, card.cardId, card.assignedPageId, pageId, operation, actorId, now, reason,
      card.cardId, operationId);
  const audit = db.prepare(`INSERT INTO audit_events
    (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
    SELECT ?, ?, ?, ?, 'card', ?, 'succeeded', ?, ? WHERE EXISTS (
      SELECT 1 FROM card_assignment_history WHERE id = ?
    )`).bind(opaqueId(), actorId, operation, card.businessId, card.cardId, JSON.stringify({ reason }), now, historyId);
  return [update, history, audit];
}

function validateReason(reason: string): void {
  if (!reason.trim() || reason.length > 500) throw new DomainError("invalid_card_reason", 400, "Card mutation reason must contain 1 to 500 characters");
}

// Preconditions: the caller has authorized staff inventory capability and verified the request's business scope.
export async function assignCard(db: D1Database, input: AssignCardInput): Promise<CardMutationResult> {
  validateReason(input.reason);
  const card = await readCard(db, input.cardId, input.businessId);
  if (!card) throw new DomainError("card_not_found", 404, "Card not found in business scope");
  if (card.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409, "Card revision conflict");
  if (card.state === "disabled" || card.state === "retired") throw new DomainError("card_assignment_ineligible", 409, "Card cannot be assigned in its current state");

  const page = await db.prepare(`SELECT p.id FROM business_pages p JOIN businesses b ON b.id = p.business_id
    JOIN page_publications pub ON pub.id = p.published_publication_id AND pub.page_id = p.id
    WHERE p.id = ? AND p.business_id = ? AND p.deleted_at IS NULL AND p.availability_state = 'available'
      AND b.status = 'active'`).bind(input.pageId, input.businessId).first<{ id: string }>();
  if (!page) throw new DomainError("card_assignment_ineligible", 409, "Page is not eligible for card assignment");

  const op = card.assignedPageId ? "reassigned" : "assigned";
  const statements = mutationStatements(db, card, input.actorId, "active", input.pageId, op, input.expectedRevision, input.reason);
  const results = await db.batch(statements);
  if (results[0]?.meta.changes !== 1) throw new DomainError("revision_conflict", 409, "Card revision conflict");
  return { cardId: card.cardId, state: "active", assignedPageId: input.pageId, revision: input.expectedRevision + 1 };
}

// Preconditions: the caller has authorized staff inventory capability and verified the request's business scope.
export async function changeCardState(db: D1Database, input: ChangeCardStateInput): Promise<CardMutationResult> {
  validateReason(input.reason);
  const card = await readCard(db, input.cardId, input.businessId);
  if (!card) throw new DomainError("card_not_found", 404, "Card not found in business scope");
  if (card.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409, "Card revision conflict");
  if (card.state === "retired") throw new DomainError("card_state_ineligible", 409, "Retired cards cannot change state");
  if (input.state === "inactive" && !card.assignedPageId) throw new DomainError("card_state_conflict", 409, "Card is already inactive");
  if (input.state === "disabled" && card.state === "disabled") throw new DomainError("card_state_conflict", 409, "Card is already disabled");

  const operation = input.state === "inactive" ? "deactivated" : input.state;
  const pageId = input.state === "inactive" ? null : card.assignedPageId;
  const results = await db.batch(mutationStatements(db, card, input.actorId, input.state, pageId, operation, input.expectedRevision, input.reason));
  if (results[0]?.meta.changes !== 1) throw new DomainError("revision_conflict", 409, "Card revision conflict");
  return { cardId: card.cardId, state: input.state, assignedPageId: pageId, revision: input.expectedRevision + 1 };
}

export interface CardResolution {
  pageId: string;
  businessId: string;
  slug: string;
}

// Resolves the public token against canonical D1 state. KV is never authoritative for card status or assignment.
export async function resolveCard(db: D1Database, token: string): Promise<CardResolution | null> {
  const card = await db.prepare(`SELECT c.assigned_page_id AS pageId, b.business_id AS businessId
    FROM cards c JOIN card_batches b ON b.id = c.batch_id
    WHERE c.token = ? AND c.state = 'active'`).bind(token)
    .first<{ pageId: string | null; businessId: string }>();
  if (!card?.pageId) return null;
  const page = await db.prepare(`SELECT p.slug, p.id AS pageId, p.business_id AS businessId FROM business_pages p
    JOIN businesses b ON b.id = p.business_id
    JOIN page_publications pub ON pub.id = p.published_publication_id AND pub.page_id = p.id
    WHERE p.id = ? AND p.business_id = ? AND p.deleted_at IS NULL AND p.availability_state = 'available'
      AND b.status = 'active'`).bind(card.pageId, card.businessId).first<{ pageId: string; businessId: string; slug: string }>();
  return page ?? null;
}
