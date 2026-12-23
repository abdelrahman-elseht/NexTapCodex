// Makes every Help picture again from the real app (help-shots/INDEX.md). Lessons are walked step by step on an isolated
// copy of the app with the public demo data; documents and Help home take the controls their records name.
//   node scripts/help-shots.mjs                    all pictures, English and Arabic
//   node scripts/help-shots.mjs --topic <id>       one topic's pictures (`screens`: Help home's)
//   node scripts/help-shots.mjs --check            says which are missing or out of date; writes nothing (exit 1 if any)
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { startApp } from "./help-shots/app.mjs";
import { appStyle, findMarked, goTo, launch, openPhone, reveal, settle } from "./help-shots/browser.mjs";
import { takePicture } from "./help-shots/frame.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const folder = join(root, "apps/owner/help/pictures");
const recordFile = join(folder, "record.ts");
const LOCALES = ["en", "ar"];

/** The topic records are the owner app's TypeScript; Vite loads them as the app does. */
async function records() {
  const { runnerImport } = await import("vite");
  const load = async (path) => (await runnerImport(join(root, "apps/owner/help", path), { configFile: false, root, logLevel: "error", resolve: { alias: { "@": root } } })).module;
  const [docs, lessons, names, content] = await Promise.all([load("topics/docs.ts"), load("topics/index.ts"), load("pictures/names.ts"), load("content.ts")]);
  return { docs: docs.helpDocs, lessons: lessons.topics, names, screens: content.SCREEN_PICTURES };
}

/** What has to be photographed, as jobs that each start on a fresh phone. `writes`: the job changes the demo data. */
function plan({ docs, lessons, names, screens }, only) {
  const jobs = [];
  if (!only || only === "screens") {
    for (const [screen, { route, from }] of Object.entries(screens)) {
      jobs.push({ names: [names.screenShotName(screen)], run: async (shoot, page) => {
        const where = `Help home, ${screen}`;
        await goTo(page, route);
        // Without a marker: from the screen's title.
        const title = page.locator("main h1").filter({ visible: true }).first();
        const element = from ? await findMarked(page, from, where) : title;
        if (!from) await title.waitFor().catch(() => { throw new Error(`help-shots: ${where}: the screen has no title to start the picture at; give it a marker`); });
        await shoot(names.screenShotName(screen), element, { where, whole: screen === "share" });
      } });
    }
  }
  const wanted = docs.filter((doc) => !only || doc.id === only);
  if (only && only !== "screens" && !wanted.length) throw new Error(`help-shots: there is no Help topic "${only}"`);
  const taken = new Set();
  for (const doc of wanted) {
    if (doc.lesson) continue;
    doc.steps.forEach((step, index) => {
      if (!step.shot) return;
      const name = names.docShotName(step.shot);
      if (taken.has(name)) return;
      taken.add(name);
      jobs.push({ names: [name], run: async (shoot, page) => {
        const where = `topic ${doc.id}, step ${index + 1}`;
        await goTo(page, step.shot.screen);
        for (const anchor of step.shot.open ?? []) { await (await reveal(page, anchor, where)).click(); await settle(page); }
        await shoot(name, await reveal(page, step.shot.ring, where), { where, ring: true });
      } });
    });
  }
  // Lessons last: they save on the demo business.
  for (const doc of wanted.filter((one) => one.lesson && !one.counter)) {
    const lesson = lessons[doc.lesson];
    if (!lesson) throw new Error(`help-shots: topic ${doc.id} names a lesson that does not exist: ${doc.lesson}`);
    jobs.push({ writes: true, names: lesson.steps.map((_, index) => names.lessonShotName(lesson.id, index)),
      run: (shoot, page) => walk(shoot, page, lesson, names) });
  }
  return jobs;
}

/** Follows a lesson's own steps (tap, fill, see, done) and photographs each one before doing it. */
async function walk(shoot, page, lesson, names) {
  await goTo(page, "overview");
  for (const [index, step] of lesson.steps.entries()) {
    const where = `lesson ${lesson.id}, step ${index + 1}`;
    if (step.via) await reveal(page, step.anchor, where);
    let lit = await findMarked(page, step.anchor, where);
    const ring = step.shot?.ring ? await findMarked(page, step.shot.ring, where) : lit;
    if (step.kind === "fill") {
      await ring.fill(step.shot?.value ?? "1");
      await settle(page);
    }
    await shoot(names.lessonShotName(lesson.id, index), ring, { where, ring: true });
    // Nothing is left to photograph after the last step, so it is not done.
    if (index === lesson.steps.length - 1) break;
    if (step.kind === "fill") await ring.press("Tab");
    else if (step.kind === "read") continue;
    else await (step.on ? await findMarked(page, step.on, where) : ring).click();
    if (step.kind === "see") await findMarked(page, step.appears, where);
    if (step.kind === "done") {
      lit = page.locator(`[data-help="${step.anchor}"]:is([data-help-state="saved"],[data-help-state="published"],[data-help-state="sent"])`).first();
      await lit.waitFor().catch(() => { throw new Error(`help-shots: ${where}: ${step.anchor} never said it was saved or published`); });
    }
    await settle(page);
  }
}

