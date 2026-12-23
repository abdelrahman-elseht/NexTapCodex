// Guards the Help topics against drift: every marker a lesson or a picture names is still on the owner app, and every sentence is in
// both languages with the same placeholders (docs/specs/HELP_AND_LESSONS_SPEC.md, section 4).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ANCHORS, SCREEN_ANCHORS } from "@/apps/owner/help/anchors";
import { SCREEN_PICTURES } from "@/apps/owner/help/content";
import { topics } from "@/apps/owner/help/topics";
import { helpDocs } from "@/apps/owner/help/topics/docs";
import { navGroups } from "@/apps/owner/workspace";

function sources(dir: string): string {
  return readdirSync(dir).map((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return ["node_modules", "public", "help"].includes(name) ? "" : sources(path);
    return /\.tsx?$/.test(name) ? readFileSync(path, "utf8") : "";
  }).join("\n");
}

/** Every `{ en, ar }` pair inside a topic. */
function sentences(value: unknown): Array<{ en: string; ar: string }> {
  if (!value || typeof value !== "object") return [];
  if ("en" in value || "ar" in value) return [value as { en: string; ar: string }];
  return Object.values(value).flatMap(sentences);
}

describe("help topics", () => {
  const app = sources("apps/owner") + sources("apps/shared");
  const menu = navGroups("b", "p", "en", true).flatMap((group) => group.items.map((item) => `nav.${item.id}`));
  const marked = (anchor: string) => anchor.startsWith("nav.") && anchor !== "nav.menu"
    ? menu.includes(anchor) && app.includes("data-help={`nav.${item.id}`}")
    : app.includes(`data-help="${anchor}"`);

  it("lists exactly the side menu's screens as menu markers", () => {
    expect([...SCREEN_ANCHORS].sort()).toEqual([...menu].sort());
  });

  it("names only markers that are on the owner app", () => {
    const used = [
      ...Object.values(topics).flatMap((topic) => [
        ...topic.steps.flatMap((step) => [step.anchor, step.on, step.appears, step.via?.anchor, step.shot?.ring]),
        topic.missing?.when,
      ]),
      ...helpDocs.flatMap((doc) => doc.steps.flatMap((step) => [step.shot?.ring, ...(step.shot?.open ?? [])])),
      ...Object.values(SCREEN_PICTURES).map((screen) => screen.from),
    ].filter((anchor) => anchor !== undefined);
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((anchor) => !(ANCHORS as readonly string[]).includes(anchor) || !marked(anchor))).toEqual([]);
  });

  it.each(Object.values(topics))("$id says everything in English and Arabic, with the same placeholders", (topic) => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
    for (const { en, ar } of sentences(topic)) {
      expect(en.trim()).not.toBe("");
      expect(ar.trim(), en).toMatch(/[؀-ۿ]/);
      expect(placeholders(ar), en).toBe(placeholders(en));
    }
  });

  it("lets every publish step be left for later, with the line that says how to publish then", () => {
    const publishing = Object.values(topics).flatMap((topic) => topic.steps.filter((step) => step.anchor.endsWith(".publish") && step.kind === "done"));
    expect(publishing.length).toBeGreaterThan(0);
    for (const step of publishing) expect(step.later?.en, step.say.en).toBeTruthy();
  });

  it("quotes the app's own button names", () => {
    const [, , , save, publish] = topics["change-price"]!.steps;
    for (const [step, en, ar] of [[save!, "Save changes", "حفظ التغييرات"], [publish!, "Publish products", "نشر المنتجات"]] as const) {
      expect(step.say.en).toContain(en);
      expect(step.say.ar).toContain(`«${ar}»`);
      expect(app).toContain(`"${en}"`);
      expect(app).toContain(`"${ar}"`);
    }
  });
});
