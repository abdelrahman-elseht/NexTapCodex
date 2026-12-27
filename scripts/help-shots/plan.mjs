// Decides which pictures are wanted and from where each is taken: Help home's screens, document controls, and for lessons
// the one step each shared name is photographed at (the one reached with the fewest saves before it).
import { join } from "node:path";
import { findMarked, goTo, reveal, settle } from "./browser.mjs";
import { walk } from "./walk.mjs";

/** The app's own records, read from its source. */
export async function records(root) {
  const { runnerImport } = await import("vite");
  const load = async (path) => (await runnerImport(join(root, "apps/owner/help", path), { configFile: false, root, logLevel: "error", resolve: { alias: { "@": root } } })).module;
  const [docs, lessons, names, content, anchors, preview, engine] = await Promise.all(
    ["topics/docs.ts", "topics/index.ts", "pictures/names.ts", "content.ts", "anchors.ts", "tour/preview.ts", "tour/engine.ts"].map(load));
  return { docs: docs.helpDocs, lessons: lessons.topics, names, screens: content.SCREEN_PICTURES,
    preview: { sections: anchors.PAGE_SECTIONS, panels: anchors.PREVIEW_PANELS, selector: preview.previewSelector, lists: engine.ROW_LIST } };
}

/** Controls whose own step saves, with no Save button after it (the stamp card's switch and rules). */
const SAVES_AT_ONCE = /^loyalty\.(on|minimum|wait|cap|group)$/;

/** For each lesson picture name, the step it is taken at. Fixed by the lessons alone, so one topic's run agrees with a full run. */
function sources({ docs, lessons, names }) {
  const best = new Map();
  for (const doc of docs) {
    if (!doc.lesson || doc.counter) continue;
    const { steps } = lessons[doc.lesson];
    let saves = 0;
    steps.forEach((step, index) => {
      const name = names.lessonShotName(steps, index);
      // Products and Pages show Publish only once something waits, so its picture is taken after a save.
      const rank = ((step.anchor === "catalog.publish" || step.anchor === "pages.publish") && !saves ? 1000 : saves * 100) + index;
      if (!best.has(name) || rank < best.get(name).rank) best.set(name, { lesson: lessons[doc.lesson], index, rank });
      if (step.kind === "done") saves += 1;
    });
  }
  return best;
}

/** What has to be photographed, as jobs that each start on a fresh phone. `only`: one topic's pictures, or `screens`. */
export function plan(found, only) {
  const { docs, lessons, names, screens, preview } = found;
  const jobs = [];
  if (!only || only === "screens") {
    for (const [screen, { route, open, from }] of Object.entries(screens)) {
      const name = names.screenShotName(screen);
      jobs.push({ names: [name], run: async (shoot, page) => {
        const where = `Help home, ${screen}`;
        await goTo(page, route);
        if (open) { await (await reveal(page, open, where)).click(); await settle(page); }
        // Without a marker: from the screen's title.
        const title = page.locator("main h1").filter({ visible: true }).first();
        const element = from ? await findMarked(page, from, where) : title;
        if (!from) await title.waitFor().catch(() => { throw new Error(`help-shots: ${where}: the screen has no title to start the picture at; give it a marker`); });
        await shoot(name, element, { where, whole: screen === "share" });
      } });
    }
  }
  if (only === "screens") return jobs;
  const wanted = docs.filter((doc) => !only || doc.id === only);
  if (only && !wanted.length) throw new Error(`help-shots: there is no Help topic "${only}"`);
  const asked = new Set(wanted.flatMap((doc) => names.promisedShots(doc)).filter(Boolean));
  const source = sources(found);
  for (const doc of docs) {
    for (const [index, step] of doc.steps.entries()) {
      if (doc.lesson || !step.shot) continue;
      const name = names.docShotName(step.shot);
      if (!asked.has(name) || source.has(name)) continue;
      asked.delete(name);
      jobs.push({ names: [name], run: async (shoot, page) => {
        const where = `topic ${doc.id}, step ${index + 1}`;
        await goTo(page, step.shot.screen);
        for (const anchor of step.shot.open ?? []) { await (await reveal(page, anchor, where)).click(); await settle(page); }
        await shoot(name, await reveal(page, step.shot.ring, where), { where, ring: true });
      } });
    }
  }
  const byLesson = new Map();
  for (const name of asked) {
    const from = source.get(name);
    if (!from) throw new Error(`help-shots: nothing knows where to take "${name}"`);
    if (!byLesson.has(from.lesson)) byLesson.set(from.lesson, new Map());
    byLesson.get(from.lesson).set(from.index, name);
  }
  for (const id of Object.keys(lessons)) {
    const lesson = lessons[id];
    const steps = byLesson.get(lesson);
    if (!steps) continue;
    // Saves made on the way to its last picture change the demo data.
    const writes = lesson.steps.slice(0, Math.max(...steps.keys())).some((step) => step.kind === "done" || SAVES_AT_ONCE.test(step.anchor));
    jobs.push({ lesson: id, writes, names: [...steps.values()], phone: { unchosen: id === "page-style" },
      run: (shoot, page, locale) => walk(shoot, page, { lesson, wanted: steps, locale, preview }) });
  }
  return jobs;
}
