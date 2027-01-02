// The parts of the "send" screen: one square tile per kind of photo (pressing it picks photos, or opens the ones picked),
// the small pictures inside it, and the list of picked photos with their status. Excludes the screen (send.tsx).
import { useRef, type ReactNode, type Ref } from "react";
import { CircleCheck, FileText, Image as ImageIcon, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { cn } from "@/apps/shared/utils";
import type { Locale } from "../../onboarding/types";
import type { PhotoItem } from "../../onboarding/use-photo-intake";
import type { SendCopy } from "./send-copy";

/** Up to three of the picked photos, small. A photo remembered from an earlier visit has no picture. */
export function Thumbs({ items, page }: { items: PhotoItem[]; page: boolean }) {
  const Blank = page ? FileText : ImageIcon;
  return (
    <span dir="ltr" className="flex min-w-0 max-w-full gap-[5px]">
      {items.slice(0, 3).map((item) => (item.url
        ? <img key={item.id} src={item.url} alt="" className="h-16 w-10 min-w-0 rounded-md bg-background object-cover ring-1 ring-border" />
        : <span key={item.id} className="flex h-16 w-10 min-w-0 items-center justify-center rounded-md bg-background ring-1 ring-border"><Blank aria-hidden="true" className="size-4 text-muted-foreground" /></span>))}
    </span>
  );
}

type TileProps = {
  kind: "logo" | "cover" | "social" | "menu";
  title: string; sub: string;
  /** The picked photo or photos; a plus when there are none. */
  media: ReactNode;
  done: boolean; busy: boolean;
  multiple?: boolean; accept?: string;
  onFiles: (files: File[]) => void;
  /** Pressing a tile that holds photos opens their list instead of the picker. */
  onOpen?: (() => void) | undefined;
  /** The hidden file input, for a "Try again" elsewhere on the screen. */
  inputRef?: Ref<HTMLInputElement>;
};

export function PhotoTile({ kind, title, sub, media, done, busy, multiple = false, accept = "image/*", onFiles, onOpen, inputRef }: TileProps) {
  const own = useRef<HTMLInputElement | null>(null);
  return (
    <div className="relative min-w-0" data-tile={kind}
      data-help={kind === "logo" ? "tour.setup.send.logo" : kind === "cover" ? "tour.setup.send.cover" : kind === "social" ? "tour.setup.send.social" : "tour.setup.send.menu"}>
      <button type="button" onClick={() => (onOpen ? onOpen() : own.current?.click())}
        className="grid h-full w-full content-start gap-0.5 rounded-2xl bg-muted px-3 py-2.5 text-start transition-transform active:scale-[0.98]">
        <span className="flex h-24 items-center">{media ?? <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-xl bg-background"><Plus className="size-5" /></span>}</span>
        <span className="mt-1 text-[15px] font-semibold leading-tight" data-tile-title>{title}</span>
        <span className="text-[13px] leading-snug text-muted-foreground" data-tile-status>{sub}</span>
      </button>
      {(busy || done) && (
        <span aria-hidden="true" data-tile-badge={busy ? "busy" : "done"} className={cn("pointer-events-none absolute end-2 top-2 flex size-6 items-center justify-center rounded-full bg-background", done && !busy && "text-green-700")}>
          {busy ? <Loader2 className="size-4 motion-safe:animate-spin" /> : <CircleCheck className="size-5" />}
        </span>
      )}
      <input ref={(node) => { own.current = node; if (typeof inputRef === "function") inputRef(node); else if (inputRef) inputRef.current = node; }} type="file" accept={accept} multiple={multiple} className="hidden" tabIndex={-1} data-input={kind}
        onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ""; if (files.length) onFiles(files); }} />
    </div>
  );
}

/** A screenshot with no details in it was still read (for colours and voice); a menu page with no items was not clear. */
const stateOf = (item: PhotoItem, page: boolean) => (item.state !== "unusable" ? item.state : item.reason === "unrelated" ? "unrelated" : item.reason === "nothing" && !page ? "used" : "unusable");

/** Every picked photo of one kind: its status, a way to take it away, and one button to add more. */
export function PhotoList({ t, locale, title, page = false, items, open, onClose, onMore, onRemove }: {
  t: SendCopy; locale: Locale; title: string; page?: boolean; items: PhotoItem[]; open: boolean; onClose: () => void; onMore: () => void; onRemove: (id: string) => void;
}) {
  return (
    <Sheet open={open && items.length > 0} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto max-h-[85svh] w-full max-w-xl gap-0 rounded-t-2xl p-0">
        <div className="grid min-h-0 gap-3 overflow-y-auto p-4" data-photo-list>
          <div className="flex items-center justify-between gap-2">
            <SheetTitle className="text-lg font-semibold">{title}</SheetTitle>
            <Button type="button" variant="ghost" size="touch" onClick={onClose}>{t.sheet.close}</Button>
          </div>
          <ul className="grid">
            {items.map((item) => (
              <li key={item.id} className="flex min-h-14 items-center gap-3 border-b py-1.5" data-photo-state={item.state}>
                {item.url ? <img src={item.url} alt="" className="h-11 w-9 shrink-0 rounded-md bg-muted object-cover" /> : <span aria-hidden="true" className="h-11 w-9 shrink-0 rounded-md bg-muted" />}
                <span className="grid min-w-0 flex-1">
                  <span dir="auto" className="truncate text-start text-sm">{item.name}</span>
                  <span className={cn("text-xs text-muted-foreground", ["unusable", "unrelated"].includes(stateOf(item, page)) && "text-red-800")}>{t.sheet.state[stateOf(item, page)]}</span>
                </span>
                <button type="button" aria-label={t.sheet.remove} onClick={() => onRemove(item.id)} className="flex size-11 shrink-0 items-center justify-center rounded-[10px] text-muted-foreground">
                  <X aria-hidden="true" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <Button type="button" variant="secondary" size="touch" className="h-12 text-base" data-more onClick={onMore}><Plus aria-hidden="true" />{t.sheet.more}</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
