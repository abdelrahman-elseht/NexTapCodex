// Owns the menu-extras part of the staff AI check page (staging only, administrators; see staff-ai-check.ts): the rows the menu reader found shown
// with their options, details and notes, then the suggestions on them (add-on groups per section as three tappable choices plus "write your own"
// names, and short descriptions to keep, edit or skip) and the validated result of the picks (menu-suggest.ts, the same functions as the owner routes).
// Every text from a model or the form is escaped. Saves nothing; each press spends only what it calls.
import type { Env } from "../env";
import { openRouterDecisionModel, openRouterTextModel, type UsageEntry } from "../bot/openrouter";
import { uncached } from "../bot/openrouter-cache";
import { ModelUnavailableError } from "../bot/models";
import type { MenuReadResult } from "../onboarding/menu";
import { finishMenuPicks, menuFinishSchema, menuSuggestSchema, suggestMenuExtras, type MenuFinish, type MenuSuggestions } from "../onboarding/menu-suggest";
import { escapeHtml as esc } from "../profile-ui/profile-view-model";
import { block, choice, costBlock, costOf, input, line, tag } from "./staff-ai-check-brand";

type Failure = { error: string; status: 400 | 502 };
const label = (text: { ar?: string; en?: string }) => [text.ar, text.en].filter(Boolean).join(" / ");

/** The rows as cards: name, section, price, option groups (a choice with what it adds), details, and what the importer's cell could not hold. */
export function renderMenuRows(read: MenuReadResult): string {
  const cards = read.rows.map((row, index) => block(`${index}. ${[row.values["name AR"], row.values["name EN"]].filter(Boolean).join(" / ")}`,
    line(`${row.values.section || "—"} · ${row.values.price || "—"}`) + (row.unsure.length ? tag(`مش متأكد: ${row.unsure.join(", ")}`, "#fe9") : "")
    + row.notes.map((note) => tag(note, "#ffd")).join("")
    + row.options.map((group) => `<div style="margin:4px 0">${tag(`${group.selection ?? "single"} · ${label(group.title)}`, "#cdf")}${group.values.map((value) => {
      const own = typeof value === "string" ? { en: value } : "label" in value ? (typeof value.label === "string" ? { en: value.label } : value.label) : value;
      const plus = typeof value === "object" && "priceMinorDelta" in value && value.priceMinorDelta ? ` +${value.priceMinorDelta / 100}` : "";
      return tag(`${label(own)}${plus}`);
    }).join("")}</div>`).join("")
    + (row.details ? line(`details: ${JSON.stringify(row.details)}`) : "") + (row.values["option groups"] ? line(`CSV: ${row.values["option groups"]}`) : "")));
  return `<div id="menurows">${cards.join("") || line("مفيش صفوف")}</div>`
    + `<p><button type="button" id="menusuggest" style="font-size:16px;padding:10px 20px">اقترح إضافات ووصف</button></p><div id="menusuggestout"></div>`;
}

/** Step: suggestions on the rows (`payload` is the menuSuggestSchema body), real models, the page language from the form. */
export async function runMenuSuggest(env: Env, form: Record<string, unknown>): Promise<{ result: MenuSuggestions; usage: UsageEntry[]; totalCostUsd: number | null; html: string } | Failure> {
  let parsed: ReturnType<typeof menuSuggestSchema.safeParse>;
  try { parsed = menuSuggestSchema.safeParse(JSON.parse(String(form.payload ?? ""))); } catch { return { error: "invalid_payload", status: 400 }; }
  if (!parsed.success) return { error: "invalid_payload", status: 400 };
  const language = form.language === "en" ? "en" : "ar";
  const usage: UsageEntry[] = [];
  const meter = { record: (entry: UsageEntry) => { usage.push(entry); } };
  let result: MenuSuggestions;
  try { result = await suggestMenuExtras({ decision: openRouterDecisionModel(uncached(env), meter), vision: openRouterTextModel(uncached(env), meter) }, { ...parsed.data, batch: false }, language); } catch (error) {
    if (error instanceof ModelUnavailableError) return { error: "model_unavailable", status: 502 };
    throw error;
  }
  const totalCostUsd = costOf(usage);
  const names = new Map(parsed.data.categories.flatMap((entry) => entry.items.map((item): [string, string] => [item.key, item.name])));
  return { result, usage, totalCostUsd, html: renderSuggestions(result, parsed.data.categories.map((entry) => ({ key: entry.key, title: entry.title })), names, usage, totalCostUsd, language) };
}

