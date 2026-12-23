// Owns the brand part of the staff AI check page (staging only, administrators; see staff-ai-check.ts): the form (business name, page
// language, business type, up to 3 texts, 10 links, 6 photos that the browser shrinks like the menu photo), step 1 (suggestBrand with
// the real models on the same inputs the owner's /brand route builds; the plan is T3 for the check) shown as tappable choices (three About
// options, button options, services to tick, and a "write your own" box for each), and step 2 (finishBrand on the picks, the page's own
// validators on the final fields). Every text from a model or the form is escaped. Saves nothing.
import type { Env } from "../env";
import { openRouterDecisionModel, openRouterTextModel, type UsageEntry } from "../bot/openrouter";
import { uncached } from "../bot/openrouter-cache";
import { ModelUnavailableError } from "../bot/models";
import { AI_IMAGE_TYPES } from "../domain/ai-image-limits";
import { getEntitlements } from "../domain/entitlements";
import { validateProfileCtas } from "../domain/profile-cta";
import { validateProfileLabels } from "../domain/profile-labels";
import { getBusinessTypePreset, listBusinessTypePresets, parseBusinessTypePresetId } from "../domain/profile-presentation";
import { validateProfileTranslations } from "../domain/profile-translations";
import { validateProfileContentFields } from "../domain/profile-validation";
import { siteTemplates } from "../domain/site-templates";
import { suggestBrand, type BrandSuggestions } from "../onboarding/brand";
import { brandFinishSchema, finishBrand, type BrandFinish } from "../onboarding/brand-finish";
import { brandPalettes } from "../onboarding/brand-input";
import { cleanLogoColours } from "../onboarding/template-rank";
import { escapeHtml as esc } from "../profile-ui/profile-view-model";

const MAX_PHOTO_BYTES = 1_500_000;

/** The form, placed under the voice and menu form. Its script reuses `shrink` and `MAX_SIDE` (equal to AI_IMAGE_MAX_SIDE) from the page's first script. */
export function brandForm(): string {
  const presets = listBusinessTypePresets().map((preset) => `<option value="${preset.id}"${preset.id === "restaurant" ? " selected" : ""}>${preset.id}</option>`).join("");
  const field = "display:block;width:100%;box-sizing:border-box;font-size:16px;padding:8px;margin-top:4px";
  return `<hr><h2>تجربة البراند (brand)</h2>
<p>اكتبي اسم المكان وكام نص ولينكات وصور المكان. بيشغّل نفس خطوة البراند بالموديلات الحقيقية على T3، ومفيش حاجة بتتحفظ.</p>
<form id="brand">
<p><label>اسم المكان<input name="businessName" value="Sunnyside Café" dir="auto" style="${field}"></label></p>
<p><label>لغة الصفحة<select name="pageLanguage" style="${field}"><option value="ar">ar</option><option value="en">en</option></select></label></p>
<p><label>نوع النشاط<select name="preset" style="${field}">${presets}</select></label></p>
<p><label>نص من المالك (بايو، كابشن)<textarea name="text" rows="3" dir="auto" style="${field}"></textarea></label></p>
<p><textarea name="text" rows="3" dir="auto" placeholder="نص تاني" style="${field}"></textarea></p>
<p><textarea name="text" rows="3" dir="auto" placeholder="نص تالت" style="${field}"></textarea></p>
<p><label>لينكات السوشيال (لينك في كل سطر، مش بتتفتح)<textarea name="links" rows="3" dir="ltr" style="${field}"></textarea></label></p>
<p><label>ألوان اللوجو (hex مفصولة بمسافة أو فاصلة، الأغلب أولًا، مثال: #1f3d2b #c9a24a؛ اختياري: بتختار الـ template بالألوان)<input name="logoColors" dir="ltr" placeholder="#1f3d2b #c9a24a" style="${field}"></label></p>
<p><label>صورة اللوجو (اختياري، JPEG أو PNG؛ لو مكتبتيش ألوان فوق، d1 بيقرا ألوانها من الصورة)<input type="file" name="logo" accept="image/jpeg,image/png" style="${field}"></label></p>
<p><label>صور (لحد 6: سكرينشوت سوشيال أو صور المكان، مش المنيو)<input type="file" name="photos" accept="image/*" multiple style="${field}"></label></p>
<p><button type="submit" style="font-size:16px;padding:10px 20px">جرّب البراند</button></p></form>
<div id="brandout" style="margin-top:12px"></div>`;
}

