// Owns the local stand-in for a pager phone in the journey specs: a Web Push sink on 127.0.0.1 that decrypts what the Worker
// sends, and the direct D1 insert that connects it to a page. Excludes cashier UI driving (journey-cashier.ts) and the
// café builder (journey-helpers.ts).
//
// Why this exists: a guest order only succeeds when the Worker could deliver it to at least one pager phone. Locally the
// owner subscription route refuses any host that is not a real push service, and workerd cannot reach one. So the spec
// writes the subscription row into the Worker's local D1 file itself (path left by start-local-worker.mjs in
// current-persist-dir.txt) and points it at this sink, which answers 201 like a push service would.
import { createServer, type Server } from "node:http";
import { createDecipheriv, createECDH, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

export type PushOrder = {
  /** Raw payload the pager's service worker would receive (table, name, items, m, ph, ad, pr, o ...). */
  payload: Record<string, unknown>;
  receivedAtMs: number;
};

export type PushSink = {
  endpoint: string;
  p256dh: string;
  auth: string;
  received: PushOrder[];
  /** Answer the next pushes with this status (default 201). 404 or 410 makes the Worker delete the subscription. */
  setStatus(status: number): void;
  close(): Promise<void>;
};

const b64u = (bytes: Uint8Array | Buffer) => Buffer.from(bytes).toString("base64url");

/** Starts the sink with its own receiver key pair; the subscription fields to store are on the result. */
export async function startPushSink(): Promise<PushSink> {
  const receiver = createECDH("prime256v1");
  receiver.generateKeys();
  const receiverPublic = receiver.getPublicKey();
  const authSecret = randomBytes(16);
  const received: PushOrder[] = [];
  let status = 201;
  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      try {
        const payload = decryptAes128gcm(Buffer.concat(chunks), receiver, receiverPublic, authSecret);
        received.push({ payload: JSON.parse(payload) as Record<string, unknown>, receivedAtMs: Date.now() });
      } catch {
        received.push({ payload: { kind: "undecryptable" }, receivedAtMs: Date.now() });
      }
      response.statusCode = status;
      response.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Push sink did not bind.");
  return {
    endpoint: `http://127.0.0.1:${address.port}/push/${randomUUID()}`,
    p256dh: b64u(receiverPublic),
    auth: b64u(authSecret),
    received,
    setStatus: (next) => { status = next; },
    close: () => new Promise<void>((done) => { server.close(() => done()); server.closeAllConnections(); }),
  };
}

/** RFC 8291 (aes128gcm) decryption of one push body. */
function decryptAes128gcm(body: Buffer, receiver: ReturnType<typeof createECDH>, receiverPublic: Buffer, authSecret: Buffer): string {
  const salt = body.subarray(0, 16);
  const idLength = body[20] ?? 0;
  const senderPublic = body.subarray(21, 21 + idLength);
  const cipher = body.subarray(21 + idLength);
  const shared = receiver.computeSecret(senderPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), receiverPublic, senderPublic]);
  const prk = Buffer.from(hkdfSync("sha256", shared, authSecret, keyInfo, 32));
  const key = Buffer.from(hkdfSync("sha256", prk, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", prk, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const decipher = createDecipheriv("aes-128-gcm", key, nonce);
  decipher.setAuthTag(cipher.subarray(cipher.length - 16));
  const padded = Buffer.concat([decipher.update(cipher.subarray(0, cipher.length - 16)), decipher.final()]);
  let end = padded.length;
  while (end > 0 && padded[end - 1] === 0) end -= 1;
  return padded.subarray(0, end - 1).toString("utf8");
}

function persistDir(): string {
  const stateRoot = resolve(process.env.NEXTAP_E2E_STATE_DIR ?? resolve(process.cwd(), ".wrangler/e2e"));
  const marker = resolve(stateRoot, "current-persist-dir.txt");
  if (!existsSync(marker)) throw new Error(`Local Worker state marker missing: ${marker}. Start the suite through playwright.config.ts.`);
  return readFileSync(marker, "utf8").trim();
}

/** Opens the Worker's local D1 file (the one that has the pager table). Always close the handle. */
export function openLocalDb(): DatabaseSync {
  const folder = resolve(persistDir(), "v3/d1/miniflare-D1DatabaseObject");
  const files = readdirSync(folder).filter((name) => name.endsWith(".sqlite")).map((name) => resolve(folder, name))
    .sort((a, b) => statSync(b).size - statSync(a).size);
  for (const file of files) {
    const db = new DatabaseSync(file);
    db.exec("PRAGMA busy_timeout = 15000");
    const has = db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='pager_push_subscriptions'").get();
    if (has) return db;
    db.close();
  }
  throw new Error("No local D1 file with pager_push_subscriptions was found.");
}

/**
 * Connects the sink to a page as one pager phone. `tables` is the phone's table range ("1-5,8") or null for every table.
 * Call before the first guest order, or call PUT pager/settings after it (journey-helpers pagerBustCache) so the Worker's
 * 60 second subscription cache is dropped.
 */
export function connectSinkToPage(pageId: string, sink: Pick<PushSink, "endpoint" | "p256dh" | "auth">, options: { label?: string; tables?: string | null } = {}): string {
  const db = openLocalDb();
  try {
    const id = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO pager_push_subscriptions (id,page_id,endpoint,p256dh,auth,tables,label,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(id, pageId, sink.endpoint, sink.p256dh, sink.auth, options.tables ?? null, options.label ?? "E2E counter phone", now, now);
    return id;
  } finally {
    db.close();
  }
}

/** Counts the page's pager phones straight from D1 (to prove a 404/410 push removes the dead one). */
export function pagerPhoneCount(pageId: string): number {
  const db = openLocalDb();
  try {
    return (db.prepare("SELECT COUNT(*) AS n FROM pager_push_subscriptions WHERE page_id=?").get(pageId) as { n: number }).n;
  } finally {
    db.close();
  }
}

/** Waits until the sink holds at least `count` pushes (the Worker sends after it answers the guest). */
export async function waitForPushes(sink: PushSink, count: number, timeoutMs = 15_000): Promise<PushOrder[]> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (sink.received.length >= count) return sink.received;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`Expected ${count} pushes, the pager phone got ${sink.received.length}.`);
}

