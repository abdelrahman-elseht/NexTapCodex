// Owns the "full onboarding trial" part of the staff AI check page (staging only, administrators; see staff-ai-check.ts): the form (business
// name, business type, page language, up to 10 menu photos, and the brand inputs the brand form takes: up to 3 texts, 10 links, 6 photos), one
// submit that runs onboarding/trial.ts with the real models and creates a NEW throwaway business and published page, the readable result
// (the public link, what the AI picked at each step, the unsure and over-the-limit items, the dropped options, each call's cost, any failed
// step by name and code), the list of earlier trials, and an archive button per trial. Every text from a model or the form is escaped.
// Excludes the orchestration (onboarding/trial.ts) and product photos, logo, cover and PDF (not part of the trial yet).
import type { Env } from "../env";
import { openRouterDecisionModel, openRouterTextModel, type UsageEntry } from "../bot/openrouter";
import { uncached } from "../bot/openrouter-cache";
import { AI_IMAGE_TYPES } from "../domain/ai-image-limits";
import { DomainError } from "../domain/errors";
import { listBusinessTypePresets, parseBusinessTypePresetId } from "../domain/profile-presentation";
import { siteTemplates } from "../domain/site-templates";
import { runOnboardingTrial, type TrialInput, type TrialResult, type TrialStep } from "../onboarding/trial";
import { archiveTrial, listTrials, type TrialListItem } from "../onboarding/trial-list";
import { escapeHtml as esc } from "../profile-ui/profile-view-model";
import { block, costBlock, costOf, line, tag } from "./staff-ai-check-brand";

const MAX_PHOTO_BYTES = 1_500_000;
const MAX_MENU_PHOTOS = 10;
const MAX_BRAND_PHOTOS = 6;
type Failure = { error: string; status: 400 | 404 };
const asList = (value: unknown): unknown[] => Array.isArray(value) ? value : value === undefined ? [] : [value];
const files = (value: unknown): File[] => asList(value).filter((entry): entry is File => entry instanceof File && entry.size > 0);

