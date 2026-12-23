import type { D1Database } from "@cloudflare/workers-types";

export interface CreateManufacturingBatchInput {
  actorId: string;
  businessId: string;
  quantity: number;
  idempotencyKey: string;
}

export interface ManufacturingBatchResult {
  batchId: string;
  batchCode: string;
  quantity: number;
  replayed: boolean;
}

export interface ManufacturingFile {
  path: string;
  contentType: string;
  body: string;
}

export interface ManufacturingExport {
  batch: ManufacturingBatchResult;
  files: ManufacturingFile[];
}

interface BatchRow {
  id: string;
  businessId: string;
  batchCode: string;
  quantity: number;
}

interface CardExportRow {
  token: string;
  serial: string;
  state: string;
}

function opaqueId(): string {
  return crypto.randomUUID();
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function csvField(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

// Preconditions: the caller has authorized staff inventory capability and verified the business scope.
export async function createManufacturingBatch(
  db: D1Database,
  input: CreateManufacturingBatchInput,
): Promise<ManufacturingBatchResult> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 1000) {
    throw new Error("Batch quantity must be an integer from 1 to 1000");
  }
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 200) {
    throw new Error("A valid idempotency key is required");
  }

  const requestHash = await sha256(JSON.stringify({ businessId: input.businessId, quantity: input.quantity }));
  const receipt = await db.prepare(`SELECT request_sha256 AS requestHash, response_json AS responseJson
    FROM operation_receipts WHERE actor_id = ? AND operation_id = 'manufacturing.batch.create' AND idempotency_key = ?`)
    .bind(input.actorId, input.idempotencyKey).first<{ requestHash: string; responseJson: string }>();
  if (receipt) {
    if (receipt.requestHash !== requestHash) throw new Error("Idempotency key was used for a different request");
    return { ...(JSON.parse(receipt.responseJson) as Omit<ManufacturingBatchResult, "replayed">), replayed: true };
  }

  const batchId = opaqueId();
  const batchCode = `BATCH-${batchId.replaceAll("-", "").toUpperCase()}`;
  const createdAt = new Date().toISOString();
  const response = { batchId, batchCode, quantity: input.quantity };
  const statements = [
    db.prepare(`INSERT INTO operation_receipts (actor_id, operation_id, idempotency_key, request_sha256, response_json, created_at)
      VALUES (?, 'manufacturing.batch.create', ?, ?, ?, ?)`).bind(input.actorId, input.idempotencyKey, requestHash, JSON.stringify(response), createdAt),
    db.prepare(`INSERT INTO card_batches (id, business_id, batch_code, quantity, created_by, created_at)
      VALUES (?, (SELECT id FROM businesses WHERE id = ? AND status = 'active'), ?, ?, ?, ?)`)
      .bind(batchId, input.businessId, batchCode, input.quantity, input.actorId, createdAt),
  ];
  for (let index = 1; index <= input.quantity; index += 1) {
    const serial = `${batchCode}-${String(index).padStart(4, "0")}`;
    statements.push(db.prepare(`INSERT INTO cards (id, batch_id, token, serial, state, assigned_page_id, revision, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'inactive', NULL, 1, ?, ?)`).bind(opaqueId(), batchId, randomToken(), serial, createdAt, createdAt));
  }
  const results = await db.batch(statements);
  if (results[1]?.meta.changes !== 1) throw new Error("Active business not found");
  return { ...response, replayed: false };
}

// Preconditions: the caller has authorized staff export capability and verified the business scope.
// QR rendering is supplied by the runtime adapter so this module owns data selection, not external delivery.
export async function exportManufacturingBatch(
  db: D1Database,
  input: { businessId: string; batchId: string; publicBaseUrl: string; renderQrSvg: (url: string) => string },
): Promise<ManufacturingExport> {
  const baseUrl = new URL(input.publicBaseUrl);
  if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
    throw new Error("Public base URL must be an HTTPS origin or path without credentials or query data");
  }
  const batch = await db.prepare(`SELECT id, business_id AS businessId, batch_code AS batchCode, quantity
    FROM card_batches WHERE id = ? AND business_id = ?`).bind(input.batchId, input.businessId).first<BatchRow>();
  if (!batch) throw new Error("Manufacturing batch not found in business scope");
  const cards = await db.prepare(`SELECT token, serial, state
    FROM cards WHERE batch_id = ? ORDER BY serial ASC`).bind(batch.id).all<CardExportRow>();
  if (cards.results.length !== batch.quantity) throw new Error("Manufacturing batch inventory is incomplete");

  const cardRows = cards.results.map((card) => {
    const url = new URL(`/c/${encodeURIComponent(card.token)}`, baseUrl).toString();
    return { card, url };
  });
  const csv = ["serial,token,url,state", ...cardRows.map(({ card, url }) =>
    [card.serial, card.token, url, card.state].map(csvField).join(","))].join("\r\n");
  const manifest = JSON.stringify({ batchId: batch.id, batchCode: batch.batchCode, quantity: batch.quantity,
    cards: cardRows.map(({ card, url }) => ({ serial: card.serial, url })) }, null, 2);
  const instructions = `Manufacturing batch ${batch.batchCode}\n\nPrint one QR code per serial using the matching SVG file. Encode the NFC tag with the URL in nfc.csv. Keep serial, QR, and NFC URL paired. Do not activate or assign cards during manufacture.\n`;
  const files: ManufacturingFile[] = [
    { path: "manifest.json", contentType: "application/json; charset=utf-8", body: manifest },
    { path: "nfc.csv", contentType: "text/csv; charset=utf-8", body: csv },
    { path: "print-instructions.txt", contentType: "text/plain; charset=utf-8", body: instructions },
  ];
  for (const { card, url } of cardRows) {
    const svg = input.renderQrSvg(url);
    if (!svg.trim().startsWith("<svg") || !svg.includes("</svg>")) throw new Error("QR renderer returned invalid SVG");
    files.push({ path: `qr/${encodeURIComponent(card.serial)}.svg`, contentType: "image/svg+xml", body: svg });
  }
  return { batch: { batchId: batch.id, batchCode: batch.batchCode, quantity: batch.quantity, replayed: false }, files };
}
