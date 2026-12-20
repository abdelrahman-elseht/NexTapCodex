// Owns the media step: one row per menu section (and one each for services and the gallery) with its photo progress, adding photos to
// each (AI matching on the AI path, a link to the editor otherwise), and photos waiting for a pick. A section's photos are matched only against
// that section's items and one section is sent at a time, with its own progress and result.
// Excludes the placement work (media-placement.ts) and saving the draft (the caller's commit).
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { CatalogLite } from "../use-onboarding";
import { pathFor } from "@/apps/owner/ui";
import { hasImage } from "../upload-photo";
import { addGallery, attachMatched, placeMatched, type PendingPhoto } from "../media-placement";
import type { OnboardingCopy } from "../copy";
import type { Locale } from "../types";

type Part = "items" | "services" | "gallery";
/** One row of the step. An `items` row is one menu section (`categoryId`), or the items that have no section (no `categoryId`). */
export type MediaRow = { key: string; part: Part; categoryId?: string; title?: string; done: number; total: number | null };

/** Photo progress per row: items with a photo in each menu section, services cards with a photo, gallery photos. A part with nothing to fill is left out. */
export function mediaProgress(model: ProfileModel, catalog: CatalogLite | null, locale: Locale): MediaRow[] {
  const products = catalog?.products ?? [];
  const sections = (catalog?.categories ?? []).map((category) => ({ id: category.id, title: (category.title[locale] || category.title.en || category.title.ar) ?? "",
    items: products.filter((product) => product.categoryIds?.includes(category.id)) }));
  const known = new Set(sections.map((section) => section.id));
  const loose = products.filter((product) => !(product.categoryIds ?? []).some((id) => known.has(id)));
  const itemRow = (key: string, items: typeof products, extra: { categoryId?: string; title?: string }): MediaRow => ({ key, part: "items", ...extra, done: items.filter((product) => product.imageAssetId).length, total: items.length });
  return [
    ...sections.filter((section) => section.items.length).map((section) => itemRow(`items:${section.id}`, section.items, { categoryId: section.id, title: section.title })),
    ...(loose.length ? [itemRow("items", loose, {})] : []),
    ...(model.services.length ? [{ key: "services", part: "services" as const, done: model.services.filter((service) => hasImage(service.image)).length, total: model.services.length }] : []),
    { key: "gallery", part: "gallery" as const, done: model.gallery.length, total: null },
  ];
}

type Props = { t: OnboardingCopy; ctx: EditorContext; aiAvailable: boolean; model: ProfileModel; catalog: CatalogLite | null;
  onModel: (model: ProfileModel) => void; onProductsChanged: () => void };

export function MediaStep({ t, ctx, aiAvailable, model, catalog, onModel, onProductsChanged }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<MediaRow>({ key: "gallery", part: "gallery", done: 0, total: null });
  const [working, setWorking] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const titles = useMemo(() => new Map((catalog?.products ?? []).flatMap((product) => product.id ? [[product.id, product.title?.[ctx.locale] || product.title?.en || product.title?.ar || ""] as const] : [])), [catalog, ctx.locale]);
  const [pending, setPending] = useState<Array<PendingPhoto & { part: "items" | "services" }>>([]);

  async function onFiles(files: File[]) {
    if (!files.length) return;
    const row = target.current;
    const { part } = row;
    setWorking(row.key); setProgress(null); setNotes((current) => ({ ...current, [row.key]: "" }));
    const say = (note: string) => setNotes((current) => ({ ...current, [row.key]: note }));
    try {
      if (part === "gallery") {
        const result = await addGallery(ctx, files, model);
        onModel(result.model);
        say(t.media.placed(result.added));
      } else {
        const result = await placeMatched(ctx, part === "items" ? "catalog" : "services", files, model, { categoryId: row.categoryId, titles, onProgress: (done, total) => setProgress({ done, total }) });
        onModel(result.model);
        if (part === "items") onProductsChanged();
        setPending((current) => [...current, ...result.pending.map((item) => ({ ...item, part }))]);
        say([t.media.placedOf(result.placed, files.length), result.pending.length ? t.media.needPick(result.pending.length) : "", result.unusable ? t.media.unusable(result.unusable) : ""].filter(Boolean).join(" · "));
      }
    } catch { say(t.media.aiDown); } finally { setWorking(null); setProgress(null); }
  }

  async function pickFor(index: number, itemId: string) {
    const photo = pending[index];
    if (!photo) return;
    setWorking(`pick:${index}`);
    try {
      onModel(await attachMatched(ctx, photo.part === "items" ? "catalog" : "services", photo.file, itemId, model));
      if (photo.part === "items") onProductsChanged();
      setPending((current) => current.filter((_, position) => position !== index));
    } catch { setNotes((current) => ({ ...current, pick: t.media.aiDown })); } finally { setWorking(null); }
  }

  const route = (part: Part) => pathFor(ctx.businessId, ctx.pageId, part === "items" ? "catalog" : "pages");
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-semibold">{t.media.title}</h1>
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { void onFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      {mediaProgress(model, catalog, ctx.locale).map((row) => {
        const { part, done, total } = row;
        const byHand = part !== "gallery" && !aiAvailable;
        const heading = row.title ? t.media.sectionPhotos(row.title) : t.media.rows[part];
        return (
          <section key={row.key} aria-label={heading} data-part={part} data-section={row.categoryId} className="grid gap-2 rounded-xl border bg-card p-3">
            <div className="flex min-h-11 items-center gap-3">
              <h2 className="flex-1 text-[15px] font-semibold">{heading}</h2>
              <span className="text-sm text-muted-foreground">{total === null ? t.media.count(done) : t.media.of(done, total)}</span>
            </div>
            {total !== null && <div className="h-1 overflow-hidden rounded bg-muted"><div className="h-full bg-foreground" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>}
            {byHand
              ? <Button nativeButton={false} variant="outline" size="touch" render={<Link to={route(part)} />}>{t.media.byHand}</Button>
              : <Button type="button" variant="outline" size="touch" disabled={working !== null} onClick={() => { target.current = row; input.current?.click(); }}>
                {working === row.key ? <><Loader2 aria-hidden="true" className="animate-spin" />{progress ? t.media.progress(progress.done, progress.total) : t.media.working}</> : t.media.add}
              </Button>}
            {notes[row.key] && <p role="status" className="text-sm text-muted-foreground">{notes[row.key]}</p>}
          </section>
        );
      })}
      {notes.pick && <p role="status" className="text-sm text-muted-foreground">{notes.pick}</p>}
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