/** Suggestions as tappable choices: per section the suggested groups (names only, "suggested, not on your menu"), none, or the owner's own names; then each suggested description with an edit box. */
export function renderSuggestions(result: MenuSuggestions, categories: ReadonlyArray<{ key: string; title: string }>, names: ReadonlyMap<string, string>, usage: readonly UsageEntry[], totalCostUsd: number | null, language: "ar" | "en"): string {
  if (result.refused) return block("اترفض", tag(result.reason, "#fbb") + line("الكلام نفسه مش بيتعرض.")) + costBlock(usage, totalCostUsd);
  const sections = categories.map((category) => {
    const groups = result.addOns.map((suggestion, index) => ({ suggestion, index })).filter(({ suggestion }) => suggestion.categoryKey === category.key);
    return block(`إضافات: ${category.title}`, groups.map(({ suggestion, index }) => choice("radio", `addon:${category.key}`, `g${index}`,
      `${tag(label(suggestion.group.title), "#cdf")}${tag(suggestion.note.ar, "#ffd")}${suggestion.group.values.map((value) => tag(label(value as { ar?: string; en?: string }))).join("")}`
      + line(`تنطبق على ${suggestion.applyTo.length} صنف، ${suggestion.tooBig.length} مش هتكفي (8192 بايت). السعر على المالك.`))).join("")
      + choice("radio", `addon:${category.key}`, "none", "<b>من غير</b>", true)
      + choice("radio", `addon:${category.key}`, "custom", `<b>اكتبي بنفسك</b><input name="title:${esc(category.key)}" maxlength="40" dir="auto" placeholder="اسم المجموعة (إضافات)" style="${input}">`
        + `<textarea name="names:${esc(category.key)}" rows="2" dir="auto" placeholder="الأسماء، واحد في كل سطر (بدون أسعار)" style="${input}"></textarea>`));
  });
  const descriptions = result.descriptions.map((entry) => `<label style="display:block;border:1px solid #ccc;border-radius:10px;padding:10px;margin:8px 0"><b dir="auto">${esc(names.get(entry.itemKey) ?? entry.itemKey)}</b> ${tag("مقترح (suggested)", "#ffd")}`
    + `<textarea name="desc:${esc(entry.itemKey)}" rows="2" dir="auto" style="${input}">${esc(entry.text[language] ?? "")}</textarea></label>`);
  return `<form id="menupick">${sections.join("")}${block("وصف مقترح (عدّلي أو امسحي اللي مش عايزاه)", descriptions.join("") || line("مفيش"))}`
    + `<button type="submit" style="font-size:16px;padding:10px 20px">كمّل (finish)</button></form><div id="menufinal" style="margin-top:12px"></div>${costBlock(usage, totalCostUsd)}`;
}

/** The picks (`payload` is the menuFinishSchema body): the owner's own names through the validators only, descriptions through the guard first. */
export async function runMenuFinish(env: Env, form: Record<string, unknown>): Promise<{ result: MenuFinish; usage: UsageEntry[]; totalCostUsd: number | null; html: string } | Failure> {
  let parsed: ReturnType<typeof menuFinishSchema.safeParse>;
  try { parsed = menuFinishSchema.safeParse(JSON.parse(String(form.payload ?? ""))); } catch { return { error: "invalid_payload", status: 400 }; }
  if (!parsed.success) return { error: "invalid_payload", status: 400 };
  const usage: UsageEntry[] = [];
  const meter = { record: (entry: UsageEntry) => { usage.push(entry); } };
  let result: MenuFinish;
  try { result = await finishMenuPicks({ decision: openRouterDecisionModel(uncached(env), meter) }, parsed.data, form.language === "en" ? "en" : "ar"); } catch (error) {
    if (error instanceof ModelUnavailableError) return { error: "model_unavailable", status: 502 };
    throw error;
  }
  const totalCostUsd = costOf(usage);
  const html = block("إضافات جاهزة", result.addOns.map((entry) => `<div>${tag(entry.categoryKey, "#cdf")}${tag(label(entry.group.title))}${entry.group.values.map((value) => tag(label(value as { ar?: string; en?: string }))).join("")}`
      + line(`تنطبق على ${entry.applyTo.length}، مش هتكفي ${entry.tooBig.length}`) + `</div>`).join("") || line("مفيش"))
    + block("أوصاف جاهزة", result.descriptions.map((entry) => line(`${entry.itemKey}: ${label(entry.text)}`)).join("") || line("مفيش"))
    + (result.rejected.length ? block("اترفض (من غير الكلام نفسه)", result.rejected.map((entry) => tag(`${entry.part} ${entry.ref}: ${entry.reason}`, "#fbb")).join("")) : "")
    + costBlock(usage, totalCostUsd);
  return { result, usage, totalCostUsd, html };
}

