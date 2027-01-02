// Owns what the bot knows and says about the Telegram account behind a link: its name as Telegram gives it now, for the owner
// app to show who is really connected (never stored, never logged), and the one line to a person whose link was taken away.
// Excludes the link itself (links.ts).
import type { TelegramAccount, TelegramClient } from "./telegram-api";
import { botText } from "./texts";

const ACCOUNT_WAIT_MS = 3_000;

/** null when Telegram does not say in time, or at all. */
export async function linkedAccount(telegram: TelegramClient, chatId: string, waitMs = ACCOUNT_WAIT_MS): Promise<TelegramAccount | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitMs); });
  try { return await Promise.race([telegram.getChat?.(chatId) ?? null, late]); } catch { return null; } finally { clearTimeout(timer); }
}

/** Never throws: the link is already closed, whether or not the message arrives. */
export async function tellUnlinked(telegram: TelegramClient, chatId: string): Promise<void> {
  try { await telegram.sendMessage(chatId, botText.unlinkedFromApp); } catch (error) {
    console.error(JSON.stringify({ event: "telegram.unlinked_notice_failed", errorName: error instanceof Error ? error.name : "unknown" }));
  }
}
