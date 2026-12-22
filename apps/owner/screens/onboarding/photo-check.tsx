// Owns the one-tap check of the photos the AI did not place (owner decisions 2026-12-21): one photo at a time, large, with the 2 or 3 items the model is torn
// between as big buttons under it, its pick pre-selected and marked "Suggested" (outlined, never filled, so it does not read as done); an item with flavours
// then shows its flavours the same way. A photo the AI did not place is saved only when the owner taps Confirm; "Other item" opens the category's items, "Not on the menu" leaves the
// photo off every item. A small "3 of 19" line shows where the owner is. No scores or technical words. Last come the photos the AI placed on an item with flavours
// without being sure of the flavour (owner decision 2026-12-22): those are already saved on the item, and the card asks only "Which flavour of X?", the likeliest
// pre-selected; Confirm puts the photo on that flavour too, Skip leaves it on the item for every flavour. When the chosen flavour already has a photo, the card
// shows both and the owner picks which the flavour shows, its current photo by default (owner decision 2026-12-22); keeping it puts the new photo on nothing,
// not even as one more photo of the item (owner decision 2026-12-22). Nothing changes before Confirm.
// Presentation and the selection only: attaching the photo belongs to steps/media.tsx and media-placement.ts.
import { useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { OnboardingCopy } from "./copy";
import type { Candidate } from "./media-placement";

/** A photo waiting for the owner: `suggested` is the model's pick (pre-selected), `extraFor` the item that already has a photo when this is another photo of it. */
export type CheckPhoto = { id: number; file: File; candidates: Candidate[]; suggested?: string | undefined; extraFor?: string | undefined; flavourGuess?: number | undefined;
  /** A photo already placed on an item with flavours whose flavour the AI was not sure of: only its flavour is asked (Skip keeps it on the item for every flavour). */ flavourOnly?: { itemId: string; assetId: string } | undefined };
type Props = {
  t: OnboardingCopy; photos: readonly CheckPhoto[]; checked: number; busy: boolean;
  /** Confirmed photos still being saved in the background (browser check 2026-12-22: the first save took about a minute on a slow phone, so Confirm no
   *  longer waits for it): a quiet line says so, and the next photo is already on screen. */ saving?: number;
  /** Every item of the photo's category, for "Other item". */ itemsFor: (photo: CheckPhoto) => Candidate[];
  /** An item's flavour labels in choice order (empty: no flavours). */ flavoursOf: (itemId: string) => string[];
  nameOf: (itemId: string) => string;
  /** The address of the photo a flavour of an item already shows (undefined: none). */ flavourPhotoOf?: (itemId: string, flavour: number) => string | undefined;
  /** `photoChoice` when the flavour already had a photo: "replace" puts this photo in its place; "keep" keeps it, and this photo goes on nothing. */
  onConfirm: (photo: CheckPhoto, itemId: string, flavour: number | undefined, photoChoice: "replace" | "keep" | undefined) => void; onSkip: (photo: CheckPhoto) => void;
};

/** The photo itself, large; no picture where the browser cannot make one. */
function BigPhoto({ file, label }: { file: File; label: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (typeof URL.createObjectURL !== "function") return;
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  // 16:9 keeps a card with 3 items and its two quiet buttons above the wizard's footer on a 390 x 844 phone (browser check 2026-12-22: 3 px under it at 16:10)
  return <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-muted">{url && <img src={url} alt={label} decoding="async" className="size-full object-cover" />}</div>;
}

/** One of the two photos a flavour could show, as a big tap target with its label under it. */
function PhotoTile({ src, file, label, selected, disabled, onTap }: { src?: string | undefined; file?: File; label: string; selected: boolean; disabled: boolean; onTap: () => void }) {
  const [url, setUrl] = useState(src ?? "");
  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== "function") return;
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  // a stored photo is AVIF or WebP; the address names AVIF first, and the WebP address is tried once if that fails
  const retry = () => setUrl((current) => current.endsWith(".avif") ? `${current.slice(0, -5)}.webp` : current);
  return (
    <button type="button" role="radio" aria-checked={selected} disabled={disabled} onClick={onTap}
      className={`grid min-h-12 gap-1.5 rounded-xl border p-1.5 text-[15px] disabled:opacity-50 ${selected ? "border-2 border-primary bg-primary/5 font-medium" : "bg-background"}`}>
      <span className="aspect-[3/2] w-full overflow-hidden rounded-lg bg-muted">{url && <img src={url} alt="" decoding="async" onError={retry} className="size-full object-cover" />}</span>
      <span className="flex min-h-9 items-center justify-center gap-1.5">{selected && <Check aria-hidden="true" className="size-4 text-primary" />}{label}</span>
    </button>
  );
}

/** Scrolls the window so `card` starts 8 px below the screen's top, or, when that would leave `confirm` under the wizard's footer, so Confirm ends 8 px
 *  above the footer. Again on a change of the page's size in the next 2 s (never on the owner's own scrolling). Returns the clean-up. */
export function keepInView(card: HTMLElement | null, confirm: HTMLElement | null): () => void {
  const place = () => {
    if (!card?.isConnected) return;
    const footer = document.querySelector("footer[data-footer-bar]")?.getBoundingClientRect().top ?? window.innerHeight;
    let delta = card.getBoundingClientRect().top - 8;
    const button = confirm?.getBoundingClientRect();
    if (button && button.bottom - delta > footer - 8) delta = button.bottom - footer + 8;
    if (Math.abs(delta) <= 2) return;
    const before = card.getBoundingClientRect().top;
    window.scrollBy({ top: delta });
    // a page whose own box scrolls instead of the window
    if (Math.abs(card.getBoundingClientRect().top - before) < 1) card.scrollIntoView({ block: "start" });
  };
  place();
  if (typeof ResizeObserver === "undefined") return () => undefined;
  const watch = new ResizeObserver(() => place());
  watch.observe(document.body);
  const stop = setTimeout(() => watch.disconnect(), 2000);
  return () => { clearTimeout(stop); watch.disconnect(); };
}

function Choice({ label, selected, suggested, suggestedLabel, disabled, onTap, id }: { label: string; selected: boolean; suggested: boolean; suggestedLabel: string; disabled: boolean; onTap: () => void; id: string }) {
  return (
    <button type="button" role="radio" aria-checked={selected} data-choice={id} disabled={disabled} onClick={onTap}
      className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-4 py-2 text-start text-[15px] disabled:opacity-50 ${selected ? "border-2 border-primary bg-primary/5 font-medium" : "bg-background"}`}>
      <span className={`flex size-6 shrink-0 items-center justify-center rounded-full border ${selected ? "border-primary text-primary" : "text-transparent"}`}><Check aria-hidden="true" className="size-4" /></span>
      <span className="min-w-0 flex-1 break-words">{label}</span>
      {suggested && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{suggestedLabel}</span>}
    </button>
  );
}

/** "Saving the photo…" or "Saving 3 photos…" while confirmed photos are saved in the background. */
function SavingLine({ t, count }: { t: OnboardingCopy; count: number }) {
  return count > 0 ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 aria-hidden="true" className="size-4 animate-spin" />{count === 1 ? t.media.check.saving : t.media.check.savingMany(count)}</p> : null;
}

export function PhotoCheck(props: Props) {
  const photo = props.photos[0];
  if (!photo) return props.checked > 0 || props.saving ? <div className="grid gap-2 rounded-xl border p-4">{props.checked > 0 && <p role="status" className="text-center text-[15px] font-medium">{props.t.media.check.done}</p>}<SavingLine t={props.t} count={props.saving ?? 0} /></div> : null;
  // a new photo starts from the model's pick (and its likeliest flavour), never from the last photo's choice
  return <OnePhoto key={photo.id} {...props} photo={photo} />;
}

function OnePhoto({ t, photo, photos, checked, busy, saving = 0, itemsFor, flavoursOf, nameOf, flavourPhotoOf, onConfirm, onSkip }: Props & { photo: CheckPhoto }) {
  const c = t.media.check;
  const picked = photo.flavourOnly?.itemId ?? photo.extraFor ?? photo.suggested;
  const guessFor = (id: string | undefined) => id && id === picked && photo.flavourGuess !== undefined && flavoursOf(id).length > photo.flavourGuess ? photo.flavourGuess : undefined;
  const [item, setItem] = useState<string | undefined>(picked);
  const [flavour, setFlavour] = useState<number | undefined>(() => guessFor(picked));
  const [other, setOther] = useState(false);
  const card = useRef<HTMLElement>(null);
  const choices = (() => {
    const list = photo.candidates.slice(0, 3);
    return item && !list.some((entry) => entry.id === item) ? [...list, { id: item, title: nameOf(item) }] : list;
  })();
  const flavours = item ? flavoursOf(item) : [];
  // the flavour's own photo, when it has one: the owner keeps it (the default) or puts this photo in its place
  const [useNew, setUseNew] = useState(false);
  const current = item && flavour !== undefined && flavours.length >= 2 ? flavourPhotoOf?.(item, flavour) : undefined;
  const pickItem = (id: string) => { setItem(id); setFlavour(guessFor(id)); setUseNew(false); };
  const pickFlavour = (index: number | undefined) => { setFlavour(index); setUseNew(false); };
  // the two photos replace the big one (the new one is the second tile)
  const confirm = useRef<HTMLButtonElement>(null);
  const choosing = Boolean(current);
  // Each photo is placed on screen from its top, with Confirm above the wizard's footer (browser checks 2026-12-21 and 2026-12-22: the footer hid
  // Confirm; Confirm and Skip under it on the two-photo card; cards 2, 5 and 9 above the screen). It is placed again when the page around it
  // changes size in its first two seconds (the menu and photos reload after a save), when the two photos appear, and when more photos join the ones
  // waiting: added from a section row further down, they queue behind this card, which would stay above the screen (browser check 2026-12-22).
  const total = checked + photos.length;
  useEffect(() => { if (typeof window !== "undefined") return keepInView(card.current, confirm.current); }, [choosing, total]);
  return (
    <section ref={card} aria-label={t.media.reviewTitle} data-photo-check={photo.id} className="grid scroll-mt-2 gap-3 pb-2">
      <p className="text-sm text-muted-foreground">{c.of(checked + 1, total)}</p>
      <SavingLine t={t} count={saving} />
      {!current && <BigPhoto file={photo.file} label={c.photo} />}
      <h2 className="text-[17px] font-semibold">{photo.flavourOnly ? c.flavourOf(nameOf(photo.flavourOnly.itemId)) : photo.extraFor ? c.more(nameOf(photo.extraFor)) : c.item}</h2>
      {!photo.flavourOnly && <div role="radiogroup" aria-label={c.item} className="grid gap-2">
        {choices.map((choice) => <Choice key={choice.id} id={choice.id} label={choice.title} selected={item === choice.id} suggested={choice.id === picked} suggestedLabel={c.suggested} disabled={busy} onTap={() => pickItem(choice.id)} />)}
      </div>}
      {other && (
        <label className="grid gap-1 text-sm">{c.choose}
          <select className="min-h-12 rounded-xl border bg-background px-3 text-[15px]" value={item ?? ""} disabled={busy} onChange={(event) => { if (event.target.value) { pickItem(event.target.value); setOther(false); } }}>
            <option value="">{c.choose}</option>
            {itemsFor(photo).map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
          </select>
        </label>
      )}
      {flavours.length >= 2 && (
        <div role="radiogroup" aria-label={c.flavour} className="grid gap-2">
          {!photo.flavourOnly && <h3 className="text-[15px] font-semibold">{c.flavour}</h3>}
          <div className="flex flex-wrap gap-2">
            {flavours.map((label, index) => (
              <button key={index} type="button" role="radio" aria-checked={flavour === index} disabled={busy} onClick={() => pickFlavour(flavour === index ? undefined : index)}
                className={`min-h-12 rounded-xl border px-4 text-[15px] ${flavour === index ? "border-2 border-primary bg-primary/5 font-medium" : "bg-background"}`}>
                {label}{item === picked && photo.flavourGuess === index && <span className="ms-2 text-xs text-muted-foreground">{c.suggested}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      {current && (
        <div role="radiogroup" aria-label={c.keepWhich} className="grid gap-2" data-keep-which>
          <h3 className="text-[15px] font-semibold">{c.keepWhich}</h3>
          <div className="grid grid-cols-2 gap-2">
            <PhotoTile src={current} label={c.current} selected={!useNew} disabled={busy} onTap={() => setUseNew(false)} />
            <PhotoTile file={photo.file} label={c.newPhoto} selected={useNew} disabled={busy} onTap={() => setUseNew(true)} />
          </div>
        </div>
      )}
      <Button ref={confirm} type="button" size="touch-lg" className="w-full" disabled={busy || !item || (photo.flavourOnly !== undefined && flavour === undefined)} onClick={() => item && onConfirm(photo, item, flavours.length >= 2 ? flavour : undefined, current ? useNew ? "replace" : "keep" : undefined)}>
        {c.confirm}</Button>
      {photo.flavourOnly
        ? <Button type="button" variant="ghost" size="touch-lg" className="justify-self-center" disabled={busy} onClick={() => onSkip(photo)}>{c.skip}</Button>
        : <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" size="touch-lg" disabled={busy} aria-expanded={other} onClick={() => setOther(!other)}>{c.other}</Button>
          <Button type="button" variant="ghost" size="touch-lg" disabled={busy} onClick={() => onSkip(photo)}>{c.notOnMenu}</Button>
        </div>}
    </section>
  );
}
