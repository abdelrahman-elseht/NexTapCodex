// Plays Telegram for a journey: answers the Worker's bot calls (through fake-telegram-worker.mjs), keeps what each chat was
// told, and sends what a person types or presses to the Worker's real webhook. Excludes the bot's own rules.
import { createServer } from "node:http";
import { expect, type APIRequestContext } from "@playwright/test";
import { WORKER } from "./journey-helpers";

/** The same values as in start-local-worker.mjs and fake-telegram-worker.mjs. */
const PORT = 8791;
const SECRET = "local-only-telegram-webhook-secret-00001";
export const BOT_NAME = "nextap_local_bot";

type Button = { text: string; callback_data: string };
export type Told = { text: string; buttons: Button[] };
export type Account = { id: number; name: string; username: string };

export const account = (name: string, username: string): Account => ({ id: 100_000_000 + Math.floor(Math.random() * 800_000_000), name, username });

export async function playTelegram(request: APIRequestContext, accounts: Account[]) {
  const told = new Map<number, Told[]>();
  const calls: string[] = [];
  const server = createServer((incoming, answer) => {
    let text = "";
    incoming.on("data", (part: Buffer) => { text += part.toString(); });
    incoming.on("end", () => {
      const method = incoming.url?.split("/").at(-1) ?? "";
      const body = JSON.parse(text || "{}") as { chat_id?: string; text?: string; reply_markup?: { inline_keyboard: Button[][] } };
      calls.push(method);
      const who = accounts.find(({ id }) => String(id) === body.chat_id);
      const reply = (status: number, value: unknown) => { answer.writeHead(status, { "content-type": "application/json" }); answer.end(JSON.stringify(value)); };
      if (method === "answerCallbackQuery") return reply(200, { ok: true, result: true });
      if (!who) return reply(400, { ok: false, description: "chat not found" });
      if (method === "getChat") return reply(200, { ok: true, result: { id: who.id, type: "private", first_name: who.name, username: who.username } });
      if (method !== "sendMessage" && method !== "editMessageText") return reply(404, { ok: false });
      told.set(who.id, [...told.get(who.id) ?? [], { text: body.text ?? "", buttons: body.reply_markup?.inline_keyboard.flat() ?? [] }]);
      return reply(200, { ok: true, result: { message_id: calls.length } });
    });
  });
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(PORT, "127.0.0.1", resolve); });

  let update = Date.now();
  async function post(body: Record<string, unknown>) {
    const sent = await request.post(`${WORKER}/telegram/webhook`, { headers: { "x-telegram-bot-api-secret-token": SECRET }, data: { update_id: update += 1, ...body } });
    expect(sent.status(), await sent.text()).toBe(200);
  }
  const messages = (who: Account) => told.get(who.id) ?? [];
  /** What the bot said in answer. The webhook answers once the bot is done, so an empty list means it stayed silent. */
  async function answers(who: Account, send: () => Promise<void>): Promise<Told[]> {
    const before = messages(who).length;
    await send();
    return messages(who).slice(before);
  }
  const from = (who: Account) => ({ from: { id: who.id, is_bot: false, first_name: who.name }, chat: { id: who.id, type: "private" } });
  return {
    calls, messages,
    say: (who: Account, text: string) => answers(who, () => post({ message: { message_id: 1, ...from(who), text } })),
    /** What pressing Start on a t.me link sends. */
    start: (who: Account, link: string) => answers(who, () => post({ message: { message_id: 1, ...from(who), text: `/start ${new URL(link).searchParams.get("start")}` } })),
    press: (who: Account, button: Button) => answers(who, () => post({ callback_query: { id: "press", from: from(who).from, data: button.callback_data, message: { message_id: 1, chat: from(who).chat } } })),
    close: () => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }),
  };
}
