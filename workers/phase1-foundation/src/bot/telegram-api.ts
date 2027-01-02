// Owns the calls the bot makes to the Telegram Bot API (send a message, answer a button, read a file's details, who a chat is with).
// Excludes what to say and when: that is the bot's conversation code. The token never leaves this module or the logs.
import type { Env } from "../env";

/** `webApp`: an https page the button opens inside Telegram; `callbackData` is then not sent. */
export interface TelegramButton { text: string; callbackData: string; webApp?: string }

export interface TelegramAccount { name: string; username: string | null }

export interface TelegramClient {
  sendMessage(chatId: string, text: string, buttons?: TelegramButton[][]): Promise<void>;
  /** Changes a message in place (ticks); false when Telegram would not. A client without it gets a new message (chat.ts askRows). */
  editMessage?(chatId: string, messageId: number, text: string, buttons: TelegramButton[][]): Promise<boolean>;
  answerCallback(callbackQueryId: string, text?: string): Promise<void>;
  /** A voice note's bytes (ogg/opus); null when Telegram has no file for that id. */
  downloadFile(fileId: string): Promise<ArrayBuffer | null>;
  /** Who a private chat is with; null when Telegram gives no name. */
  getChat?(chatId: string): Promise<TelegramAccount | null>;
}

/** Telegram answered no (a 4xx), so nothing was sent. Any other failure may have come after the message arrived. */
export class TelegramRefusedError extends Error {}

/** Telegram's limit on callback_data is 64 bytes; ours stay short ASCII. */
export const CALLBACK_DATA_MAX = 64;

/** The real client: env.TELEGRAM_API (a fetcher, used by tests and by a service binding if one is ever set) or the
 *  public API. Without a token there is nothing to call, so sends are dropped. */
export function telegramClient(env: Pick<Env, "TELEGRAM_BOT_TOKEN" | "TELEGRAM_API">): TelegramClient {
  const token = env.TELEGRAM_BOT_TOKEN;
  const send = (input: string, init?: RequestInit) =>
    env.TELEGRAM_API ? env.TELEGRAM_API.fetch(input, init as never) as unknown as Promise<Response> : fetch(input, init);
  const call = async (method: string, body: Record<string, unknown>): Promise<unknown> => {
    if (!token) return null;
    const response = await send(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) throw new (response.status >= 400 && response.status < 500 ? TelegramRefusedError : Error)(`telegram_${method}_failed_${response.status}`);
    return response.json();
  };
  const sendable = (button: TelegramButton) => button.webApp === undefined || button.webApp.startsWith("https://");   // Telegram refuses the whole message for any other address
  const keyboard = (buttons: TelegramButton[][]) => buttons.map((row) => row.filter(sendable).map((button) => ({ text: button.text.slice(0, 64),
    ...(button.webApp === undefined ? { callback_data: button.callbackData.slice(0, CALLBACK_DATA_MAX) } : { web_app: { url: button.webApp } }) }))).filter((row) => row.length);
  const message = (chatId: string, text: string, buttons: TelegramButton[][] | undefined) => ({ chat_id: chatId, text: text.slice(0, 4096),
    ...(buttons?.length ? { reply_markup: { inline_keyboard: keyboard(buttons) } } : {}) });
  return {
    async sendMessage(chatId, text, buttons) { await call("sendMessage", message(chatId, text, buttons)); },
    async editMessage(chatId, messageId, text, buttons) {
      // too old to edit, or deleted by the person: both are a refusal, and the caller sends it again
      try { return await call("editMessageText", { ...message(chatId, text, buttons), message_id: messageId }) !== null; } catch { return false; }
    },
    async answerCallback(callbackQueryId, text) {
      await call("answerCallbackQuery", { callback_query_id: callbackQueryId, ...(text ? { text: text.slice(0, 200) } : {}) });
    },
    async downloadFile(fileId) {
      const result = await call("getFile", { file_id: fileId }) as { ok?: boolean; result?: { file_path?: string } } | null;
      const path = result?.result?.file_path;
      if (!token || !path || !/^[A-Za-z0-9._/-]{1,200}$/.test(path)) return null;
      const file = await send(`https://api.telegram.org/file/bot${token}/${path}`);
      return file.ok ? file.arrayBuffer() : null;
    },
    async getChat(chatId) {
      const chat = (await call("getChat", { chat_id: chatId }) as { result?: Record<string, unknown> } | null)?.result;
      const name = [chat?.first_name, chat?.last_name].filter((part) => typeof part === "string").join(" ").trim().slice(0, 130);
      return name ? { name, username: typeof chat?.username === "string" && /^\w{1,64}$/.test(chat.username) ? chat.username : null } : null;
    },
  };
}
