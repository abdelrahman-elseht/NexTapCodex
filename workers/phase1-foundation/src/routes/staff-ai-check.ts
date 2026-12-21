// Owns the staff AI check (staging only, administrators): a page where an administrator records or uploads a real voice note and a
// real menu photo and sees what the decision model (d1) understood from the voice, what the menu reader (d1 gate, then
// GLM) read from the photo, d1's own answers and whether it read the photo, and what each call cost on OpenRouter. The
// page makes the photo at most 1568 pixels on its long side before sending (d1 reads 10,000 patches at most), and GLM
// reads it even when d1 did not pass it, marked read_unsure; the rows come back with their options and details, then add-on and description
// suggestions as tappable picks (staff-ai-check-menu.ts), and a product-photos section matches photos to a staging page's saved catalog, services,
// branches or gallery (staff-ai-check-photos.ts). A second form runs the brand step on texts, links and photos
// (staff-ai-check-brand.ts) and a chat box talks to the Telegram bot for a chosen page (staff-ai-check-bot.ts, real actions). Apart from the bot chat and the
// trial below, it saves nothing and spends only when pressed. A "full onboarding trial" runs the whole onboarding on a NEW throwaway business and publishes its page
// (staff-ai-check-trial.ts, onboarding/trial.ts), lists the earlier trials and archives one.
// Refused in production and while AI_MODELS_ENABLED is off. Excludes the bot and the owner app.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { requireCapability } from "../security/identity";
import { openRouterDecisionModel, openRouterEnabled, openRouterTextModel, type UsageEntry } from "../bot/openrouter";
import { uncached } from "../bot/openrouter-cache";
import { gate } from "../bot/models";
import { guardQuestion, intentQuestion, itemQuestion, newItemPriceQuestion } from "../bot/questions";
import { readMenu } from "../onboarding/menu";
import { BRAND_SCRIPT, brandForm, runBrandCheck, runBrandFinish } from "./staff-ai-check-brand";
import { BOT_SCRIPT, botForm, listCheckPages, runBotTurn } from "./staff-ai-check-bot";
import { MENU_SCRIPT, renderMenuRows, runMenuFinish, runMenuSuggest } from "./staff-ai-check-menu";
import { PHOTOS_SCRIPT, photosForm, runPhotoCheck } from "./staff-ai-check-photos";
import { TRIAL_SCRIPT, runTrial, runTrialArchive, trialForm } from "./staff-ai-check-trial";
import { listTrials } from "../onboarding/trial-list";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const MAX_VOICE_BYTES = 1_500_000;
const MAX_PHOTO_BYTES = 1_500_000;