/** The page's script for the rows' suggestion and finish steps; `window.menuShow` is called by the first form's script with the check's answer. */
export const MENU_SCRIPT = `<script>
let menuRows = [], menuSuggested = null, menuCategories = [];
const menuBox = () => document.getElementById("menuextras");
const menuPost = async (form, box) => {
  const response = await fetch(location.pathname, { method: "POST", body: form });
  const data = await response.json();
  if (data.html) box.innerHTML = data.html; else box.textContent = JSON.stringify(data, null, 2);
  return data;
};
window.menuShow = (data) => {
  const box = menuBox();
  if (!data.menu || !data.menu.html) { box.innerHTML = ""; return; }
  menuRows = data.menu.rows || []; menuSuggested = null;
  box.innerHTML = data.menu.html;
};
menuBox().addEventListener("click", async (event) => {
  if (event.target.id !== "menusuggest") return;
  const bySection = new Map();
  menuRows.forEach((row, index) => {
    const section = row.section || "—";
    if (!bySection.has(section)) bySection.set(section, []);
    bySection.get(section).push({ key: String(index), name: row["name AR"] || row["name EN"] || "—", hasDescription: Boolean(row["description AR"] || row["description EN"]),
      optionsBytes: new TextEncoder().encode(JSON.stringify(row.options || [])).length,
      optionLabels: (row.options || []).flatMap((group) => group.values.map((value) => typeof value === "string" ? value : (value.label && (value.label.ar || value.label.en)) || value.ar || value.en || "")).filter(Boolean).slice(0, 60) });
  });
  menuCategories = [...bySection].slice(0, 12).map(([title, items], index) => ({ key: "c" + index, title, items: items.slice(0, 100) }));
  const form = new FormData();
  form.set("kind", "menusuggest"); form.set("language", document.querySelector("#check [name=language]").value);
  form.set("payload", JSON.stringify({ categories: menuCategories }));
  const out = document.getElementById("menusuggestout");
  out.textContent = "بيقترح... (ممكن ياخد نص دقيقة)";
  menuSuggested = (await menuPost(form, out)).result || null;
});
menuBox().addEventListener("submit", async (event) => {
  if (event.target.id !== "menupick" || !menuSuggested) return;
  event.preventDefault();
  const pick = new FormData(event.target), lang = document.querySelector("#check [name=language]").value;
  const addOns = [];
  for (const category of menuCategories) {
    const choice = String(pick.get("addon:" + category.key) || "none");
    const items = category.items.map((item) => ({ key: item.key, optionsBytes: item.optionsBytes }));
    if (choice === "custom") {
      const names = String(pick.get("names:" + category.key) || "").split(/\\r?\\n|,|،/).map((name) => name.trim()).filter(Boolean);
      if (names.length) addOns.push({ categoryKey: category.key, title: String(pick.get("title:" + category.key) || "").trim() || undefined, names: names.slice(0, 8), items });
    } else if (choice.startsWith("g")) {
      const group = menuSuggested.addOns[Number(choice.slice(1))];
      if (group) addOns.push({ categoryKey: category.key, names: group.group.values.map((value) => value[lang] || value.ar || value.en), title: group.group.title[lang] || group.group.title.en || group.group.title.ar, items });
    }
  }
  const descriptions = [];
  for (const [name, value] of pick.entries()) if (name.startsWith("desc:") && String(value).trim()) descriptions.push({ itemKey: name.slice(5), text: String(value) });
  const form = new FormData();
  form.set("kind", "menufinish"); form.set("language", lang); form.set("payload", JSON.stringify({ addOns, descriptions }));
  const out = document.getElementById("menufinal");
  out.textContent = "بيكمّل...";
  await menuPost(form, out);
});
</script>`;
