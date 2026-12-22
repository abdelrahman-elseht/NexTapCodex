// Owns the one-tap check of the photos the AI did not place (owner decisions 2026-12-21): one photo at a time, large, with the 2 or 3 items the model is torn
// between as big buttons under it, its pick pre-selected and marked "Suggested" (outlined, never filled, so it does not read as done); an item with flavours
// then shows its flavours the same way. Nothing is saved until the owner taps Confirm; "Other item" opens the category's items, "Not on the menu" leaves the
// photo off every item. A small "3 of 19" line shows where the owner is. No scores or technical words. Last come the placed photos whose flavour the AI
// was not sure of (owner decision 2026-12-22): only "Which flavour of X?", the likeliest pre-selected, with Skip, which keeps the photo on the item for every flavour. Presentation and the selection only: attaching the
// photo belongs to steps/media.tsx and media-placement.ts.
import { useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { OnboardingCopy } from "./copy";
import type { Candidate } from "./media-placement";

/** A photo waiting for the owner: `suggested` is the model's pick (pre-selected), `extraFor` the item that already has a photo when this is another photo of it. */
export type CheckPhoto = { id: number; file: File; candidates: Candidate[]; suggested?: string | undefined; extraFor?: string | undefined; flavourGuess?: number | undefined;
  /** A photo already placed on an item with flavours whose flavour the AI was not sure of: only its flavour is asked (Skip keeps it on the item for every flavour). */ flavourOnly?: { itemId: string; assetId: string } | undefined };
type Props = {
  t: OnboardingCopy; photos: readonly CheckPhoto[]; checked: number; busy: boolean; /** This photo is being saved: Confirm says so. */ saving?: boolean;
  /** Every item of the photo's category, for "Other item". */ itemsFor: (photo: CheckPhoto) => Candidate[];
  /** An item's flavour labels in choice order (empty: no flavours). */ flavoursOf: (itemId: string) => string[];
  nameOf: (itemId: string) => string;
  onConfirm: (photo: CheckPhoto, itemId: string, flavour: number | undefined) => void; onSkip: (photo: CheckPhoto) => void;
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
  return <div className="aspect-[16/10] w-full overflow-hidden rounded-xl bg-muted">{url && <img src={url} alt={label} decoding="async" className="size-full object-cover" />}</div>;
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

export function PhotoCheck(props: Props) {
  const photo = props.photos[0];
  if (!photo) return props.checked > 0 ? <p role="status" className="rounded-xl border p-4 text-center text-[15px] font-medium">{props.t.media.check.done}</p> : null;
  // a new photo starts from the model's pick (and its likeliest flavour), never from the last photo's choice
  return <OnePhoto key={photo.id} {...props} photo={photo} />;
}

function OnePhoto({ t, photo, photos, checked, busy, saving = false, itemsFor, flavoursOf, nameOf, onConfirm, onSkip }: Props & { photo: CheckPhoto }) {
  const c = t.media.check;
  const picked = photo.flavourOnly?.itemId ?? photo.extraFor ?? photo.suggested;
  const guessFor = (id: string | undefined) => id && id === picked && photo.flavourGuess !== undefined && flavoursOf(id).length > photo.flavourGuess ? photo.flavourGuess : undefined;
  const [item, setItem] = useState<string | undefined>(picked);
  const [flavour, setFlavour] = useState<number | undefined>(() => guessFor(picked));
  const [other, setOther] = useState(false);
  // each photo comes into view from its top, so its buttons and Confirm sit above the wizard's footer (browser check 2026-12-21: the footer hid Confirm)
  const card = useRef<HTMLElement>(null);
  useEffect(() => { card.current?.scrollIntoView?.({ block: "start" }); }, []);
  const choices = (() => {
    const list = photo.candidates.slice(0, 3);
    return item && !list.some((entry) => entry.id === item) ? [...list, { id: item, title: nameOf(item) }] : list;
  })();
  const flavours = item ? flavoursOf(item) : [];
  const pickItem = (id: string) => { setItem(id); setFlavour(guessFor(id)); };
  return (
    <section ref={card} aria-label={t.media.reviewTitle} data-photo-check={photo.id} className="grid scroll-mt-2 gap-3 pb-2">
      <p className="text-sm text-muted-foreground">{c.of(checked + 1, checked + photos.length)}</p>
      <BigPhoto file={photo.file} label={c.photo} />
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
              <button key={index} type="button" role="radio" aria-checked={flavour === index} disabled={busy} onClick={() => setFlavour(flavour === index ? undefined : index)}
                className={`min-h-12 rounded-xl border px-4 text-[15px] ${flavour === index ? "border-2 border-primary bg-primary/5 font-medium" : "bg-background"}`}>
                {label}{item === picked && photo.flavourGuess === index && <span className="ms-2 text-xs text-muted-foreground">{c.suggested}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      <Button type="button" size="touch-lg" className="w-full" disabled={busy || !item || (photo.flavourOnly !== undefined && flavour === undefined)} aria-busy={saving} onClick={() => item && onConfirm(photo, item, flavours.length >= 2 ? flavour : undefined)}>
        {saving ? <><Loader2 aria-hidden="true" className="animate-spin" />{c.saving}</> : c.confirm}</Button>
      {photo.flavourOnly
        ? <Button type="button" variant="ghost" size="touch-lg" className="justify-self-center" disabled={busy} onClick={() => onSkip(photo)}>{c.skip}</Button>
        : <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" size="touch-lg" disabled={busy} aria-expanded={other} onClick={() => setOther(!other)}>{c.other}</Button>
          <Button type="button" variant="ghost" size="touch-lg" disabled={busy} onClick={() => onSkip(photo)}>{c.notOnMenu}</Button>
        </div>}
    </section>
  );
}
