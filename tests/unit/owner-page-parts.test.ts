// Covers the parts of the guest page that the owner app's pictures cut, fill and press (live-editor/picture/page-parts.ts):
// each is still in the page as it is drawn, or in the markup its scripts build, so a redesign that renames one fails here
// and not as an empty picture on an owner's phone. Excludes how the pictures look, which needs a browser.
import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { PAGE_PARTS } from "@/apps/owner/screens/live-editor/picture/page-parts";
import { northsideDemoProfile } from "@/workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { renderSitePage } from "@/workers/phase1-foundation/src/profile-ui/site/render-site-page";

const SCRIPTS = "workers/phase1-foundation/public/profile-assets/site";

/** Every opening tag in the page and in its scripts, `el('div', 'name')` read as one; what a script works out inside a tag is left out. */
function tagsOf(): string[] {
  const scripts = readdirSync(SCRIPTS).filter((name) => name.endsWith(".js")).map((name) => readFileSync(`${SCRIPTS}/${name}`, "utf8"));
  const whole = [renderSitePage(northsideDemoProfile), ...scripts].join("\n");
  let plain = whole;
  for (let before = ""; before !== plain;) { before = plain; plain = plain.replace(/\$\{[^{}]*\}/g, ""); }
  // as written too: a tag can stand inside what the script works out
  const text = `${whole}\n${plain}`.replace(/\bel\('(\w+)', (['"`])([^'"`]*)\2/g, '<$1 class="$3">');
  return text.match(/<[a-z][\w-]*\b[^<>]*>/g) ?? [];
}
const tags = tagsOf();

/** One step of a selector ("button.chip", ".pc[data-i]") against one opening tag. */
function fits(tag: string, step: string): boolean {
  const classes = (/\sclass="([^"]*)"/.exec(tag)?.[1] ?? "").split(/\s+/);
  return (step.match(/^\w+|[.#][\w-]+|\[[^\]]+\]/g) ?? []).every((piece) => {
    if (piece[0] === ".") return classes.includes(piece.slice(1));
    if (piece[0] === "#") return tag.includes(` id="${piece.slice(1)}"`);
    if (piece[0] === "[") return new RegExp(`\\s${piece.slice(1, -1)}${piece.includes("=") ? "" : "(?=[=\\s>])"}`).test(tag);
    return new RegExp(`^<${piece}\\b`).test(tag);
  });
}
const missing = (selector: string) => selector.replace(/:has\(([^)]*)\)/g, " $1").split(/[\s>]+/).filter((step) => !tags.some((tag) => fits(tag, step)));

it.each(Object.entries(PAGE_PARTS))("the guest page still has the part the owner app calls %s (%s)", (_, selector) => {
  expect(missing(selector)).toEqual([]);
});

it("notices the parts that the page lost in its last redesign", () => {
  expect(missing("section.categories")).not.toEqual([]);
  expect(missing(".product[data-i]")).not.toEqual([]);
});
