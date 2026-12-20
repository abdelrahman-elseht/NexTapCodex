// Owns the media step: one row per part of the page (items, services, gallery) with its photo progress, adding photos to
// each (AI matching to items and services on the AI path, a link to the editor otherwise), and photos waiting for a pick.
// Excludes the placement work (media-placement.ts) and saving the draft (the caller's commit).
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { pathFor } from "@/apps/owner/ui";
import { hasImage } from "../upload-photo";
import { addGallery, attachMatched, placeMatched, type PendingPhoto } from "../media-placement";
import type { OnboardingCopy } from "../copy";

type Part = "items" | "services" | "gallery";
export type MediaProgress = { part: Part; done: number; total: number | null };

/** Photo progress per part: items with a photo, services cards with a photo, gallery photos. A part with nothing to fill is left out. */
export function mediaProgress(model: ProfileModel, products: ReadonlyArray<{ imageAssetId?: string | null }> | null): MediaProgress[] {
  return [
    ...(products?.length ? [{ part: "items" as const, done: products.filter((product) => product.imageAssetId).length, total: products.length }] : []),
    ...(model.services.length ? [{ part: "services" as const, done: model.services.filter((service) => hasImage(service.image)).length, total: model.services.length }] : []),
    { part: "gallery" as const, done: model.gallery.length, total: null },
  ];
}

type Props = { t: OnboardingCopy; ctx: EditorContext; aiAvailable: boolean; model: ProfileModel; products: ReadonlyArray<{ imageAssetId?: string | null }> | null;
  onModel: (model: ProfileModel) => void; onProductsChanged: () => void };

export function MediaStep({ t, ctx, aiAvailable, model, products, onModel, onProductsChanged }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<Part>("gallery");
  const [working, setWorking] = useState<Part | null>(null);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState<Array<PendingPhoto & { part: "items" | "services" }>>([]);

  async function onFiles(files: File[]) {
    if (!files.length) return;
    const part = target.current;
    setWorking(part); setNote("");
    try {
      if (part === "gallery") {
        const result = await addGallery(ctx, files, model);
        onModel(result.model);
        setNote(t.media.placed(result.added));
      } else {
        const result = await placeMatched(ctx, part === "items" ? "catalog" : "services", files, model);
        onModel(result.model);
        if (part === "items") onProductsChanged();
        setPending((current) => [...current, ...result.pending.map((item) => ({ ...item, part }))]);
        setNote([t.media.placed(result.placed), result.pending.length ? t.media.needPick(result.pending.length) : "", result.unusable ? t.media.unusable(result.unusable) : ""].filter(Boolean).join(" · "));
      }
    } catch { setNote(t.media.aiDown); } finally { setWorking(null); }
  }

  async function pickFor(index: number, itemId: string) {
    const photo = pending[index];
    if (!photo) return;
    setWorking(photo.part);
    try {
      onModel(await attachMatched(ctx, photo.part === "items" ? "catalog" : "services", photo.file, itemId, model));
      if (photo.part === "items") onProductsChanged();
      setPending((current) => current.filter((_, position) => position !== index));
    } catch { setNote(t.media.aiDown); } finally { setWorking(null); }
  }

  const route = (part: Part) => pathFor(ctx.businessId, ctx.pageId, part === "items" ? "catalog" : "pages");
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-semibold">{t.media.title}</h1>
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { void onFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      {mediaProgress(model, products).map(({ part, done, total }) => {
        const byHand = part !== "gallery" && !aiAvailable;
        return (
          <section key={part} aria-label={t.media.rows[part]} data-part={part} className="grid gap-2 rounded-xl border bg-card p-3">
            <div className="flex min-h-11 items-center gap-3">
              <h2 className="flex-1 text-[15px] font-semibold">{t.media.rows[part]}</h2>
              <span className="text-sm text-muted-foreground">{total === null ? t.media.count(done) : t.media.of(done, total)}</span>
            </div>
            {total !== null && <div className="h-1 overflow-hidden rounded bg-muted"><div className="h-full bg-foreground" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>}
            {byHand
              ? <Button nativeButton={false} variant="outline" size="touch" render={<Link to={route(part)} />}>{t.media.byHand}</Button>
              : <Button type="button" variant="outline" size="touch" disabled={working !== null} onClick={() => { target.current = part; input.current?.click(); }}>
                {working === part ? <><Loader2 aria-hidden="true" className="animate-spin" />{t.media.working}</> : t.media.add}
              </Button>}
          </section>
        );
      })}
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      {pending.map((photo, index) => (
        <div key={`${photo.file.name}-${index}`} className="grid gap-2 rounded-xl border p-3">
          <span className="truncate text-sm">{photo.file.name}</span>
          <div className="flex flex-wrap gap-2">
            {photo.candidates.map((candidate) => <Button key={candidate.id} type="button" size="touch" variant="outline" disabled={working !== null} onClick={() => void pickFor(index, candidate.id)}>{candidate.title}</Button>)}
            <Button type="button" size="touch" variant="ghost" onClick={() => setPending((current) => current.filter((_, position) => position !== index))}>{t.media.skipPhoto}</Button>
          </div>
        </div>
      ))}
    </div>
  );
}
