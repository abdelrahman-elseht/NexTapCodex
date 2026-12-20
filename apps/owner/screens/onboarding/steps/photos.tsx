// Owns the photos step (AI path only): three stacked tiles (screenshots, logo, cover) with thumbnails once added and each
// photo's status as it moves (reading, used, not usable and why). Excludes the reading itself (use-photo-intake.ts).
import { useRef } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import type { OnboardingCopy } from "../copy";
import type { PhotoItem, IntakePhase } from "../use-photo-intake";
import type { PhotoState } from "../types";

function Thumb({ item, t, onRemove }: { item: PhotoItem; t: OnboardingCopy; onRemove: () => void }) {
  const state: PhotoState = item.state;
  const tone = state === "unusable" ? "text-red-700" : state === "used" || state === "ready" ? "text-green-800" : "text-muted-foreground";
  return (
    <li className="flex items-center gap-3" data-photo-state={state}>
      <img src={item.url} alt="" className="h-[42px] w-[34px] shrink-0 rounded-md bg-muted object-cover" />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-sm">{item.name}</span>
        <span className={`flex items-center gap-1 text-xs font-semibold ${tone}`}>
          {state === "reading" && <Loader2 aria-hidden="true" className="size-3 animate-spin" />}
          {t.photos.state[state]}{item.reason ? ` — ${t.photos.why[item.reason]}` : ""}
        </span>
      </span>
      <button type="button" aria-label={t.photos.remove} onClick={onRemove} className="flex size-11 items-center justify-center rounded-lg text-muted-foreground">
        <X aria-hidden="true" className="size-4" />
      </button>
    </li>
  );
}

type TileProps = { title: string; add: string; busy: boolean; multiple?: boolean; items: PhotoItem[]; t: OnboardingCopy; onFiles: (files: File[]) => void; onRemove: (id: string) => void };

function Tile({ title, add, busy, multiple = false, items, t, onFiles, onRemove }: TileProps) {
  const input = useRef<HTMLInputElement>(null);
  const hasAny = items.length > 0;
  return (
    <section className="grid gap-3 rounded-xl border bg-card p-3" aria-label={title} data-tile>
      <div className="flex min-h-11 items-center gap-3">
        <ImagePlus aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        <h2 className="flex-1 text-[15px] font-semibold">{title}</h2>
        {(multiple || !hasAny) && (
          <button type="button" disabled={busy} onClick={() => input.current?.click()} className="min-h-11 px-2 text-sm font-semibold disabled:opacity-50">
            {hasAny ? t.photos.more : add}
          </button>
        )}
        <input ref={input} type="file" accept="image/*" multiple={multiple} className="hidden" onChange={(event) => { onFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      </div>
      {hasAny && <ul className="grid gap-2">{items.map((item) => <Thumb key={item.id} item={item} t={t} onRemove={() => onRemove(item.id)} />)}</ul>}
    </section>
  );
}

type Props = {
  t: OnboardingCopy; phase: IntakePhase; social: PhotoItem[]; logo: PhotoItem | null; cover: PhotoItem | null;
  onSocial: (files: File[]) => void; onRemoveSocial: (id: string) => void; onLogo: (file?: File) => void; onCover: (file?: File) => void; onClear: (kind: "logo" | "cover") => void;
  onManual: () => void;
};

export function PhotosStep({ t, phase, social, logo, cover, onSocial, onRemoveSocial, onLogo, onCover, onClear, onManual }: Props) {
  const busy = phase === "reading";
  return (
    <div className="grid gap-3">
      <h1 className="text-[23px] font-semibold leading-snug">{t.photos.title}</h1>
      <Tile title={t.photos.tiles.social} add={t.photos.add} busy={busy} multiple items={social} t={t} onFiles={onSocial} onRemove={onRemoveSocial} />
      <Tile title={t.photos.tiles.logo} add={t.photos.add} busy={busy} items={logo ? [logo] : []} t={t} onFiles={(files) => onLogo(files[0])} onRemove={() => onClear("logo")} />
      <Tile title={t.photos.tiles.cover} add={t.photos.add} busy={busy} items={cover ? [cover] : []} t={t} onFiles={(files) => onCover(files[0])} onRemove={() => onClear("cover")} />
      {phase === "failed" && <p role="status" className="text-sm text-muted-foreground">{t.photos.aiDown}</p>}
      {phase !== "reading" && (
        <button type="button" onClick={onManual} className="min-h-11 justify-self-center px-3 text-sm text-muted-foreground underline underline-offset-4">{t.photos.manual}</button>
      )}
    </div>
  );
}
