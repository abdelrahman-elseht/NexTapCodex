// Owns the staff AI check (staging only, administrators): a page where an administrator uploads a real voice note and a
// real menu photo and sees what the decision model (d1) understood from the voice, what the menu reader (d1 gate, then
// GLM) read from the photo, and what each call cost on OpenRouter. It saves nothing and spends only when pressed.
// Refused in production and while AI_MODELS_ENABLED is off. Excludes the bot and the owner app.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { requireCapability } from "../security/identity";
import { openRouterDecisionModel, openRouterEnabled, openRouterTextModel, type UsageEntry } from "../bot/openrouter";
import { gate } from "../bot/models";
import { guardQuestion, intentQuestion, itemQuestion, newItemPriceQuestion } from "../bot/questions";
import { readMenu } from "../onboarding/menu";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const MAX_VOICE_BYTES = 1_500_000;
const MAX_PHOTO_BYTES = 1_500_000;

const PAGE = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AI check</title><body style="font-family:system-ui;max-width:640px;margin:24px auto;padding:0 16px">
<h1>تجربة الموديلات (staging)</h1>
<p>ارفعي فويس مصري (ogg من تيليجرام أو واتساب، أقل من 30 ثانية) وصورة منيو حقيقية. كل ضغطة بتعمل طلبات بفلوس قليلة على OpenRouter، ومفيش حاجة بتتحفظ.</p>
<form method="post" enctype="multipart/form-data">
<p><label>الفويس<br><input type="file" name="voice" accept="audio/*"></label></p>
<p><label>أصناف المنيو اللي الفويس ممكن يتكلم عنها، صنف في كل سطر<br><textarea name="items" rows="6" style="width:100%">لاتيه
كابتشينو
موكا مثلجة
كرواسون</textarea></label></p>
<p><label>صورة المنيو<br><input type="file" name="menu" accept="image/*"></label></p>
<p><button type="submit">جرّب</button></p></form></body></html>`;

function available(context: { env: Env }): boolean {
  return context.env.APP_ENV !== "production" && openRouterEnabled(context.env);
}

router.get("/admin/ai-check", (context) => {
  const denied = requireCapability(context, "entitlement:manage");
  if (denied) return denied;
  if (!available(context)) return context.json({ error: "ai_not_configured" }, 503);
  return context.html(PAGE, 200, { "cache-control": "no-store" });
});

router.post("/admin/ai-check", async (context) => {
  const denied = requireCapability(context, "entitlement:manage");
  if (denied) return denied;
  if (!available(context)) return context.json({ error: "ai_not_configured" }, 503);
  const form = await context.req.parseBody();
  const usage: UsageEntry[] = [];
  const meter = { record: (entry: UsageEntry) => { usage.push(entry); } };
  const decision = openRouterDecisionModel(context.env, meter);
  const text = openRouterTextModel(context.env, meter);
  const result: Record<string, unknown> = {};

  const voice = form.voice;
  if (voice instanceof File && voice.size > 0) {
    if (voice.size > MAX_VOICE_BYTES) return context.json({ error: "voice_too_large" }, 400);
    const names = String(form.items ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 40);
    const items = names.map((name, index) => ({ id: String(index), title: { ar: name }, priceMinor: null }));
    const itemQ = itemQuestion(items);
    const questions = [guardQuestion, intentQuestion, itemQ, newItemPriceQuestion()];
    try {
      const answers = await decision.classify({ audio: { bytes: await voice.arrayBuffer(), mimeType: "audio/ogg" }, questions });
      result.voice = { file: { type: voice.type || "unknown", bytes: voice.size },
        gated: Object.fromEntries(questions.map((question) => [question.id, gate(question, answers.find((answer) => answer.questionId === question.id))])),
        items: Object.fromEntries(items.map((item) => [`item:${item.id}`, item.title.ar])),
        raw: answers.map((answer) => ({ ...answer, ranked: answer.ranked.slice(0, 3) })) };
    } catch (error) {
      result.voice = { error: error instanceof Error ? error.message : "failed" };
    }
  }

  const menu = form.menu;
  if (menu instanceof File && menu.size > 0) {
    if (menu.size > MAX_PHOTO_BYTES) return context.json({ error: "photo_too_large" }, 400);
    try {
      const read = await readMenu({ decision, vision: text }, { images: [{ id: "menu", name: menu.name || "menu", mimeType: menu.type || "image/jpeg", bytes: await menu.arrayBuffer() }],
        existingItems: [], sections: [], batch: false });
      result.menu = { images: read.images, rows: read.rows.map((row) => ({ ...row.values, unsure: row.unsure })), reviewed: read.reviewed };
    } catch (error) {
      result.menu = { error: error instanceof Error ? error.message : "failed" };
    }
  }

  const known = usage.filter((entry) => entry.costUsd !== null);
  return context.json({ ...result, usage, totalCostUsd: known.length ? Number(known.reduce((sum, entry) => sum + entry.costUsd!, 0).toFixed(6)) : null }, 200,
    { "cache-control": "no-store" });
});

export default router;