async function takeAll(jobs) {
  const pictures = new Map();
  const app = await startApp(root);
  let browser;
  const stop = async () => { await browser?.close().catch(() => undefined); await app.stop(); };
  const interrupted = () => void stop().finally(() => process.exit(130));
  process.once("SIGINT", interrupted);
  process.once("SIGTERM", interrupted);
  try {
    browser = await launch();
    const painter = await browser.newPage();
    const style = await appStyle(root);
    let dirty = false;
    for (const locale of LOCALES) {
      for (const job of jobs) {
        // Every job starts from the demo data as seeded, so a picture does not depend on what ran before it.
        if (dirty) { await app.reset(); dirty = false; }
        const page = await openPhone(browser, { origin: app.origin, locale, style });
        try {
          await job.run(async (name, element, options) => {
            pictures.set(`${name}.${locale}`, await takePicture(page, painter, element, { ...options, where: `${options.where} (${locale})` }));
            process.stdout.write(".");
          }, page);
        } catch (error) {
          throw new Error(`${error.message}\n  (while taking ${job.names.join(", ")}, ${locale})`, { cause: error });
        } finally {
          dirty ||= Boolean(job.writes);
          await page.context().close();
        }
      }
    }
    process.stdout.write("\n");
  } finally {
    process.off("SIGINT", interrupted);
    process.off("SIGTERM", interrupted);
    await stop();
  }
  return pictures;
}

const readRecord = async () => Object.fromEntries([...(await readFile(recordFile, "utf8")).matchAll(/^ {2}"([^"]+)": \[(\d+), (\d+)\],$/gm)].map((line) => [line[1], [Number(line[2]), Number(line[3])]]));

const recordText = (sizes) => `// Generated by scripts/help-shots.mjs. Do not edit: run the script again.
export const PICTURE_SIZES: Readonly<Record<string, readonly [width: number, height: number]>> = {${Object.keys(sizes).sort().map((name) => `\n  "${name}": [${sizes[name].join(", ")}],`).join("")}${Object.keys(sizes).length ? "\n" : ""}};
`;

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const only = args.includes("--topic") ? args[args.indexOf("--topic") + 1] : undefined;
  if (args.some((arg, index) => arg !== "--check" && arg !== "--topic" && args[index - 1] !== "--topic")) throw new Error("Usage: node scripts/help-shots.mjs [--topic <id>|screens] [--check]");

  const pictures = await takeAll(plan(await records(), only));
  const before = await readRecord();
  // A full run drops what nothing asks for any more; one topic leaves the others alone.
  const sizes = only ? { ...before } : {};
  for (const [file, { width, height }] of pictures) sizes[file.slice(0, file.lastIndexOf("."))] = [width, height];
  const onDisk = (await readdir(folder)).filter((name) => name.endsWith(".webp"));
  const missing = [], changed = [];
  for (const [file, { bytes }] of pictures) {
    const old = onDisk.includes(`${file}.webp`) ? await readFile(join(folder, `${file}.webp`)) : null;
    if (!old) missing.push(`${file}.webp`);
    else if (!old.equals(bytes)) changed.push(`${file}.webp`);
  }
  const stale = only ? [] : onDisk.filter((name) => !pictures.has(name.slice(0, -5)));
  const record = recordText(sizes);
  const recordChanged = record !== await readFile(recordFile, "utf8").then((text) => text.replaceAll("\r\n", "\n"));

  if (!check) {
    for (const name of [...missing, ...changed]) await writeFile(join(folder, name), pictures.get(name.slice(0, -5)).bytes);
    for (const name of stale) await rm(join(folder, name));
    if (recordChanged) await writeFile(recordFile, record);
  }
  for (const [label, list] of [["new", missing], ["changed", changed], ["no longer used", stale]]) if (list.length) console.log(`${label}: ${list.join(" ")}`);
  const total = [...pictures.values()].reduce((sum, { bytes }) => sum + bytes.length, 0);
  const different = missing.length + changed.length + stale.length + (recordChanged ? 1 : 0);
  console.log(`${pictures.size} pictures taken (${Math.round(total / 1024)} KB). ${check
    ? different ? `Out of date: ${missing.length} missing, ${changed.length} changed, ${stale.length} unused${recordChanged ? ", record.ts differs" : ""}.` : "All up to date."
    : `${missing.length} new, ${changed.length} changed, ${stale.length} removed${recordChanged ? ", record.ts rewritten" : ""}.`}`);
  if (check && different) process.exitCode = 1;
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