export const BRAND_SCRIPT = `<script>
let brandData = null;
const brandPost = async (form, box) => {
  const response = await fetch(location.pathname, { method: "POST", body: form });
  const data = await response.json();
  if (data.html) {
    box.innerHTML = data.html;
    const raw = document.createElement("pre");
    raw.dir = "ltr"; raw.style.cssText = "white-space:pre-wrap;background:#f4f4f4;padding:12px;border-radius:8px;overflow-x:auto";
    raw.textContent = JSON.stringify(data.brand || data.result, null, 2);
    const details = document.createElement("details"); const summary = document.createElement("summary");
    summary.textContent = "JSON كامل"; details.append(summary, raw); box.append(details);
  } else box.textContent = JSON.stringify(data, null, 2);
  return data;
};
document.getElementById("brand").addEventListener("submit", async (event) => {
  event.preventDefault();
  const box = document.getElementById("brandout");
  const form = new FormData(event.target);
  form.set("kind", "brand");
  const photos = form.getAll("photos").filter((file) => file && file.size).slice(0, 6);
  form.delete("photos");
  const logo = form.get("logo");
  form.delete("logo");
  box.textContent = photos.length || (logo && logo.size) ? "بيصغّر الصور..." : "بيجرّب...";
  try {
    if (logo && logo.size) form.append("logo", (await shrink(logo)).blob, "logo.jpg");
    for (const [index, photo] of photos.entries()) form.append("photos", (await shrink(photo)).blob, "photo" + index + ".jpg");
  } catch { box.textContent = "مقدرتش أفتح صورة، جربي JPEG أو PNG."; return; }
  box.textContent = "بيجرّب... (ممكن ياخد نص دقيقة)";
  brandData = (await brandPost(form, box)).brand || null;
});
document.getElementById("brandout").addEventListener("submit", async (event) => {
  if (event.target.id !== "brandpick" || !brandData) return;
  event.preventDefault();
  const pick = new FormData(event.target);
  const val = (name) => String(pick.get(name) || "").trim();
  const choice = val("about");
  const option = brandData.aboutOptions[Number(choice)];
  const body = { tone: (option && option.tone) || brandData.tone || (brandData.aboutOptions[0] && brandData.aboutOptions[0].tone) || "friendly",
    language: brandData.languageChoice, contact: brandData.contact, detected: brandData.detected.filter((item) => item.sure).map((item) => item.id), batch: false };
  if (option) { const copy = Object.assign({}, option); delete copy.tone; body.about = { option: copy }; }
  else if (choice === "custom") body.about = { custom: { heading: val("aboutHeading") || undefined, body: val("aboutBody") }, polish: pick.get("polish") === "on" };
  else { document.getElementById("brandfinal").textContent = "اختاري About الأول."; return; }
  const cta = val("cta");
  if (cta === "custom") body.cta = { custom: { label: val("ctaLabel"), to: val("ctaTo") || undefined } };
  else if (cta) body.cta = { id: brandData.ctaOptions[Number(cta)].id };
  const ids = pick.getAll("service");
  const custom = val("svcTitle") || val("svcText") ? [{ title: val("svcTitle"), description: val("svcText"), actionLabel: val("svcLabel") || undefined }] : [];
  body.services = { ids: ids, custom: custom };
  if (val("template")) body.template = val("template");
  if (val("palette")) body.palette = val("palette");
  const form = new FormData(document.getElementById("brand"));
  const send = new FormData();
  send.set("kind", "brandfinish"); send.set("payload", JSON.stringify(body));
  send.set("preset", String(form.get("preset") || "")); send.set("businessName", String(form.get("businessName") || ""));
  const out = document.getElementById("brandfinal");
  out.textContent = "بيكمّل...";
  await brandPost(send, out);
});
</script>`;

const asList = (value: unknown): unknown[] => Array.isArray(value) ? value : value === undefined ? [] : [value];

type Failure = { error: string; status: 400 | 502 };
export type BrandCheck = { brand: BrandSuggestions; usage: UsageEntry[]; totalCostUsd: number | null; html: string };
export type FinishCheck = { result: BrandFinish; validators: Record<string, string>; usage: UsageEntry[]; totalCostUsd: number | null; html: string };

