// Owns one person's messages running one at a time, in Telegram's order: a chat's state is read, then written whole
// (session.ts), so two quick taps handled together would lose one. The queue is telegram_updates itself, with no column of
// its own: received_at is the time, then, while the update needs a turn, a space and a mark with the Telegram user id:
//   "<iso>"          done, or never needed a turn (a stranger's message, an update the bot does not read)
//   "<iso> w<user>"  waiting since then        "<iso> r<user>"  running since then
// The time comes first, so the received_at index and the prune of old rows (links.ts) work as before. A mark older than
// STUCK_MS no longer counts, so a run that died frees its person by itself. The order is of the updates that have arrived.
// Excludes what a turn runs (routes/telegram-webhook.ts, conversation.ts).
import type { D1Database } from "@cloudflare/workers-types";

export const STUCK_MS = 120_000;
/** How long an update waits for its turn. Shortened by tests. */
export const turnWait = { maxMs: 45_000 };
const FIRST_WAIT_MS = 100, LONGEST_WAIT_MS = 1_000;
/** The mark is compared whole, from the character after the 24 of an ISO time: user 55 is never user 155. */
const MARK = "substr(received_at,25)";
const waiting = (userId: string) => ` w${userId}`, running = (userId: string) => ` r${userId}`;
const cutoff = (now: Date) => new Date(now.getTime() - STUCK_MS).toISOString();

/** Records an update, once: "seen" when it came before. One statement also decides who needs a turn: /start (`always`), a
 *  linked account, and an account with a turn open now (its /start may be linking it). Any other message is "plain". */
export async function receiveUpdate(db: D1Database, input: { updateId: number; userId: string | null; always: boolean; now: Date }): Promise<"seen" | "plain" | "turn"> {
  const at = input.now.toISOString(), user = input.userId ?? "";
  const saved = await db.prepare(`INSERT OR IGNORE INTO telegram_updates (update_id, received_at)
    SELECT ?1, CASE WHEN ?2=1 OR EXISTS (SELECT 1 FROM telegram_bot_links WHERE telegram_user_id=?3)
      OR EXISTS (SELECT 1 FROM telegram_updates WHERE received_at>=?4 AND ${MARK} IN (?5,?6)) THEN ?7||?5 ELSE ?7 END
    RETURNING received_at`)
    .bind(input.updateId, input.always ? 1 : 0, user, cutoff(input.now), waiting(user), running(user), at).first<string>("received_at");
  return saved === null ? "seen" : saved === at ? "plain" : "turn";
}

/** One atomic step: mine when nobody of this person's is running, and none that came before is still waiting. */
async function takeTurn(db: D1Database, updateId: number, userId: string): Promise<boolean> {
  const now = new Date();
  // +update_id: read by the received_at index (the last two minutes), not by the key (every older row).
  const { meta } = await db.prepare(`UPDATE telegram_updates SET received_at=?1 WHERE update_id=?2 AND NOT EXISTS (
      SELECT 1 FROM telegram_updates WHERE received_at>=?3 AND (${MARK}=?4 OR (${MARK}=?5 AND +update_id<?2)))`)
    .bind(now.toISOString() + running(userId), updateId, cutoff(now), running(userId), waiting(userId)).run();
  return meta.changes === 1;
}

/** Waits for the update's turn and runs it; false, with nothing run, when the turn did not come in time. */
export async function inTurn(db: D1Database, updateId: number, userId: string, run: () => Promise<void>): Promise<boolean> {
  try {
    for (let waited = 0, pause = FIRST_WAIT_MS; !await takeTurn(db, updateId, userId); pause = Math.min(pause * 1.25, LONGEST_WAIT_MS)) {
      if (waited + pause > turnWait.maxMs) return false;
      await new Promise((resolve) => setTimeout(resolve, pause));
      waited += pause;
    }
    await run();
    return true;
  } finally {
    // Left marked, it only holds this person's next messages until STUCK_MS.
    await db.prepare("UPDATE telegram_updates SET received_at=substr(received_at,1,24) WHERE update_id=?").bind(updateId).run()
      .catch((error: unknown) => console.error(JSON.stringify({ event: "telegram.turn_release_failed", errorName: error instanceof Error ? error.name : "unknown" })));
  }
}
