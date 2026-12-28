// Owns reading the logo's and the posts' colours in the browser for "cafe" and "look", and what is kept of them on the
// phone: the screenshots are gone after a reload, so their colours are read while they are here. Both screens use it, so
// the colours are read even when "look" is opened only later. Excludes the rules (look-colours.ts).
import { useEffect, useState } from "react";
import { clearedAs } from "@/apps/owner/sign-out/device-data";
import { logoColoursOf } from "@/workers/phase1-foundation/src/browser-media/logo-colours-canvas";
import type { PixelGrid } from "@/workers/phase1-foundation/src/browser-media/logo-colours";
import { imageUrl } from "../../live-editor/editors/photo-picker";
import { useReading } from "../reading";
import { useSetup } from "../step";
import { postColoursOf } from "./look-colours";

const SAMPLE_WIDTH = 96;

type Store = Pick<Storage, "getItem" | "setItem">;
const store = (): Store | null => (typeof localStorage === "undefined" ? null : localStorage);

/** A value kept on the phone for this page, under the names signing out clears. */
export function useKept<T>(name: string, empty: T): [T, (next: T) => void] {
  const { businessId, pageId } = useSetup();
  const key = `nextap.setup.${name}.${businessId}.${pageId}`;
  const [value, setValue] = useState<T>(() => {
    try { const text = store()?.getItem(key); return text ? (JSON.parse(text) as T) : empty; } catch { return empty; }
  });
  const keep = (next: T) => {
    setValue(next);
    if (clearedAs() === "all") return;
    try { store()?.setItem(key, JSON.stringify(next)); } catch { /* full or blocked: kept for this visit */ }
  };
  return [value, keep];
}

async function sampleOf(file: Blob): Promise<PixelGrid | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      const height = Math.max(1, Math.round((bitmap.height * SAMPLE_WIDTH) / Math.max(1, bitmap.width)));
      const context = new OffscreenCanvas(SAMPLE_WIDTH, height).getContext("2d", { willReadFrequently: true });
      if (!context) return null;
      context.drawImage(bitmap, 0, 0, SAMPLE_WIDTH, height);
      return { data: context.getImageData(0, 0, SAMPLE_WIDTH, height).data, width: SAMPLE_WIDTH, height };
    } finally { bitmap.close(); }
  } catch { return null; }
}

export function useLookColours(): { logo: string[]; posts: string[] } {
  const { ctx, model } = useSetup();
  const { socialFiles, socialCount, logoColours } = useReading();
  const [posts, keepPosts] = useKept<string[]>("postColours", []);

  const filesKey = socialFiles.map((file) => `${file.name}:${file.size}`).join("|");
  useEffect(() => {
    if (!socialFiles.length || typeof OffscreenCanvas === "undefined") return;
    let current = true;
    void Promise.all(socialFiles.map(sampleOf)).then((samples) => { if (current) keepPosts(postColoursOf(samples.filter((sample) => sample !== null))); });
    return () => { current = false; };
    // the files are a new list on every render; their names and sizes say when they changed
  }, [filesKey]);
  useEffect(() => { if (!socialCount && posts.length) keepPosts([]); }, [socialCount, posts.length]);

  // The page's own logo, so a logo changed anywhere gives its own colours, also after a reload.
  const url = model.logo?.mediaAssetId ? imageUrl(ctx, model.logo) : "";
  const [read, setRead] = useState<{ url: string; colours: string[] }>({ url: "", colours: [] });
  useEffect(() => {
    if (!url) return;
    let current = true;
    void fetch(url, { credentials: "same-origin" })
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error("no logo"))))
      .then(logoColoursOf)
      .then((colours) => { if (current) setRead({ url, colours }); }, () => undefined);
    return () => { current = false; };
  }, [url]);

  // a logo taken off the page gives no colours; the reading's own stand in only while the page's logo cannot be read
  const has = Boolean(model.logo?.mediaAssetId || model.logo?.src);
  return { logo: !has ? [] : read.url === url && read.colours.length ? read.colours : logoColours, posts: socialCount ? posts : [] };
}