/** The earlier trials with their links and an archive button each (an archived one has none). */
export function renderTrialList(trials: readonly TrialListItem[]): string {
  const link = (url: string | null) => url && /^(?:\/|https:\/\/)/.test(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener" dir="ltr">${esc(url)}</a>` : line("مفيش لينك");
  return trials.map((trial) => `<div style="border-top:1px solid #eee;padding:8px 0"><b dir="auto">${esc(trial.name)}</b> ${trial.archived ? tag("متأرشف", "#ddd") : ""}`
    + `<small style="color:#666"> ${esc(trial.createdAt)}</small><div>${link(trial.url)}</div>`
    + (trial.archived ? "" : `<button type="button" data-archive="${esc(trial.businessId)}" style="font-size:14px;padding:6px 12px;margin-top:4px">أرشفة</button>`) + `</div>`).join("") || line("مفيش تجارب قبل كده");
}

/** The form, placed under the brand form. Its script reuses `shrink` (the page's first script). */
export function trialForm(trials: readonly TrialListItem[]): string {
  const presets = listBusinessTypePresets().map((preset) => `<option value="${preset.id}"${preset.id === "restaurant" ? " selected" : ""}>${preset.id}</option>`).join("");
  const field = "display:block;width:100%;box-sizing:border-box;font-size:16px;padding:8px;margin-top:4px";
  return `<hr><h2>تجربة onboarding كاملة (trial)</h2>
<p>بتعمل <b>بزنس وصفحة جديدين</b> (T3) باسم "AI trial ..." وتنشرهم، من المنيو والبراند بالموديلات الحقيقية، وتديكي لينك تفتحيه على موبايلك. ما بتلمسش أي بزنس موجود (ولا test-cafe). كل ضغطة بتصرف على OpenRouter.</p>
<p style="color:#a00">مش داخلة في التجربة لسه: صور الأصناف، اللوجو والكفر، وPDF.</p>
<form id="trial">
<p><label>اسم المكان<input name="businessName" value="Sunnyside Café" maxlength="100" dir="auto" required style="${field}"></label></p>
<p><label>نوع النشاط<select name="preset" style="${field}">${presets}</select></label></p>
<p><label>لغة الصفحة<select name="pageLanguage" style="${field}"><option value="ar">ar</option><option value="en">en</option></select></label></p>
<p><label>تليفون الصفحة (اختياري، لازم رقم عشان الصفحة تتنشر)<input name="phone" placeholder="+201000000000" dir="ltr" style="${field}"></label></p>
<p><label>صور صفحات المنيو (JPEG أو PNG، لحد 10)<input type="file" name="menu" accept="image/jpeg,image/png" multiple style="${field}"></label></p>
<p><label>نص من المالك (بايو، كابشن)<textarea name="text" rows="3" dir="auto" style="${field}"></textarea></label></p>
<p><textarea name="text" rows="3" dir="auto" placeholder="نص تاني" style="${field}"></textarea></p>
<p><textarea name="text" rows="3" dir="auto" placeholder="نص تالت" style="${field}"></textarea></p>
<p><label>لينكات السوشيال (لينك في كل سطر، مش بتتفتح)<textarea name="links" rows="3" dir="ltr" style="${field}"></textarea></label></p>
<p><label>صورة اللوجو (اختياري، JPEG أو PNG؛ d1 بيقرا ألوانها عشان يرتّب الـ templates)<input type="file" name="logo" accept="image/jpeg,image/png" style="${field}"></label></p>
<p><label>صور البراند (لحد 6: سكرينشوت سوشيال أو صور المكان، مش المنيو)<input type="file" name="photos" accept="image/jpeg,image/png" multiple style="${field}"></label></p>
<p><button type="submit" style="font-size:16px;padding:10px 20px">اعمل الصفحة (trial)</button></p></form>
<div id="trialout" style="margin-top:12px"></div>
<h3>التجارب اللي فاتت</h3><div id="triallist">${renderTrialList(trials)}</div>`;
}

export const TRIAL_SCRIPT = `<script>
const trialPost = async (form, box) => {
  const response = await fetch(location.pathname, { method: "POST", body: form });
  const data = await response.json();
  if (data.html) box.innerHTML = data.html; else box.textContent = JSON.stringify(data, null, 2);
  if (data.trialsHtml) document.getElementById("triallist").innerHTML = data.trialsHtml;
};
document.getElementById("trial").addEventListener("submit", async (event) => {
  event.preventDefault();
  const box = document.getElementById("trialout");
  const form = new FormData(event.target);
  form.set("kind", "trial");
  const menu = form.getAll("menu").filter((file) => file && file.size).slice(0, 10), photos = form.getAll("photos").filter((file) => file && file.size).slice(0, 6);
  const logo = form.get("logo");
  form.delete("menu"); form.delete("photos"); form.delete("logo");
  box.textContent = "بيصغّر الصور...";
  try {
    for (const [index, file] of menu.entries()) form.append("menu", (await shrink(file)).blob, "menu" + index + ".jpg");
    if (logo && logo.size) form.append("logo", (await shrink(logo)).blob, "logo.jpg");
    for (const [index, file] of photos.entries()) form.append("photos", (await shrink(file)).blob, "photo" + index + ".jpg");
  } catch { box.textContent = "مقدرتش أفتح صورة، جربي JPEG أو PNG."; return; }
  box.textContent = "بيشغّل الـ onboarding كله... (ممكن ياخد دقيقة أو أكتر)";
  try { await trialPost(form, box); } catch { box.textContent = "حصل خطأ في الطلب."; }
});
document.getElementById("triallist").addEventListener("click", async (event) => {
  const id = event.target.dataset && event.target.dataset.archive;
  if (!id) return;
  event.target.disabled = true;
  const form = new FormData();
  form.set("kind", "trialarchive"); form.set("businessId", id);
  try { await trialPost(form, document.getElementById("trialout")); } catch { event.target.disabled = false; }
});
</script>`;

/** The posted form as the trial's input: 400 for bad input (mirrors the brand and menu forms' limits). */
export function parseTrialForm(form: Record<string, unknown>, actorId: string): { input: TrialInput; menu: File[]; brand: File[]; logo: File | null } | Failure {
  const menu = files(form.menu), brand = files(form.photos), logo = files(form.logo)[0] ?? null;
  if (menu.length > MAX_MENU_PHOTOS || brand.length > MAX_BRAND_PHOTOS) return { error: "too_many_photos", status: 400 };
  if ([...menu, ...brand, ...(logo ? [logo] : [])].some((file) => file.size > MAX_PHOTO_BYTES)) return { error: "photo_too_large", status: 400 };
  if ([...menu, ...brand, ...(logo ? [logo] : [])].some((file) => !AI_IMAGE_TYPES.includes((file.type || "image/jpeg").toLowerCase()))) return { error: "unsupported_image_type", status: 400 };
  const texts = asList(form.text).filter((value): value is string => typeof value === "string" && value.trim() !== "").slice(0, 3);
  if (!menu.length && !brand.length && !texts.length) return { error: "nothing_to_read", status: 400 };
  const businessName = String(form.businessName ?? "").trim();
  const presetId = parseBusinessTypePresetId(form.preset) ?? "restaurant";
  const phone = String(form.phone ?? "").trim();
  if (!businessName || businessName.length > 100) return { error: "invalid_business_name", status: 400 };
  if (phone && !/^\+?[0-9 ()-]{6,24}$/.test(phone)) return { error: "invalid_phone", status: 400 };
  return { menu, brand, logo, input: { actorId, businessName, presetId, language: form.pageLanguage === "en" ? "en" : "ar", phone, menuImages: [], texts, brandImages: [],
    links: String(form.links ?? "").split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean).slice(0, 10) } };
}