const PAGE = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AI check</title><body style="font-family:system-ui;max-width:640px;margin:24px auto;padding:0 16px">
<h1>تجربة الموديلات (staging)</h1>
<p>سجّلي فويس من هنا (30 ثانية بالكتير) أو ارفعي ملف، وارفعي صورة منيو. كل ضغطة على "جرّب" بتعمل طلبات بفلوس قليلة على OpenRouter، ومفيش حاجة بتتحفظ.</p>
<form id="check" method="post" enctype="multipart/form-data">
<p><button type="button" id="rec">🎙️ سجّل</button> <span id="recstate"></span></p>
<p><label>أو ملف فويس<br><input type="file" name="voice" accept="audio/*"></label></p>
<p><label>أصناف المنيو اللي الفويس ممكن يتكلم عنها، صنف في كل سطر<br><textarea name="items" rows="6" style="width:100%">لاتيه
كابتشينو
موكا مثلجة
كرواسون</textarea></label></p>
<p><label>صورة المنيو (بتتصغّر لـ 1568 بكسل قبل ما تتبعت)<br><input type="file" name="menu" accept="image/*"></label></p>
<p><label>لغة الصفحة (للخيارات والوصف)<select name="language" style="display:block;font-size:16px;padding:8px"><option value="ar">ar</option><option value="en">en</option></select></label></p>
<p><button type="submit">جرّب</button></p></form>
<div id="menuextras"></div>
${brandForm()}
<!--TRIAL-->
<!--PHOTOS-->
<!--BOT-->
<pre id="out" dir="ltr" style="white-space:pre-wrap;background:#f4f4f4;padding:12px;border-radius:8px"></pre>
<script>window.addEventListener("error", (event) => { document.getElementById("out").textContent = "خطأ في الصفحة: " + event.message; });</script>
<script>
const MAX_SECONDS = 30, MAX_SIDE = 1568; // MAX_SIDE equals AI_IMAGE_MAX_SIDE (domain/ai-image-limits.ts)
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale); canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return { blob, width: canvas.width, height: canvas.height, from: img.naturalWidth + "x" + img.naturalHeight };
  } finally { URL.revokeObjectURL(url); }
}
let recorded = null, recorder = null, timer = null;
const rec = document.getElementById("rec"), state = document.getElementById("recstate"), out = document.getElementById("out");
function pickType() {
  for (const type of ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/mp4", "audio/webm"]) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}
async function start() {
  if (!navigator.mediaDevices || !window.MediaRecorder) { state.textContent = "المتصفح ده مبيسجّلش، ارفعي ملف."; return; }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = pickType();
  recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  recorder.onstop = () => {
    stream.getTracks().forEach((track) => track.stop());
    recorded = new Blob(chunks, { type: recorder.mimeType || type || "audio/mp4" });
    state.textContent = "اتسجّل (" + Math.round(recorded.size / 1024) + " KB)، دوسي جرّب.";
    rec.textContent = "🎙️ سجّل تاني"; clearInterval(timer);
  };
  recorder.start();
  let seconds = 0;
  rec.textContent = "⏹️ وقّف";
  state.textContent = "بيسجّل... 0 / " + MAX_SECONDS;
  timer = setInterval(() => { seconds += 1; state.textContent = "بيسجّل... " + seconds + " / " + MAX_SECONDS; if (seconds >= MAX_SECONDS) recorder.stop(); }, 1000);
}
rec.addEventListener("click", () => { if (recorder && recorder.state === "recording") recorder.stop(); else start().catch(() => { state.textContent = "مفيش إذن للمايك."; }); });
document.getElementById("check").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  if (recorded && !(form.get("voice") && form.get("voice").size)) {
    const ext = recorded.type.includes("ogg") ? "ogg" : recorded.type.includes("webm") ? "webm" : "m4a";
    form.set("voice", recorded, "recording." + ext);
  }
  let sent = "";
  const photo = form.get("menu");
  if (photo && photo.size) {
    out.textContent = "بيصغّر الصورة...";
    try {
      const small = await shrink(photo);
      form.set("menu", small.blob, "menu.jpg");
      sent = "الصورة: " + small.from + " اتبعتت " + small.width + "x" + small.height + " (" + Math.round(small.blob.size / 1024) + " KB)\\n\\n";
    } catch { out.textContent = "مقدرتش أفتح الصورة دي، جربي JPEG أو PNG."; return; }
  }
  out.textContent = sent + "بيجرّب...";
  const response = await fetch(location.pathname, { method: "POST", body: form });
  const data = await response.json();
  out.textContent = sent + JSON.stringify(data, null, 2);
  if (window.menuShow) window.menuShow(data);
});
</script>
${MENU_SCRIPT}
${PHOTOS_SCRIPT}
${BRAND_SCRIPT}
${TRIAL_SCRIPT}
${BOT_SCRIPT}</body></html>`;

function available(context: { env: Env }): boolean {
  return context.env.APP_ENV !== "production" && openRouterEnabled(context.env);
}

router.get("/admin/ai-check", async (context) => {
  const denied = requireCapability(context, "entitlement:manage");
  if (denied) return denied;
  if (!available(context)) return context.json({ error: "ai_not_configured" }, 503);
  const pages = await listCheckPages(context.env.DB);
  const trials = await listTrials(context.env);
  return context.html(PAGE.replace("<!--TRIAL-->", () => trialForm(trials)).replace("<!--PHOTOS-->", () => photosForm(pages)).replace("<!--BOT-->", () => botForm(pages)), 200, { "cache-control": "no-store" });
});

router.post("/admin/ai-check", async (context) => {
  const denied = requireCapability(context, "entitlement:manage");
  if (denied) return denied;
  if (!available(context)) return context.json({ error: "ai_not_configured" }, 503);
  const form = await context.req.parseBody({ all: true });
  if (form.kind === "trial" || form.kind === "trialarchive") {
    const subject = context.get("actor").subject;
    const trial = form.kind === "trial" ? await runTrial(context.env, form, subject) : await runTrialArchive(context.env, form, subject);
    return "error" in trial ? context.json({ error: trial.error }, trial.status) : context.json(trial, 200, { "cache-control": "no-store" });
  }
  if (form.kind === "bot") {
    const turn = await runBotTurn(context.env, form);
    return "error" in turn ? context.json({ error: turn.error }, turn.status) : context.json(turn, 200, { "cache-control": "no-store" });
  }
  if (form.kind === "menusuggest" || form.kind === "menufinish") {
    const step = form.kind === "menusuggest" ? await runMenuSuggest(context.env, form) : await runMenuFinish(context.env, form);
    return "error" in step ? context.json({ error: step.error }, step.status) : context.json(step, 200, { "cache-control": "no-store" });
  }
  if (form.kind === "photos") {
    const photos = await runPhotoCheck(context.env, form);
    return "error" in photos ? context.json({ error: photos.error }, photos.status) : context.json(photos, 200, { "cache-control": "no-store" });
  }
  if (form.kind === "brand") {
    const brand = await runBrandCheck(context.env, form);
    return "error" in brand ? context.json({ error: brand.error }, brand.status) : context.json(brand, 200, { "cache-control": "no-store" });
  }
  if (form.kind === "brandfinish") {
    const finished = await runBrandFinish(context.env, form);
    return "error" in finished ? context.json({ error: finished.error }, finished.status) : context.json(finished, 200, { "cache-control": "no-store" });
  }
  const usage: UsageEntry[] = [];
  const meter = { record: (entry: UsageEntry) => { usage.push(entry); } };
  const decision = openRouterDecisionModel(uncached(context.env), meter);
  const text = openRouterTextModel(uncached(context.env), meter);
  const result: Record<string, unknown> = {};

  const voice = form.voice;
  if (voice instanceof File && voice.size > 0) {
    if (voice.size > MAX_VOICE_BYTES) return context.json({ error: "voice_too_large" }, 400);
    const names = String(form.items ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 40);
    const items = names.map((name, index) => ({ id: String(index), title: { ar: name }, priceMinor: null }));
    const itemQ = itemQuestion(items);
    const questions = [guardQuestion, intentQuestion, itemQ, newItemPriceQuestion()];
    try {
      const answers = await decision.classify({ audio: { bytes: await voice.arrayBuffer(), mimeType: voice.type || "audio/ogg" }, questions });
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
        sections: [], batch: false, alwaysRead: true, language: form.language === "en" ? "en" : "ar" });
      // d1's own view of the photo: its size, whether the billed tokens show it read it, and its answer to each question.
      const gateCall = usage.find((entry) => entry.image || (entry.answers && "kind" in entry.answers));
      result.menu = { images: read.images,
        d1: gateCall ? { image: gateCall.image ?? null, imageIgnored: gateCall.imageIgnored ?? null, answers: gateCall.answers ?? null, error: gateCall.error } : null,
        rows: read.rows.map((row) => ({ ...row.values, unsure: row.unsure, options: row.options, details: row.details, notes: row.notes })), reviewed: read.reviewed, html: renderMenuRows(read) };
    } catch (error) {
      result.menu = { error: error instanceof Error ? error.message : "failed" };
    }
  }

  const known = usage.filter((entry) => entry.costUsd !== null);
  return context.json({ ...result, usage, totalCostUsd: known.length ? Number(known.reduce((sum, entry) => sum + entry.costUsd!, 0).toFixed(6)) : null }, 200,
    { "cache-control": "no-store" });
});

export default router;
