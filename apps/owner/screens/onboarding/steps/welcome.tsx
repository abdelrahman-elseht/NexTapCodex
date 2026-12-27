// Owns the welcome step: a warm greeting and the owner's name, and below it on the same screen the uploads: logo, cover, social media
// screenshots and menu photos, each with thumbnails and every photo's status as the AI reads it (reading, used, not usable and why); after a reload the rows come back with their name and status but no thumbnail.
// Below tier 3 only the logo and cover tiles show (they save; nothing is read). Excludes the reading itself (use-photo-intake.ts).
import { useRef } from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import type { OnboardingCopy } from "../copy";
import type { IntakePhase, PhotoItem } from "../use-photo-intake";
import type { PhotoState } from "../types";

function Thumb({ item, t, onRemove }: { item: PhotoItem; t: OnboardingCopy; onRemove: () => void }) {
  const state: PhotoState = item.state;
  const tone = state === "unusable" ? "text-red-700" : state === "failed" ? "text-amber-800" : state === "used" || state === "ready" ? "text-green-800" : "text-muted-foreground";
  const why = item.reason ? ` — ${t.uploads.why[item.reason]}` : item.rows ? ` — ${t.uploads.rows(item.rows)}` : "";
  return (
    <li className="flex items-center gap-3" data-photo-state={state}>
      {item.url ? <img src={item.url} alt="" className="h-[42px] w-[34px] shrink-0 rounded-md bg-muted object-cover" /> : <span aria-hidden="true" className="h-[42px] w-[34px] shrink-0 rounded-md bg-muted" />}
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-sm">{item.name}</span>
        <span className={`flex items-center gap-1 text-xs font-semibold ${tone}`}>
          {state === "reading" && <Loader2 aria-hidden="true" className="size-3 motion-safe:animate-spin" />}
          {t.uploads.state[state]}{why}
        </span>
      </span>
      <button type="button" aria-label={t.uploads.remove} onClick={onRemove} className="flex size-11 items-center justify-center rounded-lg text-muted-foreground">
        <X aria-hidden="true" className="size-4" />
      </button>
    </li>
  );
}

type TileProps = { title: string; use: string; multiple?: boolean; items: PhotoItem[]; t: OnboardingCopy; onFiles: (files: File[]) => void; onRemove: (id: string) => void };

/** One upload row, divided from the next: a thumbnail, the title, one quiet line (what the photo is for, or how it went), Add or Change
 *  (the file picker is hidden behind the button) and, under it, every photo added with its status. */
export function UploadTile({ title, use, multiple = false, items, t, onFiles, onRemove }: TileProps) {
  const input = useRef<HTMLInputElement>(null);
  const hasAny = items.length > 0;
  const first = items[0];
  return (
    <section className="grid gap-2 border-b py-3" aria-label={title} data-tile>
      <div className="flex min-h-11 items-center gap-3">
        {first?.url ? <img src={first.url} alt="" className="size-11 shrink-0 rounded-full bg-muted object-cover" /> : <span aria-hidden="true" className="size-11 shrink-0 rounded-full bg-muted" />}
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <p className="text-[13px] leading-snug text-muted-foreground">{!multiple && first ? t.uploads.state[first.state] : use}</p>
        </div>
        <Button type="button" variant="secondary" size="touch" className="shrink-0 rounded-[10px] px-3.5 text-sm font-semibold" onClick={() => input.current?.click()}>{!hasAny ? t.uploads.add : multiple ? t.uploads.more : t.uploads.change}</Button>
        <input ref={input} type="file" accept="image/*" multiple={multiple} className="hidden" tabIndex={-1} onChange={(event) => { onFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      </div>
      {hasAny && <ul className="grid gap-2 ps-14">{items.map((item) => <Thumb key={item.id} item={item} t={t} onRemove={() => onRemove(item.id)} />)}</ul>}
    </section>
  );
}

export type Uploads = {
  ai: boolean; reading: boolean; phase: IntakePhase; menuPhase: IntakePhase;
  social: PhotoItem[]; menu: PhotoItem[]; logo: PhotoItem | null; cover: PhotoItem | null;
  onSocial: (files: File[]) => void; onMenu: (files: File[]) => void; onRemoveSocial: (id: string) => void; onRemoveMenu: (id: string) => void;
  onLogo: (file?: File) => void; onCover: (file?: File) => void; onClear: (kind: "logo" | "cover") => void;
  /** Reads again what failed to read. */
  onRetry: () => void;
};

export function WelcomeStep({ t, name, onName, uploads }: { t: OnboardingCopy; name: string; onName: (value: string) => void; uploads: Uploads }) {
  const failed = uploads.phase === "failed" || uploads.menuPhase === "failed";
  return (
    <div className="grid gap-5 pt-3">
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold leading-snug">{t.welcome.title}</h1>
        <p className="text-base leading-relaxed text-muted-foreground">{t.welcome.body}</p>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="ob-name" className="text-sm font-semibold">{t.welcome.nameLabel}</label>
        <Input id="ob-name" dir="auto" autoComplete="name" value={name} className="h-12 rounded-[10px] px-3 text-base" onChange={(event) => onName(event.target.value)} />
      </div>
      <div className="grid gap-3 pt-1">
        <h2 className="text-lg font-semibold leading-snug">{t.welcome.uploadsTitle}</h2>
        <div className="grid border-t">
          {(["logo", "cover"] as const).map((kind) => {
            const item = uploads[kind];
            return <UploadTile key={kind} title={t.uploads.tiles[kind]} use={t.uploads.uses[kind]} items={item ? [item] : []} t={t} onFiles={(files) => (kind === "logo" ? uploads.onLogo : uploads.onCover)(files[0])} onRemove={() => uploads.onClear(kind)} />;
          })}
          {uploads.ai && <UploadTile title={t.uploads.tiles.social} use={t.uploads.uses.social} multiple items={uploads.social} t={t} onFiles={uploads.onSocial} onRemove={uploads.onRemoveSocial} />}
          {uploads.ai && <UploadTile title={t.uploads.tiles.menu} use={t.uploads.uses.menu} multiple items={uploads.menu} t={t} onFiles={uploads.onMenu} onRemove={uploads.onRemoveMenu} />}
        </div>
        {uploads.reading && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />{t.welcome.reading}</p>}
        {failed && !uploads.reading && (
          <p role="status" className="text-sm text-muted-foreground">
            {t.uploads.aiDown}{" "}
            <button type="button" className="min-h-11 font-semibold text-foreground underline underline-offset-2" onClick={uploads.onRetry}>{t.uploads.retry}</button>
          </p>
        )}
      </div>
    </div>
  );
}