export const costOf = (usage: readonly UsageEntry[]) => {
  const known = usage.filter((entry) => entry.costUsd !== null);
  return known.length ? Number(known.reduce((sum, entry) => sum + entry.costUsd!, 0).toFixed(6)) : null;
};

/** Step 1 on the posted form. 400 for bad input, 502 when the models are not reachable. */
export async function runBrandCheck(env: Env, form: Record<string, unknown>): Promise<BrandCheck | Failure> {
  const texts = asList(form.text).filter((value): value is string => typeof value === "string" && value.trim() !== "").slice(0, 3);
  const links = String(form.links ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 10);
  const files = asList(form.photos).filter((value): value is File => value instanceof File && value.size > 0);
  if (files.length > 6) return { error: "too_many_photos", status: 400 };
  if (files.some((file) => file.size > MAX_PHOTO_BYTES)) return { error: "photo_too_large", status: 400 };
  if (files.some((file) => !AI_IMAGE_TYPES.includes((file.type || "image/jpeg").toLowerCase()))) return { error: "unsupported_image_type", status: 400 };
  if (!texts.length && !files.length) return { error: "nothing_to_read", status: 400 };
  const presetId = parseBusinessTypePresetId(form.preset) ?? "restaurant";
  const pageLanguage = form.pageLanguage === "en" ? "en" : "ar";
  const businessName = String(form.businessName ?? "").trim().slice(0, 120) || "Test café";
  const logoColors = cleanLogoColours(String(form.logoColors ?? "").split(/[\s,;]+/));
  const logoFile = asList(form.logo).find((value): value is File => value instanceof File && value.size > 0);
  if (logoFile && (logoFile.size > MAX_PHOTO_BYTES || !AI_IMAGE_TYPES.includes((logoFile.type || "image/jpeg").toLowerCase()))) return { error: logoFile.size > MAX_PHOTO_BYTES ? "photo_too_large" : "unsupported_image_type", status: 400 };
  const logo = logoFile && !logoColors.length ? { mimeType: (logoFile.type || "image/jpeg").toLowerCase(), bytes: await logoFile.arrayBuffer() } : null;
  const usage: UsageEntry[] = [];
  const meter = { record: (entry: UsageEntry) => { usage.push(entry); } };
  const palettes = await brandPalettes(env.DB);
  let brand: BrandSuggestions;
  try {
    brand = await suggestBrand({ decision: openRouterDecisionModel(uncached(env), meter), vision: openRouterTextModel(uncached(env), meter) }, { businessName, pageLanguage, batch: false, links, texts, palettes, logoColors, ...(logo ? { logo } : {}),
      preset: getBusinessTypePreset(presetId), cartEntitled: getEntitlements("T3").cart,
      images: await Promise.all(files.map(async (file) => ({ mimeType: (file.type || "image/jpeg").toLowerCase(), bytes: await file.arrayBuffer() }))) });
  } catch (error) {
    if (error instanceof ModelUnavailableError) return { error: "model_unavailable", status: 502 };
    throw error;
  }
  const totalCostUsd = costOf(usage);
  return { brand, usage, totalCostUsd, html: renderBrand(brand, usage, totalCostUsd, palettes) };
}

/** Step 2 on the owner's picks (the same body the owner route takes). 400 for a payload the schema refuses, 502 when the models are not reachable. */
export async function runBrandFinish(env: Env, form: Record<string, unknown>): Promise<FinishCheck | Failure> {
  let parsed: ReturnType<typeof brandFinishSchema.safeParse>;
  try { parsed = brandFinishSchema.safeParse(JSON.parse(String(form.payload ?? ""))); } catch { return { error: "invalid_payload", status: 400 }; }
  if (!parsed.success) return { error: "invalid_payload", status: 400 };
  const usage: UsageEntry[] = [];
  const meter = { record: (entry: UsageEntry) => { usage.push(entry); } };
  const palettes = await brandPalettes(env.DB);
  let result: BrandFinish;
  try {
    result = await finishBrand({ decision: openRouterDecisionModel(uncached(env), meter), vision: openRouterTextModel(uncached(env), meter) }, parsed.data,
      { businessName: String(form.businessName ?? "").trim().slice(0, 120) || "Test café", preset: getBusinessTypePreset(parseBusinessTypePresetId(form.preset) ?? "restaurant"),
        cartEntitled: getEntitlements("T3").cart, palettes });
  } catch (error) {
    if (error instanceof ModelUnavailableError) return { error: "model_unavailable", status: 502 };
    throw error;
  }
  // the final fields as a draft, through the page's own validators
  const validators: Record<string, string> = {};
  if (result.ok) {
    const draft = { language: result.profilePatch.language ?? parsed.data.language.primary, ...result.profilePatch };
    for (const [name, check] of [["labels", validateProfileLabels], ["ctas", validateProfileCtas], ["translations", validateProfileTranslations], ["contentFields", validateProfileContentFields]] as const) {
      try { check(draft); validators[name] = "ok"; } catch (error) { validators[name] = `FAIL ${error instanceof Error ? error.message : "invalid"}`; }
    }
  }
  const totalCostUsd = costOf(usage);
  return { result, validators, usage, totalCostUsd, html: renderFinish(result, validators, usage, totalCostUsd, palettes) };
}

