// Owns the media step: one row per menu section (and one each for services and the gallery) with its photo progress, adding photos to
// each (AI matching on the AI path, a link to the editor otherwise), and photos waiting for a pick. A section's photos are matched only against
// that section's items and one section is sent at a time, with its own progress and result.
// Photos the AI placed are listed with their item and a "change" link, photos it only suggested with chips (photo-review.tsx), so nothing placed goes unseen.
// Excludes the placement work (media-placement.ts) and saving the draft (the caller's commit).
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { imageUrl, type EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { CatalogLite } from "../use-onboarding";
import { pathFor } from "@/apps/owner/ui";
import { hasImage, prepareAhead } from "../upload-photo";
import { addGallery, attachMatched, dropPlaced, movePlaced, placeMatched, saveSectionPhoto, tagFlavour, threeOf, type Candidate, type PlacedPhoto as PlacedInfo } from "../media-placement";
import { CategoryPhotoField } from "@/apps/owner/screens/live-editor/editors/category-photo-field";
import { PhotoThumb, PlacedPhoto } from "../photo-review";
import { PhotoCheck, type CheckPhoto } from "../photo-check";
import { warmPhotoEncoder } from "@/apps/owner/media-upload";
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

/** A photo that needs the owner: its own status and its own actions (pick an item, send again, replace, remove). Photos that were placed are not listed and are never touched. */
type Problem = { id: number; row: MediaRow; file: File; state: "pick" | "unusable" | "failed"; candidates: Array<{ id: string; title: string }>; /** The dish group a suggestion points into. */ group?: string; /** The item that already has a photo (this photo is a suggested extra one for it). */ extraFor?: string;
  /** The model's pick and its likeliest flavour, pre-selected in the one-tap check. */ suggested?: string; flavourGuess?: number };
/** A photo the AI placed: where it went, until the owner has looked at it. `changing` is the row whose chips are open. */
type Placed = PlacedInfo & { id: number; row: MediaRow; file: File };
let problemCounter = 0;

export function MediaStep({ t, ctx, aiAvailable, model, catalog, onModel, onProductsChanged }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const target = useRef<MediaRow>({ key: "gallery", part: "gallery", done: 0, total: null });
  const replacing = useRef<Problem | null>(null);
  const latestModel = useRef(model);
  latestModel.current = model;
  const [working, setWorking] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [problems, setProblems] = useState<Problem[]>([]);
  const [placed, setPlaced] = useState<Placed[]>([]);
  // the section whose own photo field is open (the field and its photo library mount only then)
  const [sectionPhoto, setSectionPhoto] = useState<string | null>(null);
  async function setCover(categoryId: string, assetId: string | null) {
    setWorking(`cover:${categoryId}`);
    try { await saveSectionPhoto(ctx, categoryId, assetId); onProductsChanged(); }
    catch { setNotes((current) => ({ ...current, [`items:${categoryId}`]: t.media.changeFailed })); } finally { setWorking(null); }
  }
  const [changing, setChanging] = useState<number | null>(null);
  const titles = useMemo(() => new Map((catalog?.products ?? []).flatMap((product) => product.id ? [[product.id, product.title?.[ctx.locale] || product.title?.en || product.title?.ar || ""] as const] : [])), [catalog, ctx.locale]);

  /** Sends `files` for one row. Each photo ends with its own outcome; only the ones that need the owner are listed as problems. `busyKey` is what shows as working. */
  async function process(row: MediaRow, files: File[], busyKey = row.key) {
    if (!files.length) return;
    // every photo sent here is saved through the browser's encoder: start loading it now, while the photos are matched
    warmPhotoEncoder();
    const { part } = row;
    setWorking(busyKey); setProgress(null); setNotes((current) => ({ ...current, [row.key]: "" }));
    const say = (note: string) => setNotes((current) => ({ ...current, [row.key]: note }));
    try {
      if (part === "gallery") {
        const result = await addGallery(ctx, files, model);
        onModel(result.model);
        say(t.media.placed(result.added));
      } else {
        const result = await placeMatched(ctx, part === "items" ? "catalog" : "services", files, latestModel.current, { categoryId: row.categoryId, titles, onProgress: (done, total) => setProgress({ done, total }) });
        onModel(result.model);
        if (part === "items") onProductsChanged();
        const fresh = result.outcomes.flatMap((outcome): Placed[] => outcome.state === "placed" ? [{ id: ++problemCounter, row, file: outcome.file, itemId: outcome.itemId, alternatives: outcome.alternatives, ...(outcome.flavourGuess !== undefined ? { flavourGuess: outcome.flavourGuess } : {}), ...(outcome.assetId ? { assetId: outcome.assetId } : {}), ...(outcome.image ? { image: outcome.image } : {}) }] : []);
        // a newer photo on an item replaces the one listed for it
        // a placed photo on an item with flavours whose flavour the AI was not sure of gets the flavour card at the end of the check (owner decision 2026-12-22)
        const unsure = fresh.filter((entry) => entry.flavourGuess !== undefined && entry.assetId && flavourLabels(entry.itemId).length >= 2);
        if (unsure.length) setFlavourCards((current) => [...current, ...unsure.map((entry): CheckPhoto => ({ id: ++problemCounter, file: entry.file, candidates: [], flavourGuess: entry.flavourGuess, flavourOnly: { itemId: entry.itemId, assetId: entry.assetId! } }))]);
        if (fresh.length) setPlaced((current) => [...current.filter((entry) => !fresh.some((added) => added.row.part === entry.row.part && added.itemId === entry.itemId)), ...fresh]);
        setProblems((current) => [...current, ...result.outcomes.flatMap((outcome): Problem[] => outcome.state === "placed" ? [] :
          [{ id: ++problemCounter, row, file: outcome.file, state: outcome.state, candidates: outcome.state === "pick" ? outcome.candidates : [], ...(outcome.state === "pick" && outcome.group ? { group: outcome.group } : {}), ...(outcome.state === "pick" && outcome.extraFor ? { extraFor: outcome.extraFor } : {}),
          ...(outcome.state === "pick" && outcome.suggested ? { suggested: outcome.suggested } : {}), ...(outcome.state === "pick" && outcome.flavourGuess !== undefined ? { flavourGuess: outcome.flavourGuess } : {}) }])]);
        say([t.media.placedOf(result.placed, files.length), result.pending.length ? t.media.needPick(result.pending.length) : "", result.unusable ? t.media.unusable(result.unusable) : "", result.failed ? t.media.failed(result.failed) : ""].filter(Boolean).join(" · "));
      }
    } catch { say(t.media.aiDown); } finally { setWorking(null); setProgress(null); }
  }

  const dismiss = (id: number) => setProblems((current) => current.filter((problem) => problem.id !== id));
  // photos the owner has gone through in the one-tap check, for its "3 of 19" line
  const [checked, setChecked] = useState(0);
  const [flavourCards, setFlavourCards] = useState<CheckPhoto[]>([]);
  const settle = (id: number) => { dismiss(id); setFlavourCards((current) => current.filter((card) => card.id !== id)); setChecked((count) => count + 1); };
  // Confirm never waits for the save (browser check 2026-12-22: about a minute for the first photo on a 4x slower CPU, the photo's encoding): the card
  // moves on at once, and the saves run one after another in the background (one catalog save at a time, so none conflicts), with a quiet "Saving…"
  // line. A save that fails comes back as a failed photo with Retry; the browser asks before a reload or close loses one still saving.
  const [saving, setSaving] = useState(0);
  const saveLine = useRef<Promise<unknown>>(Promise.resolve());
  const inBackground = (job: () => Promise<void>) => {
    setSaving((count) => count + 1);
    saveLine.current = saveLine.current.then(job).catch(() => undefined).finally(() => setSaving((count) => count - 1));
  };
  function confirmFlavour(card: CheckPhoto, choice: number | undefined, photoChoice: "replace" | "keep" | undefined) {
    const placed = card.flavourOnly;
    if (!placed || choice === undefined) return;
    settle(card.id);
    // "keep" the flavour's own photo: the placed photo comes off the item too, so guests see no extra slide of it (owner decision 2026-12-22)
    inBackground(async () => {
      try { await (photoChoice === "keep" ? dropPlaced(ctx, placed.itemId, placed.assetId) : tagFlavour(ctx, placed.itemId, choice, placed.assetId, photoChoice === "replace")); onProductsChanged(); }
      catch { setNotes((current) => ({ ...current, [target.current.key]: t.media.changeFailed })); }
    });
  }
  /** Sends only this photo again (or a replacement for it); every other photo stays as it is. */
  async function resend(problem: Problem, file: File = problem.file) { dismiss(problem.id); await process(problem.row, [file], `photo:${problem.id}`); }

  function pickFor(problem: Problem, itemId: string, choice?: number, replace = false) {
    settle(problem.id);
    inBackground(async () => {
      try {
        onModel(await attachMatched(ctx, problem.row.part === "items" ? "catalog" : "services", problem.file, itemId, latestModel.current, choice, replace));
        if (problem.row.part === "items") onProductsChanged();
      } catch { setProblems((current) => [...current, { ...problem, state: "failed" as const }]); }
    });
  }

  const nameOf = (entry: { row: MediaRow }, id: string) => entry.row.part === "items" ? titles.get(id) ?? "" : model.services.find((service) => service.id === id)?.title ?? "";
  /** The other items a placed photo could be: the AI's look-alikes first, then the rest of its row (so there are always a few to tap). */
  function choicesFor(entry: Placed): Candidate[] {
    const rowItems: Candidate[] = entry.row.part === "items"
      ? (catalog?.products ?? []).filter((product) => product.id && (entry.row.categoryId ? product.categoryIds?.includes(entry.row.categoryId) : true)).map((product) => ({ id: product.id!, title: titles.get(product.id!) ?? "" }))
      : model.services.map((service) => ({ id: service.id, title: service.title ?? "" }));
    const seen = new Set([entry.itemId]);
    return [...entry.alternatives.map((alt) => ({ id: alt.id, title: nameOf(entry, alt.id) || alt.title })), ...rowItems].filter((choice) => choice.title && !seen.has(choice.id) && seen.add(choice.id)).slice(0, 5);
  }
  async function changeTo(entry: Placed, toId: string) {
    setWorking(`placed:${entry.id}`);
    try {
      onModel(await movePlaced(ctx, entry.row.part === "items" ? "catalog" : "services", entry, toId, latestModel.current));
      if (entry.row.part === "items") onProductsChanged();
      // the item that was filled before is now this photo's; its old listing is gone
      setPlaced((current) => current.filter((other) => !(other.id !== entry.id && other.row.part === entry.row.part && other.itemId === toId)).map((other) => other.id === entry.id ? { ...other, itemId: toId, alternatives: [{ id: entry.itemId, title: nameOf(entry, entry.itemId) }, ...other.alternatives.filter((alt) => alt.id !== toId)] } : other));
      setChanging(null);
    } catch { setNotes((current) => ({ ...current, [entry.row.key]: t.media.changeFailed })); } finally { setWorking(null); }
  }

  /** Every item of a row, for the one-tap check's "Other item". */
  const rowItemsOf = (row: MediaRow): Candidate[] => row.part === "items"
    ? (catalog?.products ?? []).filter((product) => product.id && (row.categoryId ? product.categoryIds?.includes(row.categoryId) : true)).map((product) => ({ id: product.id!, title: titles.get(product.id!) ?? "" })).filter((entry) => entry.title)
    : model.services.map((service) => ({ id: service.id, title: service.title ?? "" }));
  // always 3 items to tap (owner decision 2026-12-21): a photo the AI thought is not on the menu, or one the model ranked few items for, came with 0 or 1
  // (browser check 2026-12-22); the row's other items fill the rest, in menu order
  const picks: Array<Problem & CheckPhoto> = problems.filter((problem) => problem.state === "pick").map((problem) => ({ ...problem, candidates: threeOf(problem.candidates, rowItemsOf(problem.row)) }));
  // the photos waiting for a tap live only in this page: the browser asks before a reload or close loses them
  // the item picks first, then the flavour cards of placed photos
  const checkList: CheckPhoto[] = [...picks, ...flavourCards];
  const waitingCount = picks.length + saving;
  // the photo on screen is prepared while the owner looks at it, then the next one, so Confirm only uploads it (browser check 2026-12-22: about 70 s at the
  // first Confirm on a 4x slower CPU). Only catalog and services photos the check shows; one at a time, as the save would do.
  const slotOf = (photo: CheckPhoto | undefined) => { const row = photo && !photo.flavourOnly ? picks.find((entry) => entry.id === photo.id)?.row : undefined; return row?.part === "items" ? "catalog" as const : row?.part === "services" ? "service" as const : undefined; };
  const [shownFile, afterFile] = [checkList[0]?.file, checkList[1]?.file];
  const [shownSlot, afterSlot] = [slotOf(checkList[0]), slotOf(checkList[1])];
  useEffect(() => {
    if (!shownFile || !shownSlot) return;
    let live = true;
    // the card on screen goes to the front of the preparation lane (the section's photos are already in it, media-placement.ts), then the next card
    void prepareAhead(shownFile, shownSlot, true).then(() => { if (live && afterFile && afterSlot) void prepareAhead(afterFile, afterSlot, true); });
    return () => { live = false; };
  }, [shownFile, shownSlot, afterFile, afterSlot]);
  useEffect(() => {
    if (!waitingCount) return;
    const hold = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [waitingCount]);
  /** An item's flavour labels in choice order (a merged family's "flavour" group), in the owner's language. */
  const flavourLabels = (itemId: string): string[] => {
    const group = catalog?.products.find((product) => product.id === itemId)?.options?.find((option) => option.id === "flavour");
    const text = (label: unknown): string => typeof label === "string" ? label : label && typeof label === "object" ? String((label as Record<string, unknown>)[ctx.locale] ?? (label as Record<string, unknown>).en ?? (label as Record<string, unknown>).ar ?? "") : "";
    return (group?.values ?? []).map((value) => text(value && typeof value === "object" && "label" in value ? (value as { label: unknown }).label : value));
  };
  /** The photo a flavour of an item already shows, as its preview address (AVIF first; the card tries WebP when that fails). */
  const flavourPhotoOf = (itemId: string, choice: number): string | undefined => {
    const value: unknown = catalog?.products.find((product) => product.id === itemId)?.options?.find((option) => option.id === "flavour")?.values[choice];
    const assetId = value && typeof value === "object" && "imageAssetId" in value ? (value as { imageAssetId?: unknown }).imageAssetId : undefined;
    return typeof assetId === "string" && assetId ? imageUrl(ctx, { src: "", alt: "", mediaAssetId: assetId, mediaContentType: "image/avif" }) : undefined;
  };
  const route = (part: Part) => pathFor(ctx.businessId, ctx.pageId, part === "items" ? "catalog" : "pages");
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-semibold">{t.media.title}</h1>
      {/* the photos waiting for the owner come first, one at a time, above the sections (browser check 2026-12-21) */}
      {(checkList.length > 0 || checked > 0) && (
        <PhotoCheck t={t} photos={checkList} checked={checked} busy={working !== null} saving={saving} nameOf={(id) => nameOf(picks[0] ?? { row: target.current }, id)}
          itemsFor={(photo) => rowItemsOf(picks.find((entry) => entry.id === photo.id)?.row ?? target.current)} flavoursOf={flavourLabels}
          flavourPhotoOf={(itemId, choice) => { const own = checkList[0]?.flavourOnly; const url = flavourPhotoOf(itemId, choice); return own && url?.includes(encodeURIComponent(own.assetId)) ? undefined : url; }}
          onConfirm={(photo, itemId, choice, photoChoice) => { if (photo.flavourOnly) { confirmFlavour(photo, choice, photoChoice); return; } const problem = picks.find((entry) => entry.id === photo.id); if (!problem) return; if (photoChoice === "keep") settle(problem.id); else pickFor(problem, itemId, choice, photoChoice === "replace"); }}
          onSkip={(photo) => settle(photo.id)} />
      )}
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { void process(target.current, Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      <input ref={replaceInput} type="file" accept="image/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; const problem = replacing.current; if (file && problem) void resend(problem, file); event.target.value = ""; }} />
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
              ? <Button nativeButton={false} variant="outline" size="touch-lg" render={<Link to={route(part)} />}>{t.media.byHand}</Button>
              : <Button type="button" variant="outline" size="touch-lg" disabled={working !== null || saving > 0} onClick={() => { target.current = row; input.current?.click(); }}>
                {working === row.key ? <><Loader2 aria-hidden="true" className="animate-spin" />{progress ? t.media.progress(progress.done, progress.total) : t.media.working}</> : t.media.add}
              </Button>}
            {row.categoryId && (() => {
              const category = catalog?.categories?.find((entry) => entry.id === row.categoryId);
              if (!category) return null;
              const open = sectionPhoto === row.categoryId;
              return (
                <div className="grid gap-2">
                  <Button type="button" variant="ghost" size="touch-lg" className="justify-self-start" aria-expanded={open} disabled={(working !== null || saving > 0) && !open} onClick={() => setSectionPhoto(open ? null : row.categoryId!)}>
                    {category.imageAssetId ? t.media.sectionCoverSet : t.media.sectionCoverAdd}
                  </Button>
                  {!category.imageAssetId && !open && <p className="text-sm text-muted-foreground">{t.media.sectionCoverHint}</p>}
                  {open && <CategoryPhotoField ctx={ctx} category={{ id: category.id, title: { ar: category.title.ar ?? "", en: category.title.en ?? "" }, imageAssetId: category.imageAssetId ?? null, imageContentType: category.imageContentType ?? null }}
                    onChange={(next) => void setCover(category.id, next.imageAssetId ?? null)} />}
                </div>
              );
            })()}
            {notes[row.key] && <p role="status" className="text-sm text-muted-foreground">{notes[row.key]}</p>}
          </section>
        );
      })}
      {placed.length > 0 && (
        <section aria-label={t.media.placedTitle} className="grid gap-2">
          <h2 className="text-[15px] font-semibold">{t.media.placedTitle}</h2>
          {placed.map((entry) => (
            <PlacedPhoto key={entry.id} t={t} file={entry.file} name={nameOf(entry, entry.itemId)} open={changing === entry.id} choices={choicesFor(entry)} busy={working !== null || saving > 0}
              onOpen={() => setChanging(entry.id)} onClose={() => setChanging(null)} onPick={(id) => void changeTo(entry, id)} />
          ))}
        </section>
      )}
      {problems.map((problem) => problem.state === "pick" ? null : (
        <div key={problem.id} data-photo-state={problem.state} className="grid gap-2 rounded-xl border p-3">
          <div className="flex items-center gap-3"><PhotoThumb file={problem.file} /><span className="min-w-0 flex-1 truncate text-sm">{problem.file.name}</span></div>
          <p className="text-sm text-red-700">{t.media.photoState[problem.state]}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="touch-lg" variant="outline" disabled={working !== null || saving > 0} onClick={() => void resend(problem)}>{t.media.retry}</Button>
            <Button type="button" size="touch-lg" variant="outline" disabled={working !== null || saving > 0} onClick={() => { replacing.current = problem; replaceInput.current?.click(); }}>{t.media.replace}</Button>
            <Button type="button" size="touch-lg" variant="ghost" disabled={working === `photo:${problem.id}`} onClick={() => dismiss(problem.id)}>{t.media.remove}</Button>
          </div>
        </div>
      ))}
    </div>
  );
}
