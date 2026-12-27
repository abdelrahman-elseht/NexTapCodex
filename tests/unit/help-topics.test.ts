// Guards the Help topics against drift: every marker a lesson or a picture names is still on the owner app, and every sentence is in
// both languages with the same placeholders (docs/specs/HELP_AND_LESSONS_SPEC.md, section 4).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ANCHORS, PAGE_SECTIONS, SCREEN_ANCHORS } from "@/apps/owner/help/anchors";
import { SCREEN_PICTURES } from "@/apps/owner/help/content";
import { topics } from "@/apps/owner/help/topics";
import { helpDocs } from "@/apps/owner/help/topics/docs";
import { navGroups } from "@/apps/owner/workspace";

function sources(dir: string): string {
  return readdirSync(dir).map((name) => {
    const path = join(dir, name);
    // Not the Help data folder; the Help screens (screens/help) carry tour markers like any other screen.
    if (statSync(path).isDirectory()) return ["node_modules", "public"].includes(name) || path === join("apps/owner", "help") ? "" : sources(path);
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
  // both menus: a page that takes orders has no "Page presses" entry, it is a part of Sales
  const menu = [...new Set([true, false].flatMap((store) => navGroups("b", "p", "en", store).flatMap((group) => group.items.map((item) => `nav.${item.id}`))))];
  /** `page.*` is found in the preview's markup (tests/ui/owner/help-preview.test.ts); `field.*` and `photo.*` are made
   *  from a field's id and a photo picker's slot. */
  const marked = (anchor: string) => {
    const [kind = "", name = ""] = anchor.split(".");
    if (kind === "nav" && anchor !== "nav.menu") return menu.includes(anchor) && app.includes("data-help={`nav.${item.id}`}");
    if (kind === "page") return name in PAGE_SECTIONS || /^page\.(toolbar(\.(up|down|hide))?|tab\.(home|catalog|cart))$/.test(anchor);
    if (kind === "field") return app.includes("data-help={`field.${id}`}") && app.includes(`id="${name}"`);
    if (kind === "photo") return app.includes("data-help={`photo.${slot}`}") && app.includes(`slot="${name}"`);
    // or chosen between two on one line: data-help={off ? "share.off" : "share.locked"}
    return [`data-help="${anchor}"`, `help="${anchor}"`, `help: "${anchor}"`].some((written) => app.includes(written))
      || new RegExp(`data-help=\\{[^\\n]*"${anchor.replaceAll(".", "\\.")}"`).test(app);
  };

  it("lists exactly the side menu's screens as menu markers", () => {
    expect([...SCREEN_ANCHORS].sort()).toEqual([...menu].sort());
  });

  it("has every listed marker on a control", () => {
    expect(ANCHORS.filter((anchor) => !marked(anchor))).toEqual([]);
  });

  it("names only markers that are on the owner app", () => {
    const used = [
      ...Object.values(topics).flatMap((topic) => [
        ...topic.steps.flatMap((step) => [step.anchor, step.light, step.on, step.appears, step.via?.anchor, step.shot?.ring, step.ask?.anchor, step.lack?.when]),
        ...[topic.missing ?? []].flat().map((lack) => lack.when),
      ]),
      ...helpDocs.flatMap((doc) => doc.steps.flatMap((step) => [step.shot?.ring, ...(step.shot?.open ?? [])])),
      ...Object.values(SCREEN_PICTURES).map((screen) => screen.from),
    ].filter((anchor) => anchor !== undefined);
    expect(used.length).toBeGreaterThan(0);
    const listed = (anchor: string) => (ANCHORS as readonly string[]).includes(anchor) || /^(page|field|photo)\./.test(anchor);
    expect(used.filter((anchor) => !listed(anchor) || !marked(anchor))).toEqual([]);
  });

  it.each(Object.values(topics))("$id says everything in English and Arabic, with the same placeholders", (topic) => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
    for (const { en, ar } of sentences(topic)) {
      expect(en.trim()).not.toBe("");
      expect(ar.trim(), en).toMatch(/[؀-ۿ]/);
      expect(placeholders(ar), en).toBe(placeholders(en));
    }
  });

  it("offers only a lesson that exists when there is nothing to work on", () => {
    const offered = Object.values(topics).flatMap((topic) => [topic.missing ?? []].flat().flatMap((lack) => (lack.offer ? [lack.offer] : [])));
    expect(offered.length).toBeGreaterThan(0);
    expect(offered.filter((id) => !topics[id])).toEqual([]);
  });

  // A lesson that needs notifications cannot go on where the phone does not give them: it says what to do there instead.
  it.each([["pager", "pager"], ["counter-ring", "counter"]])("%s tells an iPhone tab and a blocked phone what to do, with a document this phone can open", (id, marker) => {
    // Only what the phone itself refuses; a plan that rings one phone has its own words and no document.
    const lacks = [topics[id]!.missing ?? []].flat().filter((lack) => lack.when !== "pager.one-phone");
    expect(lacks.map((lack) => [lack.when, lack.doc])).toEqual([[`${marker}.ios`, "install"], [`${marker}.blocked`, "allow-notifications"]]);
    for (const lack of lacks) {
      const doc = helpDocs.find((one) => one.id === lack.doc);
      expect(doc?.steps.some((step) => step.platforms?.some((row) => row.device === "iphone")), lack.doc).toBe(true);
      // The cashier phone's Help lists only documents marked for it.
      expect(Boolean(doc?.counter) || marker !== "counter", lack.doc).toBe(true);
    }
  });

  it("lets every publish step be left for later, with the line that says how to publish then", () => {
    const publishing = Object.values(topics).flatMap((topic) => topic.steps.filter((step) => step.anchor.endsWith(".publish") && step.kind === "done"));
    expect(publishing.length).toBeGreaterThan(0);
    for (const step of publishing) expect(step.later?.en, step.say.en).toBeTruthy();
  });

  it("crosses out the eye on every note that says someone does not see it yet, and on no other", () => {
    const notYet = /only you|do not see|see nothing|does not show|still (asks|shows)/i;
    const notes = Object.values(topics).flatMap((topic) => topic.steps).flatMap((step) =>
      [[step.note, step.unseen], [step.noteNoValue, step.unseen], [step.busy?.note, step.busy?.unseen]] as const);
    for (const [note, unseen] of notes) if (note) expect(Boolean(unseen), note.en).toBe(notYet.test(note.en));
    expect(notes.some(([, unseen]) => unseen)).toBe(true);
  });

  it("quotes the app's own button names", () => {
    const [, , save, publish] = topics["change-price"]!.steps;
    for (const [step, en, ar] of [[save!, "Save changes", "حفظ التغييرات"], [publish!, "Publish changes", "نشر التغييرات"]] as const) {
      expect(step.say.en).toContain(en);
      expect(step.say.ar).toContain(`«${ar}»`);
      expect(app).toContain(`"${en}"`);
      expect(app).toContain(`"${ar}"`);
    }
  });
});