export const block = (title: string, body: string) => `<section style="border:1px solid #ddd;border-radius:10px;padding:10px 12px;margin:10px 0"><h3 style="margin:0 0 6px;font-size:16px">${esc(title)}</h3>${body}</section>`;
export const line = (text: string) => `<div dir="auto" style="margin:4px 0;overflow-wrap:anywhere">${esc(text)}</div>`;
export const tag = (text: string, color = "#eee") => `<span dir="auto" style="display:inline-block;background:${color};border-radius:6px;padding:2px 8px;margin:2px;font-size:14px">${esc(text)}</span>`;
const lang = (code: string) => `<small style="color:#666">${esc(code)}</small>`;
export const input = "box-sizing:border-box;width:100%;font-size:16px;padding:8px;margin-top:4px";
/** One tappable choice: a card with a radio or checkbox; the label is the whole card so a tap anywhere picks it. */
export const choice = (type: "radio" | "checkbox", name: string, value: string, body: string, checked = false) =>
  `<label style="display:block;border:1px solid #ccc;border-radius:10px;padding:10px;margin:8px 0"><input type="${type}" name="${name}" value="${esc(value)}"${checked ? " checked" : ""} style="width:20px;height:20px;vertical-align:middle;margin-inline-end:8px">${body}</label>`;
const aboutBlock = (about: { heading?: string; body?: string }) => `${about.heading ? `<b dir="auto">${esc(about.heading)}</b>` : ""}${about.body ? line(about.body) : ""}`;
const labelLines = (labels: Record<string, unknown> | undefined) => Object.entries(labels ?? {}).filter(([id]) => id !== "i18n").map(([id, text]) => line(`${id}: ${String(text)}`)).join("");

