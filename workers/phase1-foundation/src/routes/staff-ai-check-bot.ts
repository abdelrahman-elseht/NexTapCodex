// Owns the bot chat part of the staff AI check page (staging only, administrators; see staff-ai-check.ts): a chat box that sends a message or a
// button press through the bot's real command handler (bot/bot-deps.ts, the same one the Telegram webhook uses, with the real models and publisher)
// for one chosen page, with a Telegram client that captures the replies and their buttons instead of calling Telegram. There is no link row:
// the person is that page's owner membership, built here, and the conversation state is the bot's own (telegram_bot_sessions), so confirm
// and choice steps work. Actions REALLY change that page's menu and can publish it (Undo is offered by the bot). Text and buttons only.
import type { Env } from "../env";
import { buildBotDeps } from "../bot/bot-deps";
import type { BotPerson } from "../bot/links";
import type { TelegramButton, TelegramClient } from "../bot/telegram-api";
import type { BotEvent } from "../bot/updates";
import type { UsageEntry } from "../bot/openrouter";
import { escapeHtml as esc } from "../profile-ui/profile-view-model";

const CHAT_ID = "staff-check";
const MAX_TEXT = 1000;

export interface CheckPage { id: string; slug: string; title: string; business: string }

/** The staging pages to choose from; the test café (slug test-cafe) first when it exists. */
export async function listCheckPages(db: Env["DB"]): Promise<CheckPage[]> {
  const { results } = await db.prepare(`SELECT p.id, p.slug, p.title, b.name AS business FROM business_pages p JOIN businesses b ON b.id=p.business_id
    WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND b.status='active' ORDER BY (p.slug='test-cafe') DESC, b.name, p.slug LIMIT 50`).all<CheckPage>();
  return results;
}

export function botForm(pages: readonly CheckPage[]): string {
  const field = "display:block;width:100%;box-sizing:border-box;font-size:16px;padding:8px;margin-top:4px";
  const options = pages.map((page) => `<option value="${esc(page.id)}">${esc(page.business)} — ${esc(page.slug)}</option>`).join("");
  return `<hr><h2>شات البوت (bot chat)</h2>
<p style="background:#fee;border:1px solid #c33;border-radius:8px;padding:8px 10px"><b>تنبيه:</b> الرسايل هنا بتتنفّذ فعلاً زي رسالة تليجرام: بتغيّر منيو الصفحة المختارة (staging) وممكن تنشرها. فيه Undo من البوت نفسه. نص وأزرار بس.</p>
<form id="botchat"><label>الصفحة<select name="pageId" style="${field}">${options || '<option value="">مفيش صفحات</option>'}</select></label>
<div id="botlog" style="margin:10px 0;min-height:60px;max-height:60vh;overflow-y:auto;border:1px solid #ddd;border-radius:10px;padding:8px;background:#fafafa"></div>
<div style="display:flex;gap:8px"><input name="text" dir="auto" autocomplete="off" placeholder="اكتب رسالة للبوت" style="flex:1;font-size:16px;padding:8px;min-width:0">
<button type="submit" style="font-size:16px;padding:8px 16px">ابعت</button></div></form>`;
}

/** The chat's script: the bot's replies arrive as escaped HTML from the server, what the person types is added as text. */
export const BOT_SCRIPT = `<script>
const botForm = document.getElementById("botchat"), botLog = document.getElementById("botlog");
function botAdd(html, mine) {
  const bubble = document.createElement("div");
  bubble.style.cssText = "margin:6px 0;padding:8px 10px;border-radius:10px;max-width:90%;overflow-wrap:anywhere;" + (mine ? "background:#d9ecff;margin-inline-start:auto" : "background:#fff;border:1px solid #ddd");
  bubble.dir = "auto";
  if (mine) bubble.textContent = html; else bubble.innerHTML = html;
  botLog.append(bubble); botLog.scrollTop = botLog.scrollHeight;
  return bubble;
}
async function botSend(fields) {
  const form = new FormData(); form.set("kind", "bot"); form.set("pageId", botForm.elements.pageId.value);
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  const wait = botAdd("...", false);
  try {
    const response = await fetch(location.pathname, { method: "POST", body: form });
    const data = await response.json();
    wait.remove();
    if (data.html) botAdd(data.html, false); else botAdd("خطأ: " + (data.error || response.status), false).style.background = "#fee";
  } catch { wait.remove(); botAdd("الطلب فشل.", false); }
}
botForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = botForm.elements.text.value.trim();
  if (!text) return;
  botForm.elements.text.value = ""; botAdd(text, true); botSend({ text });
});
botLog.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-cb]");
  if (!button) return;
  botAdd("↩ " + button.textContent, true); botSend({ data: button.dataset.cb });
});
</script>`;

