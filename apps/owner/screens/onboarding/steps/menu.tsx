// Owns the menu step: on the AI path the owner picks menu photos, the Worker reads them, and the rows open in the existing
// import preview (live-editor/editors/catalog-import-editor.tsx) to be saved; on the manual path the same importer opens
// (spreadsheet) with a link to the products screen. Excludes the importer itself and catalog saving.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { CatalogImportEditor } from "@/apps/owner/screens/live-editor/editors/catalog-import-editor";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { pathFor } from "@/apps/owner/ui";
import { readingImage, readMenuPhotos, type MenuReading } from "../api";
import type { OnboardingCopy } from "../copy";

type Mode = "choose" | "reading" | "review" | "manual" | "waiting";
/** Menu photos the owner already added on the welcome step, with the Worker's reading of them: the step opens straight on the review. */
export type MenuUpload = { reading: MenuReading; names: string[] };
type Props = {
  t: OnboardingCopy; ctx: EditorContext; aiAvailable: boolean; onSaved: () => void; upload?: MenuUpload | null; /** The welcome step's menu photos are still being read. */ waiting?: boolean;
  /** The page's language: a name or description is saved in it (the other language is optional). */ language?: "en" | "ar";
  /** How many read rows are still waiting to be imported, each time that changes (0 when the step closes); the footer warns before the owner moves on with them. */ onPending?: (rows: number) => void;
};

/** Where the step opens: on the review of the photos read at welcome; while they are still being read, on that wait; else on choosing photos (or by hand without the AI). */
export function menuOpensIn(input: { upload: MenuUpload | null; waiting: boolean; aiAvailable: boolean }): Mode {
  return input.upload ? "review" : input.waiting ? "waiting" : input.aiAvailable ? "choose" : "manual";
}

export function MenuStep({ t, ctx, aiAvailable, onSaved, upload = null, waiting = false, language, onPending }: Props) {
  const [mode, setMode] = useState<Mode>(menuOpensIn({ upload, waiting, aiAvailable }));
  const [files, setFiles] = useState<File[]>([]);
  const [reading, setReading] = useState<MenuReading | null>(upload?.reading ?? null);
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Rows read and not imported: the importer's own count once it has the list, else every row read.
  const [left, setLeft] = useState<number | null>(null);
  const pending = mode === "review" || mode === "manual" ? left ?? (mode === "review" && reading ? reading.rows.length : 0) : 0;
  useEffect(() => { onPending?.(pending); }, [pending]);
  useEffect(() => () => onPending?.(0), []);
  // The welcome reading may finish after this step has opened (it takes as long as the Worker takes): it opens the review once, as soon as it is there.
  const adopted = useRef(Boolean(upload));
  useEffect(() => {
    if (!upload || adopted.current) return;
    adopted.current = true;
    setReading(upload.reading);
    setMode((current) => (current === "waiting" || current === "choose" ? "review" : current));
  }, [upload]);
  // A reading that ended with no rows hands the step back to the owner.
  useEffect(() => {
    if (mode === "waiting" && !waiting && !upload) { setFailed(true); setMode(aiAvailable ? "choose" : "manual"); }
  }, [mode, waiting, upload, aiAvailable]);

  async function read() {
    setMode("reading"); setFailed(false);
    try {
      const images = await Promise.all(files.map((file, index) => readingImage(file, index)));
      const result = await readMenuPhotos(ctx.businessId, ctx.pageId, images);
      setReading(result);
      if (result.csv?.trim()) setMode("review"); else { setFailed(true); setMode("choose"); }
    } catch { setFailed(true); setMode("choose"); }
  }

  if (mode === "review" || mode === "manual") {
    return (
      <div className="grid gap-3">
        <h1 className="text-xl font-semibold">{t.menu.title}</h1>
        {mode === "review" && reading && (
          <ul className="grid gap-1 text-xs text-muted-foreground">
            {reading.images.map((finding, index) => (
              <li key={finding.imageId} className={finding.rows ? "text-green-800" : "text-red-700"}>{(upload?.names ?? files.map((file) => file.name))[index] ?? finding.imageId}: {finding.rows ? t.menu.rows(finding.rows) : t.menu.unreadable}</li>
            ))}
          </ul>
        )}
        {mode === "manual" && <p className="text-sm text-muted-foreground">{t.menu.manualBody}</p>}
        <div className="-mx-4"><CatalogImportEditor ctx={ctx} onSaved={onSaved} cards onPending={setLeft} onCancel={() => { setLeft(null); setMode(aiAvailable ? "choose" : "manual"); }}
          {...(language ? { language } : {})} {...(mode === "review" && reading ? { initialCsv: reading.csv, initialRead: reading } : {})} /></div>
        <Button nativeButton={false} variant="outline" size="touch" render={<Link to={pathFor(ctx.businessId, ctx.pageId, "catalog")} />}>{t.menu.products}</Button>
      </div>
    );
  }
  if (mode === "waiting") {
    return (
      <div className="grid gap-3">
        <h1 className="text-xl font-semibold">{t.menu.title}</h1>
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />{t.menu.reading}</p>
        <button type="button" onClick={() => setMode("manual")} className="min-h-11 justify-self-center px-3 text-sm text-muted-foreground underline underline-offset-4">{t.menu.manual}</button>
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-semibold">{t.menu.title}</h1>
      <p className="text-sm text-muted-foreground">{t.menu.aiBody}</p>
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { setFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      <Button type="button" variant="outline" size="touch" disabled={mode === "reading"} onClick={() => input.current?.click()}>{t.menu.choose}</Button>
      {files.length > 0 && <p className="text-xs text-muted-foreground">{files.map((file) => file.name).join("، ")}</p>}
      {files.length > 0 && (
        <Button type="button" size="touch" disabled={mode === "reading"} onClick={() => void read()}>
          {mode === "reading" ? <><Loader2 aria-hidden="true" className="animate-spin" />{t.menu.reading}</> : t.menu.read}
        </Button>
      )}
      {failed && <p role="status" className="text-sm text-muted-foreground">{t.menu.aiDown}</p>}
      <button type="button" disabled={mode === "reading"} onClick={() => setMode("manual")} className="min-h-11 justify-self-center px-3 text-sm text-muted-foreground underline underline-offset-4">{t.menu.manual}</button>
    </div>
  );
}