/** Readable HTML of step 1: the status, then the choices as one form (About, button, services, template and palette, each with a "write your own" card). Every model or form text goes through escapeHtml; only fixed markup is unescaped. */
export function renderBrand(brand: BrandSuggestions, usage: readonly UsageEntry[], totalCostUsd: number | null, palettes: ReadonlyArray<{ id: string; nameEn: string }>): string {
  const out: string[] = [];
  out.push(block("الحالة", `${brand.refused ? tag("مرفوض (guard)", "#fbb") : tag("تمام", "#bfb")}${tag(`tone: ${brand.tone ?? "—"}`)}${tag(`language: ${brand.languageStyle ?? "—"} → ${brand.language ?? "—"}`)}`
    + `${tag(`switch: ${brand.languageSwitch === null ? "—" : String(brand.languageSwitch)}`)}${brand.flags.map((flag) => tag(flag, "#fe9")).join("")}`
    + (brand.unsure.length ? line(`مش متأكد من: ${brand.unsure.join(", ")}`) : "")
    + Object.entries(brand.candidates).map(([id, options]) => line(`${id}: ${options.join(" / ")}`)).join("")
    + (brand.skipped.length ? line(`inputs اتخطّت: ${brand.skipped.join(", ")}`) : "")));
  if (!brand.refused) {
    const templateName = (id: string) => siteTemplates.find((template) => template.id === id)?.nameEn ?? id;
    const paletteName = (id: string) => palettes.find((palette) => palette.id === id)?.nameEn ?? id;
    const about = brand.aboutOptions.map((option, index) => choice("radio", "about", String(index), `${tag(option.tone, "#cdf")}${aboutBlock(option)}`
      + Object.entries(option.i18n ?? {}).map(([code, text]) => `${lang(`i18n.${code}`)}${aboutBlock(text ?? {})}`).join("")));
    const buttons = brand.ctaOptions.map((option, index) => choice("radio", "cta", String(index), `${tag(option.id, "#cdf")}${option.bookNow ? line(`bookNow.to: ${option.bookNow.to ?? "—"}`) : ""}${labelLines(option.labels)}`));
    const services = brand.serviceOptions.map((service) => choice("checkbox", "service", service.id, `<b dir="auto">${esc(`${service.ar} / ${service.en}`)}</b> `
      + (service.source === "suggested" ? tag("مقترح، مش من اللي بعتّيه (suggested, not from your inputs)", "#ffd") : tag("من اللي بعتّيه", "#bfb")), service.source === "detected"));
    const pickers = (name: string, ids: string[], nameOf: (id: string) => string) => ids.length ? `<select name="${name}" style="${input}"><option value="">—</option>${ids.map((id) => `<option value="${esc(id)}">${esc(nameOf(id))}</option>`).join("")}</select>` : line("—");
    // the template picker: the three options (the closest colour match marked), then "choose another" with the full list
    const templatePicker = `<select name="template" style="${input}"><option value="">—</option>${brand.templateIds.map((id) => `<option value="${esc(id)}">${esc(templateName(id))}${id === brand.templateChoice.closest ? " ★ الأقرب بالألوان" : ""}</option>`).join("")}`
      + `<optgroup label="اختاري تاني (choose another)">${siteTemplates.filter((template) => !brand.templateIds.includes(template.id)).map((template) => `<option value="${esc(template.id)}">${esc(template.nameEn)}</option>`).join("")}</optgroup></select>`;
    out.push(`<form id="brandpick">`
      + block("About: اختاري واحد", (about.join("") || line("الكاتب مرجعش نص مناسب")) + choice("radio", "about", "custom", `<b>اكتبي بنفسك</b><input name="aboutHeading" maxlength="40" dir="auto" placeholder="العنوان" style="${input}">`
        + `<textarea name="aboutBody" rows="3" maxlength="500" dir="auto" placeholder="الوصف" style="${input}"></textarea><label style="display:block;margin-top:6px"><input type="checkbox" name="polish"> حسّن صياغته (بعد الفحص)</label>`))
      + block("الزرار الرئيسي", buttons.join("") + choice("radio", "cta", "custom", `<b>اكتبي بنفسك</b><input name="ctaLabel" maxlength="18" dir="auto" placeholder="الكلمة على الزرار" style="${input}">`
        + `<select name="ctaTo" style="${input}"><option value="">بدون وجهة</option><option value="whatsapp">whatsapp</option><option value="call">call</option><option value="sms">sms</option></select>`))
      + block("الخدمات (كروت بدون صورة، محتاجة صورة)", services.join("") + `<div style="border:1px dashed #ccc;border-radius:10px;padding:10px;margin:8px 0"><b>خدمة من عندك</b><input name="svcTitle" maxlength="32" dir="auto" placeholder="العنوان" style="${input}">`
        + `<textarea name="svcText" rows="2" maxlength="125" dir="auto" placeholder="الوصف" style="${input}"></textarea><input name="svcLabel" maxlength="18" dir="auto" placeholder="كلمة الزرار (اختياري)" style="${input}"></div>`)
      + block("Template وPalette (اختياري)", templatePicker + line(`template: ${brand.templateChoice.source === "colour" ? `بالألوان، المرشحين: ${brand.templateChoice.candidates.map(templateName).join(" / ")}` : "من غير ألوان لوجو (look)"}`) + pickers("palette", brand.paletteIds, paletteName))
      + `<button type="submit" style="font-size:16px;padding:10px 20px">كمّل (finish)</button></form><div id="brandfinal" style="margin-top:12px"></div>`);
    out.push(block("أنواع الطلب والواي فاي", `${brand.orderModes.modes.map((mode) => tag(mode, "#cdf")).join("") || tag("مفيش")}${brand.orderModes.note ? line(`note: ${brand.orderModes.note}`) : ""}`
      + line(`Wi-Fi quick action: ${brand.wifiQuickAction ? "أيوه" : "لا"}`)));
    out.push(block("اللي اتكشف", brand.detected.map((service) => tag(`${service.en}${service.sure ? "" : " (مش متأكد)"}`, service.sure ? "#bfb" : "#ffd")).join("") || tag("—")));
  }
  out.push(costBlock(usage, totalCostUsd));
  return out.join("");
}