type Sent = { text: string; buttons?: TelegramButton[][] };

/** A Telegram client that keeps what the bot would have sent. */
function capturingTelegram(sent: Sent[]): TelegramClient {
  return { sendMessage: async (_chat, text, buttons) => { sent.push({ text, ...(buttons?.length ? { buttons } : {}) }); },
    answerCallback: async () => undefined, downloadFile: async () => null };
}

/** Bot replies as escaped HTML; buttons carry their callback data and are sent back through the same path when tapped. One that opens a page inside Telegram is left out. */
export function renderReplies(sent: readonly Sent[], usage: readonly UsageEntry[]): string {
  const cost = usage.filter((entry) => entry.costUsd !== null).reduce((sum, entry) => sum + entry.costUsd!, 0);
  const replies = sent.map((message) => `<div dir="auto" style="white-space:pre-wrap;margin:2px 0">${esc(message.text)}</div>`
    + (message.buttons ?? []).map((row) => `<div style="display:flex;flex-wrap:wrap;gap:6px;margin:4px 0">${row.filter((button) => !button.webApp).map((button) =>
      `<button type="button" data-cb="${esc(button.callbackData)}" style="font-size:15px;padding:6px 12px;border-radius:8px;border:1px solid #888;background:#f4f4f4">${esc(button.text)}</button>`).join("")}</div>`).join(""))
    .join('<hr style="border:0;border-top:1px solid #eee">');
  return (replies || `<i>(البوت مردش)</i>`) + (usage.length ? `<div dir="ltr" style="color:#777;font-size:12px;margin-top:4px">${usage.length} model call(s), $${cost.toFixed(6)}</div>` : "");
}

type Failure = { error: string; status: 400 | 404 };

/** Runs one message or button press as the page's owner and returns the bot's replies. 404 for an unknown page, 400 for bad input. */
export async function runBotTurn(env: Env, form: Record<string, unknown>): Promise<{ messages: Sent[]; usage: UsageEntry[]; html: string } | Failure> {
  const text = typeof form.text === "string" ? form.text.trim().slice(0, MAX_TEXT) : "";
  const data = typeof form.data === "string" ? form.data.slice(0, 64) : "";
  if (!text && !data) return { error: "nothing_to_send", status: 400 };
  const pageId = typeof form.pageId === "string" ? form.pageId : "";
  const target = await env.DB.prepare(`SELECT p.id AS pageId, p.business_id AS businessId, p.timezone AS timeZone, m.id AS membershipId, i.id AS identityId, i.issuer, i.subject, i.verified_email AS email
    FROM business_pages p JOIN businesses b ON b.id=p.business_id AND b.status='active'
    JOIN owner_memberships m ON m.business_id=p.business_id AND m.membership_kind='owner' AND m.active=1
    JOIN owner_identities i ON i.id=m.identity_id AND i.active=1
    WHERE p.id=? AND p.deleted_at IS NULL AND p.archived_at IS NULL ORDER BY m.created_at LIMIT 1`).bind(pageId)
    .first<{ pageId: string; businessId: string; timeZone: string | null; membershipId: string; identityId: string; issuer: string; subject: string; email: string }>();
  if (!target) return { error: "page_or_owner_not_found", status: 404 };
  const person: BotPerson = { businessId: target.businessId, pageId: target.pageId, membershipId: target.membershipId, membershipKind: "owner", chatId: CHAT_ID, timeZone: target.timeZone,
    actor: { identityId: target.identityId, issuer: target.issuer, subject: target.subject, email: target.email } };
  const sent: Sent[] = [], usage: UsageEntry[] = [];
  const deps = buildBotDeps(env, { telegram: capturingTelegram(sent), meter: { businessId: target.businessId, record: (entry) => { usage.push(entry); } } });
  const event: BotEvent = data ? { kind: "button", userId: CHAT_ID, chatId: CHAT_ID, callbackId: "staff-check", data } : { kind: "text", userId: CHAT_ID, chatId: CHAT_ID, text };
  try {
    await deps.handleCommand!(person, event);
  } catch (error) {
    console.error(JSON.stringify({ event: "staff_ai_check.bot_failed", errorName: error instanceof Error ? error.name : "unknown" }));
    sent.push({ text: `(crash: ${error instanceof Error ? error.name : "error"})` });
  }
  return { messages: sent, usage, html: renderReplies(sent, usage) };
}
