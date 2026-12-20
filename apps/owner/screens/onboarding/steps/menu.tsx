// Owns the menu step: on the AI path the owner picks menu photos, the Worker reads them, and the rows open in the existing
// import preview (live-editor/editors/catalog-import-editor.tsx) to be saved; on the manual path the same importer opens
// (spreadsheet) with a link to the products screen. Excludes the importer itself and catalog saving.
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { CatalogImportEditor } from "@/apps/owner/screens/live-editor/editors/catalog-import-editor";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { pathFor } from "@/apps/owner/ui";
import { readingImage, readMenuPhotos, type MenuReading } from "../api";
import type { OnboardingCopy } from "../copy";

type Mode = "choose" | "reading" | "review" | "manual";
/** Menu photos the owner already added on the welcome step, with the Worker's reading of them: the step opens straight on the review. */
export type MenuUpload = { reading: MenuReading; names: string[] };
type Props = { t: OnboardingCopy; ctx: EditorContext; aiAvailable: boolean; onSaved: () => void; upload?: MenuUpload | null };

export function MenuStep({ t, ctx, aiAvailable, onSaved, upload = null }: Props) {
  const [mode, setMode] = useState<Mode>(upload ? "review" : aiAvailable ? "choose" : "manual");
  const [files, setFiles] = useState<File[]>([]);
  const [reading, setReading] = useState<MenuReading | null>(upload?.reading ?? null);
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);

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
        <div className="-mx-4"><CatalogImportEditor ctx={ctx} onSaved={onSaved} onCancel={() => setMode(aiAvailable ? "choose" : "manual")} {...(mode === "review" && reading ? { initialCsv: reading.csv } : {})} /></div>
        <Button nativeButton={false} variant="outline" size="touch" render={<Link to={pathFor(ctx.businessId, ctx.pageId, "catalog")} />}>{t.menu.products}</Button>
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
