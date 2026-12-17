// Each app's stylesheet is generated from the code that app ships (apps/shared/tailwind-sources.ts). This checks the
// built result: every class written in an app's source strings that reached its built JavaScript has a rule in the CSS
// that app loads. Reads dist/apps, so run `npm run build:apps` first; without a build the test is skipped.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import ts from "typescript";
import { __unstable__loadDesignSystem as loadDesignSystem } from "@tailwindcss/node";
import { shippedAppCode } from "@/apps/shared/tailwind-sources";

const root = process.cwd();

/** Chunks and stylesheets the built index.html reaches (dist/apps keeps older builds' files, so the folder is not used). */
function shippedAssets(app: string) {
  const dir = join(root, "dist", "apps", app);
  const pending = [readFileSync(join(dir, "index.html"), "utf8")];
  const js = new Map<string, string>();
  const css = new Map<string, string>();
  while (pending.length) {
    for (const [, name = ""] of pending.pop()!.matchAll(/assets\/([\w.-]+\.(?:js|css))\b/g)) {
      const path = join(dir, "assets", name);
      if (js.has(name) || css.has(name) || !existsSync(path)) continue;
      const text = readFileSync(path, "utf8");
      if (name.endsWith(".css")) css.set(name, text);
      else { js.set(name, text); pending.push(text.replaceAll(/(?:\.\/|\/)([\w.-]+\.(?:js|css))\b/g, "assets/$1")); }
    }
  }
  return { js: [...js.values()], css: [...css.values()].join("\n") };
}

/** String and template-literal text in a file (JSX attribute values included). */
function literals(fileName: string, text: string, into: Set<string>) {
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) into.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, false, fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.JS));
  return into;
}

function cssClasses(css: string) {
  const classes = new Set<string>();
  for (const [, name = ""] of css.matchAll(/\.((?:\\[0-9a-fA-F]{1,6} ?|\\.|[\w-])+)/g)) {
    classes.add(name.replace(/\\([0-9a-fA-F]{1,6}) ?|\\(.)/g, (_, hex: string, char: string) => hex ? String.fromCodePoint(parseInt(hex, 16)) : char));
  }
  return classes;
}

for (const app of ["staff", "owner"]) {
  describe.skipIf(!existsSync(join(root, "dist", "apps", app, "index.html")))(`${app} app stylesheet`, () => {
    it("has a rule for every class its shipped source strings use", async () => {
      const built = shippedAssets(app);
      const builtStrings = new Set<string>();
      built.js.forEach((text, index) => literals(`chunk-${index}.js`, text, builtStrings));
      const sourceStrings = new Set<string>();
      for (const file of (await shippedAppCode(join(root, "apps", app))).files) {
        if (/\.(?:ts|tsx)$/.test(file)) literals(file, readFileSync(file, "utf8"), sourceStrings);
      }
      const styles = readFileSync(join(root, "components", "styles.css"), "utf8").replace(/@source "[^"]*";/, "");
      const design = await loadDesignSystem(styles, { base: join(root, "components") });
      const tokens = new Set([...sourceStrings].filter((text) => builtStrings.has(text)).flatMap((text) => text.split(/\s+/)).filter(Boolean));
      const classes = [...tokens].filter((token) => design.candidatesToCss([token])[0]);
      const rules = cssClasses(built.css);
      expect(classes.length).toBeGreaterThan(500);
      expect(classes.filter((name) => !rules.has(name))).toEqual([]);
    });
  });
}