/** One submit: the whole onboarding on a new business. The models and their usage meter are built here; the orchestration is onboarding/trial.ts. */
export async function runTrial(env: Env, form: Record<string, unknown>, actorId: string): Promise<{ result: TrialResult; usage: UsageEntry[]; totalCostUsd: number | null; html: string; trialsHtml: string } | Failure> {
  const parsed = parseTrialForm(form, actorId);
  if ("error" in parsed) return parsed;
  const usage: UsageEntry[] = [];
  const meter = { record: (entry: UsageEntry) => { usage.push(entry); } };
  const read = async (list: File[]) => Promise.all(list.map(async (file) => ({ mimeType: (file.type || "image/jpeg").toLowerCase(), bytes: await file.arrayBuffer(), name: file.name })));
  const menuImages = (await read(parsed.menu)).map((image, index) => ({ id: `menu-${index + 1}`, name: image.name || `menu-${index + 1}`, mimeType: image.mimeType, bytes: image.bytes }));
  const brandImages = (await read(parsed.brand)).map(({ mimeType, bytes }) => ({ mimeType, bytes }));
  const logo = parsed.logo ? (await read([parsed.logo]))[0] : undefined;
  const result = await runOnboardingTrial(uncached(env), { decision: openRouterDecisionModel(uncached(env), meter), vision: openRouterTextModel(uncached(env), meter) },
    { ...parsed.input, menuImages, brandImages, ...(logo ? { logo: { mimeType: logo.mimeType, bytes: logo.bytes } } : {}) });
  const totalCostUsd = costOf(usage);
  return { result, usage, totalCostUsd, html: renderTrial(result, usage, totalCostUsd), trialsHtml: renderTrialList(await listTrials(env)) };
}

/** The archive button: the trial's business and pages go inactive (reversible, nothing deleted); the answer carries the refreshed list. */
export async function runTrialArchive(env: Env, form: Record<string, unknown>, actorId: string): Promise<{ trialsHtml: string; html: string } | Failure> {
  const businessId = String(form.businessId ?? "").trim();
  if (!businessId) return { error: "invalid_business", status: 400 };
  try { await archiveTrial(env, { businessId, actorId }); } catch (error) {
    if (error instanceof DomainError && error.status === 404) return { error: error.code, status: 404 };
    throw error;
  }
  return { html: block("اتأرشفت", line(businessId)), trialsHtml: renderTrialList(await listTrials(env)) };
}

const stepTag = (step: TrialStep) => tag(`${step.step}: ${step.status}${step.code ? ` (${step.code})` : ""}`, step.status === "ok" ? "#bfb" : step.status === "failed" ? "#fbb" : "#eee");

