// Owns the product-photos part of the staff AI check page (staging only, administrators; see staff-ai-check.ts): pick a staging page and a target
// (a catalog section by name or id, the whole catalog, the services cards, the branches, or the gallery), send up to 20 photos (the browser shrinks
// them like the menu photo) and see, for each, the guard and kind answers and the match against that page's SAVED catalog (onboarding/product-photos.ts,
// the same functions as the owner route, with the real decision model). Every text is escaped. Saves nothing.
import type { Env } from "../env";
import { openRouterDecisionModel, openRouterTextModel, type UsageEntry } from "../bot/openrouter";
import { uncached } from "../bot/openrouter-cache";
import { ModelUnavailableError } from "../bot/models";
import { AI_IMAGE_TYPES } from "../domain/ai-image-limits";
import { getCatalog } from "../domain/catalog";
import { DomainError } from "../domain/errors";
import { normaliseName } from "../bot/item-search";
import { loadPhotoTarget } from "../onboarding/photo-targets";
import { matchProductPhotos, PHOTOS_PER_BATCH, photoTargetSchema, type PhotoMatchResult, type PhotoTarget } from "../onboarding/product-photos";
import { escapeHtml as esc } from "../profile-ui/profile-view-model";
import type { CheckPage } from "./staff-ai-check-bot";
import { block, costBlock, costOf, input, line, tag } from "./staff-ai-check-brand";

const MAX_PHOTO_BYTES = 1_500_000;
type Failure = { error: string; status: 400 | 404 | 502 };

export function photosForm(pages: readonly CheckPage[]): string {
  const options = pages.map((page) => `<option value="${esc(page.id)}">${esc(page.business)} — ${esc(page.slug)}</option>`).join("");
  return `<hr><h2>صور المنتجات (product photos)</h2>
<p>بتتطابق مع الكتالوج <b>المتحفظ</b> للصفحة المختارة (staging)، ومفيش حاجة بتتحفظ. اختاري الهدف، ولو "كتالوج" اكتبي اسم القسم أو الـ id (اختياري).</p>
<form id="photos"><label>الصفحة<select name="pageId" style="${input}">${options || '<option value="">مفيش صفحات</option>'}</select></label>
<p><label>الهدف<select name="target" style="${input}"><option value="catalog">كتالوج (قسم أو كله)</option><option value="services">services</option><option value="branches">branches</option><option value="gallery">gallery</option></select></label></p>
<p><label>القسم (اسمه أو id)<input name="category" dir="auto" maxlength="100" style="${input}"></label></p>
<p><label>الصور (لحد ${PHOTOS_PER_BATCH})<input type="file" name="photos" accept="image/*" multiple style="${input}"></label></p>
<p><button type="submit" style="font-size:16px;padding:10px 20px">طابقي</button></p></form><div id="photosout" style="margin-top:12px"></div>`;
}

/** Reuses `shrink` from the page's first script. Sends the files' names (they rank the items) and the shrunk copies. */
export const PHOTOS_SCRIPT = `<script>
document.getElementById("photos").addEventListener("submit", async (event) => {
  event.preventDefault();
  const box = document.getElementById("photosout");
  const form = new FormData(event.target);
  const files = form.getAll("photos").filter((file) => file && file.size).slice(0, ${PHOTOS_PER_BATCH});
  form.delete("photos"); form.set("kind", "photos");
  if (!files.length) { box.textContent = "اختاري صور الأول."; return; }
  box.textContent = "بيصغّر الصور...";
  try { for (const file of files) form.append("photos", (await shrink(file)).blob, file.name.replace(/\\.[a-z0-9]+$/i, "") + ".jpg"); } catch { box.textContent = "مقدرتش أفتح صورة، جربي JPEG أو PNG."; return; }
  box.textContent = "بيطابق...";
  const response = await fetch(location.pathname, { method: "POST", body: form });
  const data = await response.json();
  if (data.html) box.innerHTML = data.html; else box.textContent = JSON.stringify(data, null, 2);
});
</script>`;

const asList = (value: unknown): unknown[] => Array.isArray(value) ? value : value === undefined ? [] : [value];

/** The target the form names. A category is found by id, else by its normalised name; unknown is a 404 `category_not_found`. */
async function targetOf(env: Env, scope: { businessId: string; pageId: string }, form: Record<string, unknown>): Promise<PhotoTarget | Failure> {
  const kind = String(form.target ?? "catalog");
  if (kind !== "catalog") return photoTargetSchema.parse({ kind });
  const wanted = String(form.category ?? "").trim();
  if (!wanted) return { kind: "catalog" };
  const catalog = await getCatalog(env.DB, scope).catch(() => null);
  const found = catalog?.categories.find((category) => category.id === wanted || [category.title.ar, category.title.en].some((title) => title && normaliseName(title) === normaliseName(wanted)));
  return found ? { kind: "catalog", categoryId: found.id } : { error: "category_not_found", status: 404 };
}

