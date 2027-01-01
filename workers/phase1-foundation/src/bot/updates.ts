// Owns the shape of the Telegram updates the bot reads, parsed from untrusted webhook JSON into a small typed event.
// Excludes what the bot does with them (conversation.ts).
import { z } from "zod";

const user = z.object({ id: z.number().int().positive(), is_bot: z.boolean().optional() }).passthrough();
const chat = z.object({ id: z.number().int(), type: z.string() }).passthrough();
const message = z.object({ message_id: z.number().int(), from: user.optional(), chat,
  text: z.string().max(8192).optional(),
  voice: z.object({ file_id: z.string().min(1).max(300), duration: z.number().int().nonnegative() }).passthrough().optional(),
  photo: z.array(z.object({ file_id: z.string().min(1).max(300) }).passthrough()).max(20).optional(),
}).passthrough();
const update = z.object({ update_id: z.number().int().nonnegative(), message: message.optional(),
  callback_query: z.object({ id: z.string().min(1).max(100), from: user, data: z.string().max(64).optional(),
    message: z.object({ chat, message_id: z.number().int().optional() }).passthrough().optional() }).passthrough().optional(),
}).passthrough();

export type BotEvent =
  | { kind: "text"; userId: string; chatId: string; text: string }
  | { kind: "voice"; userId: string; chatId: string; fileId: string; durationSeconds: number }
  | { kind: "photo"; userId: string; chatId: string; fileId: string }
  | { kind: "button"; userId: string; chatId: string; callbackId: string; data: string;
    /** The message the button is on, to change it in place. */ messageId?: number | undefined };

/** The update's id and the one event the bot handles, or null for anything else (groups, channels, bots, edits, stickers). */
export function parseUpdate(body: unknown): { updateId: number; event: BotEvent | null } | null {
  const parsed = update.safeParse(body);
  if (!parsed.success) return null;
  const { update_id: updateId, message: incoming, callback_query: callback } = parsed.data;
  if (incoming && incoming.from && !incoming.from.is_bot && incoming.chat.type === "private") {
    const base = { userId: String(incoming.from.id), chatId: String(incoming.chat.id) };
    if (incoming.text !== undefined) return { updateId, event: { kind: "text", ...base, text: incoming.text } };
    if (incoming.voice) return { updateId, event: { kind: "voice", ...base, fileId: incoming.voice.file_id, durationSeconds: incoming.voice.duration } };
    const largest = incoming.photo?.at(-1);
    if (largest) return { updateId, event: { kind: "photo", ...base, fileId: largest.file_id } };
  }
  if (callback && !callback.from.is_bot && callback.data && callback.message?.chat.type === "private") {
    return { updateId, event: { kind: "button", userId: String(callback.from.id), chatId: String(callback.message.chat.id),
      callbackId: callback.id, data: callback.data, messageId: callback.message.message_id } };
  }
  return { updateId, event: null };
}