export function costBlock(usage: readonly UsageEntry[], totalCostUsd: number | null): string {
  return block(`التكلفة: ${totalCostUsd === null ? "—" : `$${totalCostUsd}`} (${usage.length} طلبات)`, `<table dir="ltr" style="font-size:13px;border-collapse:collapse;width:100%">`
    + usage.map((entry) => `<tr><td>${esc(entry.model)}</td><td>${entry.ms} ms</td><td>${entry.promptTokens}/${entry.completionTokens}</td><td>${entry.costUsd === null ? "—" : `$${entry.costUsd}`}</td>`
      + `<td>${entry.error ? esc(entry.error) : ""}</td></tr>`).join("") + `</table>`);
}

/** Readable HTML of step 2: the final page fields, or which parts were refused (never their text). */
export function renderFinish(result: BrandFinish, validators: Record<string, string>, usage: readonly UsageEntry[], totalCostUsd: number | null, palettes: ReadonlyArray<{ id: string; nameEn: string }>): string {
  if (!result.ok) return block("اترفض", result.rejected.map((entry) => tag(`${entry.part}: ${entry.reason}`, "#fbb")).join("") + line("الكلام نفسه مش بيتعرض.")) + costBlock(usage, totalCostUsd);
  const patch = result.profilePatch;
  const out: string[] = [];
  out.push(block("About", patch.about ? aboutBlock(patch.about) + Object.entries(patch.about.i18n ?? {}).map(([code, text]) => `<hr>${lang(`i18n.${code}`)}${aboutBlock(text ?? {})}`).join("") + (result.polished ? tag("اتحسّن", "#bfb") : "") : line("مفيش")));
  const i18n = patch.labels?.i18n ? Object.entries(patch.labels.i18n).map(([code, texts]) => Object.entries(texts ?? {}).map(([id, text]) => line(`i18n.${code}.${id}: ${String(text)}`)).join("")).join("") : "";
  out.push(block("الزرار الرئيسي والـ labels", (patch.bookNow ? line(`bookNow.to: ${patch.bookNow.to ?? "—"}`) : "") + labelLines(patch.labels) + i18n || line("مفيش")));
  out.push(block(`كروت الخدمات (${patch.services?.length ?? 0})`, (patch.services ?? []).map((service) => `<div style="border-top:1px solid #eee;padding-top:6px">`
    + `<b dir="auto">${esc(service.title)}</b> ${result.needsPhoto.includes(service.id) ? tag("محتاج صورة (needsPhoto)", "#fe9") : ""}${line(service.description)}`
    + (service.actionLabel ? line(`زرار: ${service.actionLabel}`) : "") + (service.cta ? line(`cta.to: ${service.cta.to ?? "—"}`) : "")
    + (service.i18n ? Object.entries(service.i18n).map(([code, text]) => `${lang(`i18n.${code}`)}${line([text?.title, text?.description, text?.actionLabel].filter(Boolean).join(" | "))}`).join("") : "") + `</div>`).join("") || line("مفيش كروت")));
  out.push(block("أنواع الطلب والواي فاي والـ template", `${result.orderModes.modes.map((mode) => tag(mode, "#cdf")).join("") || tag("مفيش")}${result.orderModes.note ? line(`note: ${result.orderModes.note}`) : ""}`
    + line(`Wi-Fi quick action: ${result.wifiQuickAction ? "أيوه" : "لا"}`) + line(`template: ${result.templateId ?? "—"} | palette: ${palettes.find((palette) => palette.id === result.paletteId)?.nameEn ?? result.paletteId ?? "—"}`)
    + (result.unsure.length ? line(`مش متأكد من: ${result.unsure.join(", ")}`) : "")));
  out.push(block("Validators", Object.entries(validators).map(([name, check]) => tag(`${name}: ${check}`, check === "ok" ? "#bfb" : "#fbb")).join("")));
  out.push(costBlock(usage, totalCostUsd));
  return out.join("");
}