/** Matches the posted photos against a staging page's saved catalog (or services, branches, gallery). 400 bad input, 404 unknown page or section, 502 models down. */
export async function runPhotoCheck(env: Env, form: Record<string, unknown>): Promise<{ result: PhotoMatchResult; usage: UsageEntry[]; totalCostUsd: number | null; html: string } | Failure> {
  const files = asList(form.photos).filter((value): value is File => value instanceof File && value.size > 0);
  if (!files.length) return { error: "nothing_to_read", status: 400 };
  if (files.length > PHOTOS_PER_BATCH) return { error: "too_many_photos", status: 400 };
  if (files.some((file) => file.size > MAX_PHOTO_BYTES)) return { error: "photo_too_large", status: 400 };
  if (files.some((file) => !AI_IMAGE_TYPES.includes((file.type || "image/jpeg").toLowerCase()))) return { error: "unsupported_image_type", status: 400 };
  const page = await env.DB.prepare("SELECT id, business_id AS businessId FROM business_pages WHERE id=? AND deleted_at IS NULL").bind(String(form.pageId ?? "")).first<{ id: string; businessId: string }>();
  if (!page) return { error: "page_not_found", status: 404 };
  const scope = { businessId: page.businessId, pageId: page.id };
  const usage: UsageEntry[] = [];
  const meter = { record: (entry: UsageEntry) => { usage.push(entry); } };
  let result: PhotoMatchResult;
  let titles = new Map<string, string>();
  try {
    const target = await targetOf(env, scope, form);
    if ("error" in target) return target;
    const loaded = await loadPhotoTarget(env.DB, scope, target);
    titles = new Map(loaded.kind === "catalog" ? loaded.menu.items.map((item): [string, string] => [item.id, item.title.ar ?? item.title.en ?? item.id]) : loaded.kind === "gallery" ? [] : loaded.cards.map((card): [string, string] => [card.id, card.title]));
    result = await matchProductPhotos({ decision: openRouterDecisionModel(uncached(env), meter), vision: openRouterTextModel(uncached(env), meter) }, { target, loaded,
      images: await Promise.all(files.map(async (file, index) => ({ id: `p${index}`, name: file.name || `photo${index}`, mimeType: (file.type || "image/jpeg").toLowerCase(), bytes: await file.arrayBuffer() }))) });
  } catch (error) {
    if (error instanceof ModelUnavailableError) return { error: "model_unavailable", status: 502 };
    if (error instanceof DomainError) return { error: error.code, status: 404 };
    throw error;
  }
  const totalCostUsd = costOf(usage);
  return { result, usage, totalCostUsd, html: renderPhotos(result, files.map((file) => file.name), titles, usage, totalCostUsd) };
}

const MATCH_COLOR = { auto: "#bfb", suggested: "#ffd", none: "#eee" } as const;

/** One card per photo: its file name, status, what it shows, the match (auto or suggested, with the item's title) and up to 3 candidates. */
export function renderPhotos(result: PhotoMatchResult, names: readonly string[], titles: ReadonlyMap<string, string>, usage: readonly UsageEntry[], totalCostUsd: number | null): string {
  const cards = result.photos.map((photo, index) => block(names[index] ?? photo.imageId,
    `${tag(photo.status, photo.status === "ok" ? "#bfb" : photo.status === "refused" ? "#fbb" : "#fe9")}${photo.kind ? tag(`kind: ${photo.kind}`) : ""}${photo.gallery ? tag(`gallery: ${photo.gallery}`, "#cdf") : ""}`
    + (result.target.kind === "gallery" ? "" : tag(`match: ${photo.match}`, MATCH_COLOR[photo.match]) + (photo.itemId ? line(`→ ${titles.get(photo.itemId) ?? photo.itemId}`) : ""))
    + (photo.candidates.length ? line(`candidates: ${photo.candidates.map((candidate) => candidate.title).join(" | ")}`) : "")));
  return block(`الهدف: ${result.target.kind}${result.target.kind === "catalog" && result.target.categoryId ? ` (${result.target.categoryId})` : ""}`, tag(result.reviewed ? "تمام" : "الموديل مش متاح", result.reviewed ? "#bfb" : "#fbb")) + cards.join("") + costBlock(usage, totalCostUsd);
}