export type Collaborator = { identityId: string; membershipId: string; subject: string; email: string; headers: Record<string, string> };

/**
 * Seeds a collaborator (membership kind "staff") with page grants straight into D1, because an invitation token is never
 * returned locally. Returns the identity headers and the fences a collaborator's owner API calls carry (page grant revision 1).
 */
export function seedCollaborator(businessId: string, pageId: string, capabilities: string[], label = "collab"): Collaborator {
  const db = openLocalDb();
  try {
    const key = randomUUID().slice(0, 8);
    const subject = `${label}-${key}`;
    const email = `${label}-${key}@example.test`;
    const identityId = `owner-id-${key}`;
    const membershipId = `owner-mem-${key}`;
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,active,created_at,updated_at)
      VALUES (?,?,?,?,?,1,?,?)`).run(identityId, "https://nextap.cloudflareaccess.com", subject, email, email, now, now);
    db.prepare(`INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at)
      VALUES (?,?,?,'staff',1,1,?,?)`).run(membershipId, identityId, businessId, now, now);
    for (const capability of capabilities) {
      db.prepare(`INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at)
        VALUES (?,?,?,?,1,1,?)`).run(membershipId, businessId, pageId, capability, now);
    }
    return {
      identityId, membershipId, subject, email,
      headers: {
        "x-local-test-owner": subject, "x-local-test-owner-email": email, "x-owner-grant-revision": "1", "x-owner-service-revision": "1",
        "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "1",
        "x-owner-page-publish-module-revision": "1", "content-type": "application/json",
      },
    };
  } finally {
    db.close();
  }
}
