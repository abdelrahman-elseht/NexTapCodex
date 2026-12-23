// Owns the two small lists the media step shows after photos are matched (workflow 1.6): a photo the AI only suggested (its photo and 2 or 3 candidate items as tap chips,
// plus "none of these"; the media step lists them under their dish group), a photo for an item that already has one ("another photo for <item>": add or skip), and a photo the AI placed (its item's name and a small "change" link that opens the same kind of chips). Nothing the AI placed stays unseen.
// Presentation only: the state (which row is open, busy) and the work (attaching, moving) belong to steps/media.tsx and media-placement.ts.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import type { OnboardingCopy } from "./copy";
import type { Candidate } from "./media-placement";

/** The photo as a small square; no thumbnail where the browser cannot make one. */
export function PhotoThumb({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (typeof URL.createObjectURL !== "function") return;
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return <span className="block size-16 shrink-0 overflow-hidden rounded-lg bg-muted">{url && <img src={url} alt="" className="size-full object-cover" />}</span>;
}

type Chips = { t: OnboardingCopy; choices: Candidate[]; busy: boolean; onPick: (id: string) => void };
const ItemChips = ({ choices, busy, onPick, firstIsSuggested }: Omit<Chips, "t"> & { firstIsSuggested: boolean }) => (
  <>{choices.map((choice, index) => <Button key={choice.id} type="button" size="touch-lg" variant={firstIsSuggested && index === 0 ? "default" : "outline"} disabled={busy} data-chip={choice.id} onClick={() => onPick(choice.id)}>{choice.title}</Button>)}</>
);

/** A suggested photo: the AI's likeliest item first (filled), then the others, and "none of these" to leave the photo without an item. */
export function SuggestedPhoto({ t, file, choices, busy, onPick, onNone, onReplace }: Chips & { file: File; onNone: () => void; onReplace: () => void }) {
  return (
    <div data-photo-state="pick" className="grid gap-2 rounded-xl border p-3">
      <div className="flex items-center gap-3"><PhotoThumb file={file} /><p className="text-sm text-muted-foreground">{t.media.photoState.pick}</p></div>
      <div className="flex flex-wrap gap-2">
        <ItemChips choices={choices} busy={busy} onPick={onPick} firstIsSuggested />
        <Button type="button" size="touch-lg" variant="ghost" disabled={busy} data-chip="none" onClick={onNone}>{t.media.notThere}</Button>
        <Button type="button" size="touch-lg" variant="ghost" disabled={busy} onClick={onReplace}>{t.media.replace}</Button>
      </div>
    </div>
  );
}

/** A photo for an item that already has one: "another photo for <item>" with add (it becomes the item's photo) and leave it; the other candidates stay tappable. */
export function ExtraPhoto({ t, file, name, choices, busy, onAdd, onSkip, onPick }: Chips & { file: File; name: string; onAdd: () => void; onSkip: () => void }) {
  return (
    <div data-photo-state="extra" className="grid gap-2 rounded-xl border p-3">
      <div className="flex items-center gap-3"><PhotoThumb file={file} /><p className="min-w-0 flex-1 text-sm font-medium">{t.media.extraPhoto(name)}</p></div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="touch-lg" disabled={busy} data-extra-add onClick={onAdd}>{t.media.addExtra}</Button>
        <Button type="button" size="touch-lg" variant="ghost" disabled={busy} data-extra-skip onClick={onSkip}>{t.media.skipPhoto}</Button>
        <ItemChips choices={choices} busy={busy} onPick={onPick} firstIsSuggested={false} />
      </div>
    </div>
  );
}

/** A placed photo: where it went, and "change" (opens the chips of the other items it could be). */
export function PlacedPhoto({ t, file, name, open, choices, busy, onOpen, onClose, onPick }: Chips & { file: File; name: string; open: boolean; onOpen: () => void; onClose: () => void }) {
  return (
    <div data-placed className="grid gap-2 rounded-xl border p-3">
      <div className="flex items-center gap-3">
        <PhotoThumb file={file} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
        {!open && <Button type="button" size="touch-lg" variant="link" disabled={busy} data-change onClick={onOpen}>{t.media.change}</Button>}
      </div>
      {open && (
        <div className="flex flex-wrap gap-2">
          <ItemChips choices={choices} busy={busy} onPick={onPick} firstIsSuggested={false} />
          <Button type="button" size="touch-lg" variant="ghost" disabled={busy} onClick={onClose}>{t.media.cancelChange}</Button>
        </div>
      )}
    </div>
  );
}
