// Owns the owner app's build-time precache list; the phone-side caching lives in public/pager-sw.js.
// At build time the list of content-hashed JS/CSS files the app can load (entry, its imports and every lazy screen) is
// written into the built pager-sw.js, so the phone keeps them and later opens read them from the phone. index.html is never
// listed, so every open asks the server which files are current; the worker also saves the app page (/owner/) at install,
// used only when a page can't load because the phone has no connection. Image-encoder workers and their .wasm (about 2.2 MB
// gzipped) are left out: they load only while photos are compressed, and precaching them would cost a 3G phone minutes.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { OutputBundle } from "rollup";
import type { Plugin } from "vite";

export const PRECACHE_MARKER = 'const PRECACHE = { version: "dev", files: [] };';

/** Pages of their own in this build that the owner app never opens (the report in Telegram), by entry name. */
const OTHER_PAGES: readonly string[] = ["report"];

type ChunkLike = { type: "chunk"; fileName: string; name?: string; isEntry: boolean; imports: string[]; dynamicImports: string[]; viteMetadata?: { importedCss: Set<string> } };

/** Hashed files reachable from the owner app's entry chunk: static imports, lazy imports and the CSS each one brings. */
export function precacheFiles(bundle: OutputBundle): string[] {
  const chunks = new Map<string, ChunkLike>();
  for (const item of Object.values(bundle)) if (item.type === "chunk") chunks.set(item.fileName, item as unknown as ChunkLike);
  const seen = new Set<string>();
  const files = new Set<string>();
  const visit = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    const chunk = chunks.get(name);
    if (!chunk) return;
    files.add(chunk.fileName);
    for (const css of chunk.viteMetadata?.importedCss ?? []) files.add(css);
    for (const next of [...chunk.imports, ...chunk.dynamicImports]) visit(next);
  };
  for (const chunk of chunks.values()) if (chunk.isEntry && !OTHER_PAGES.includes(chunk.name ?? "")) visit(chunk.fileName);
  // Only content-hashed names: an unhashed file could change while keeping its name and stay stale on the phone.
  return [...files].filter((name) => /-[A-Za-z0-9_-]{8}\.(js|css)$/.test(name)).map((name) => `/${name}`).sort();
}

/** Fills the precache list into the service worker source; its version changes whenever a listed file or the worker changes. */
export function withPrecache(source: string, files: string[]): string {
  if (!source.includes(PRECACHE_MARKER)) throw new Error("pager-sw.js lost its PRECACHE line; the owner app precache cannot be written.");
  const version = createHash("sha256").update(source).update(files.join("\n")).digest("hex").slice(0, 12);
  return source.replace(PRECACHE_MARKER, `const PRECACHE = ${JSON.stringify({ version, files })};`);
}

export function ownerAppPrecache(swPath: string): Plugin {
  return {
    name: "nextap-owner-app-precache",
    apply: "build",
    generateBundle(_options, bundle) {
      // Replaces the plain copy of public/pager-sw.js with the same worker plus this build's file list.
      this.emitFile({ type: "asset", fileName: "pager-sw.js", source: withPrecache(readFileSync(swPath, "utf8"), precacheFiles(bundle)) });
    },
  };
}
