// Keeps the screens the owner app loads on demand out of its first download: a static import or re-export of one
// (even an unused one) makes the build pull that screen's parts into the first file.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = process.cwd();

function fileOf(from: string, specifier: string): string | null {
  if (!specifier.startsWith(".") && !specifier.startsWith("@/")) return null;
  const base = specifier.startsWith("@/") ? resolve(root, specifier.slice(2)) : resolve(dirname(from), specifier);
  return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((path) => existsSync(path) && statSync(path).isFile()) ?? null;
}

const parse = (file: string) => ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);

/** What a file imports or re-exports at load time (types are left out: they are not built). */
function staticImports(file: string): string[] {
  return parse(file).statements.flatMap((node) => {
    const typeOnly = ts.isImportDeclaration(node) ? node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
      : ts.isExportDeclaration(node) ? node.isTypeOnly : true;
    if (typeOnly) return [];
    const from = (node as ts.ImportDeclaration | ts.ExportDeclaration).moduleSpecifier;
    return from && ts.isStringLiteral(from) ? fileOf(file, from.text) ?? [] : [];
  });
}

/** What a file loads on demand with `import("...")`. */
function lazyImports(file: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [from] = node.arguments;
      const target = from && ts.isStringLiteral(from) ? fileOf(file, from.text) : null;
      if (target) found.push(target);
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return found;
}

describe("owner app first download", () => {
  const atStart = new Set([resolve(root, "apps/owner/main.tsx")]);
  for (const file of atStart) for (const next of staticImports(file)) atStart.add(next);
  const workspace = resolve(root, "apps/owner/workspace.tsx");

  it("does not statically import a part the workspace loads on demand", () => {
    const onDemand = lazyImports(workspace);
    expect(onDemand.length).toBeGreaterThan(20);
    expect(onDemand.filter((file) => atStart.has(file))).toEqual([]);
  });

  it("leaves the Products screen and the photo picker for later", () => {
    expect(atStart.has(workspace)).toBe(true);
    for (const part of ["screens/catalog/index.tsx", "screens/live-editor/editors/photo-picker.tsx"]) {
      expect(atStart.has(resolve(root, "apps/owner", part)), part).toBe(false);
    }
  });
});