/** Readable HTML of one trial: the link first, then each step's answer, so a failed step never hides the ones before it. Every model or form text is escaped. */
export function renderTrial(result: TrialResult, usage: readonly UsageEntry[], totalCostUsd: number | null): string {
  const out: string[] = [];
  const { created, url, saved } = result;
  out.push(block("الصفحة", created
    ? (url ? `<div><a href="${esc(url)}" target="_blank" rel="noopener" dir="ltr" style="font-size:18px">${esc(url)}</a></div>` : line("الصفحة اتنشرت بس مفيش لينك عام هنا (PUBLIC_PROFILE_ORIGIN)")) + line(`${created.name} · ${created.slug}`)
      + line(`اتحفظ: ${saved.products} صنف، ${saved.optionGroups} مجموعة اختيارات، البراند ${saved.profile ? "أيوه" : "لا"}، template ${saved.template ?? "—"}، palette ${saved.palette ?? "—"}، نسخة منشورة ${saved.publishedVersion ?? "—"}`)
    : line("ماتعملتش صفحة (مفيش حاجة تتحط عليها، أو خطوة الإنشاء فشلت: شوفي الخطوات).")));
  out.push(block("الخطوات", result.steps.map(stepTag).join("")));
  const { menu, catalog, brand, picks, finish } = result;
  if (menu) out.push(block(`المنيو: ${menu.rows} صف`, menu.images.map((image) => tag(`${image.imageId}: ${image.status}, ${image.rows} صف${image.skipped ? ` (skipped ${image.skipped})` : ""}`)).join("")));
  if (catalog) {
    const list = (title: string, items: string[], color: string) => items.length ? block(title, items.map((item) => tag(item, color)).join("")) : "";
    out.push(block(`الكتالوج: ${catalog.products} صنف، ${catalog.categories} قسم، ${catalog.optionGroups} مجموعة اختيارات`, (catalog.unnamed ? line(`${catalog.unnamed} صف من غير اسم اتسابوا`) : "")
      + list("مش متأكد منها (اتحفظت)", catalog.unsure.map((entry) => `${entry.name}: ${entry.columns.join(", ")}`), "#fe9")
      + list(`فوق حد الكتالوج (${catalog.overLimit.length}، ما اتحفظتش)`, catalog.overLimit.map((name) => `over the catalog limit: ${name}`), "#fbb")
      + list("اختيارات وتفاصيل اتشالت", catalog.dropped.map((entry) => `${entry.name}: ${entry.notes.join(", ")}`), "#ffd")));
  }
  if (brand) {
    const templateName = (id: string) => siteTemplates.find((template) => template.id === id)?.nameEn ?? id;
    out.push(block("البراند: اللي الـ AI اختاره", (brand.refused ? tag("مرفوض (guard)", "#fbb") : "") + tag(`tone: ${brand.tone ?? "—"}${brand.tone ? "" : " (مش متأكد)"}`) + tag(`language: ${brand.languageStyle ?? "—"} → ${brand.language ?? "—"}`)
      + (picks ? tag(`About: أول اختيار (${picks.tone})`, "#cdf") + tag(`الزرار: ${picks.cta ?? "—"}`, "#cdf") + tag(`الخدمات: ${picks.services.join(", ") || "—"}`, "#cdf")
        + tag(`template: ${picks.template ? templateName(picks.template) : "—"}`, "#cdf") + tag(`palette: ${picks.palette ?? "—"}`, "#cdf") : "")
      + brand.detected.map((service) => tag(`${service.en}${service.sure ? "" : " (مش متأكد)"}`, service.sure ? "#bfb" : "#ffd")).join("")
      + (brand.unsure.length ? line(`مش متأكد من: ${brand.unsure.join(", ")}`) : "") + (brand.skipped.length ? line(`inputs اتخطّت: ${brand.skipped.join(", ")}`) : "")));
  }
  if (finish && !finish.ok) out.push(block("اترفض (من غير الكلام نفسه)", finish.rejected.map((entry) => tag(`${entry.part}: ${entry.reason}`, "#fbb")).join("")));
  if (finish?.ok) out.push(block("الحقول النهائية", (finish.profilePatch.about ? `<b dir="auto">${esc(finish.profilePatch.about.heading ?? "")}</b>${line(finish.profilePatch.about.body)}` : "")
    + (finish.profilePatch.services ?? []).map((service) => line(`${service.title}: ${service.description}`)).join("") + (finish.needsPhoto.length ? tag("كروت الخدمات محتاجة صور", "#fe9") : "")));
  out.push(block("مش داخل في التجربة لسه", tag("صور الأصناف") + tag("اللوجو والكفر") + tag("PDF")));
  out.push(costBlock(usage, totalCostUsd));
  return out.join("");
}
