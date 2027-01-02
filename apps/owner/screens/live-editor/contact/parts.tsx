// Owns what the four contact screens share: the screen's frame (Back, title, scrolling body, bottom), the icon of a kind,
// an entry's title and line, and the switch row. Excludes the screens themselves and saving (use-contact-save.ts).
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { UNSAFE_NavigationContext } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { contactIconSvg } from "@/workers/phase1-foundation/src/domain/profile-contact-icons";
import { kindName, type ContactEntry, type ContactKind } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import { hearHistoryFirst } from "../../../history-first";
import { guardLeaving } from "../../../leave-guard";
import { pick, type Locale } from "../copy";
import { Switch } from "../editors/controls";
import { LeaveQuestion, useCloseWarning } from "../leave-ask";

export function Screen({ locale, title, onBack, testId, footer, children, help, tour }: { locale: Locale; title: string; onBack: () => void; testId: string; footer: ReactNode; children: ReactNode; help?: string; /** Its "?" (TourButton in ui.tsx). */ tour?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [title]);
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid={testId} data-help={help}>
      <header className="flex shrink-0 items-center gap-1 px-3 pt-2">
        <Button type="button" variant="ghost" size="touch-icon" data-help="part.back" aria-label={pick(locale, "Back", "رجوع")} onClick={onBack}>
          <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        <h1 ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-lg font-semibold tracking-tight outline-none">{title}</h1>
        {tour}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid w-full max-w-[430px] grid-cols-1 gap-3 px-4 py-3">{children}</div>
      </div>
      {footer}
    </div>
  );
}

/** The one main button of a screen, above the Publish bar or in its place. */
export function MainButton({ children }: { children: ReactNode }) {
  return <div className="shrink-0 border-t bg-background px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"><div className="mx-auto grid w-full max-w-[430px] gap-2">{children}</div></div>;
}

// The three marks with files of their own, painted in the text's colour.
const FILES: Partial<Record<ContactKind, string>> = {
  whatsapp: "/profile-assets/site/assets/icon-whatsapp.svg",
  "vodafone-cash": "/profile-assets/site/assets/icon-vodafone.svg",
  instapay: "/profile-assets/site/assets/icon-instapay.svg",
};

export function KindIcon({ kind }: { kind: ContactKind }) {
  const file = FILES[kind];
  if (file) {
    const mask = `url(${file}) center / contain no-repeat`;
    return <span aria-hidden="true" className="block size-6 bg-current" style={{ mask, WebkitMask: mask }} />;
  }
  return <span aria-hidden="true" className="block size-6 [&>svg]:size-6" dangerouslySetInnerHTML={{ __html: contactIconSvg(kind) }} />;
}

const PHONES: ReadonlySet<ContactKind> = new Set(["mobile", "landline", "whatsapp", "sms"]);

/** "Delivery" for a named phone, "Instagram · Branch 2" for anything else named, else the kind. */
export function entryTitle(entry: ContactEntry, locale: Locale): string {
  const own = entry.name?.trim();
  if (!own) return kindName(entry.kind, locale);
  return PHONES.has(entry.kind) && entry.kind !== "whatsapp" ? own : `${kindName(entry.kind, locale)} · ${own}`;
}

/** The value in few words: an account name, or the link without its "https://". */
export const entryLine = (entry: ContactEntry): string => entry.handle?.trim() || entry.value.replace(/^https?:\/\/(?:www\.)?/i, "").replace(/\/$/, "");

export function EntryRow({ locale, entry, line, mark, onPress }: { locale: Locale; entry: ContactEntry; line?: string; mark?: string | undefined; onPress: () => void }) {
  return (
    <li>
      <button type="button" data-help="list.row" onClick={onPress} className="flex min-h-[4.25rem] w-full items-center gap-3 py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted">
        <span className="grid size-12 shrink-0 place-content-center rounded-xl bg-muted"><KindIcon kind={entry.kind} /></span>
        <span className="grid min-w-0 flex-1">
          <span className="flex items-baseline gap-2"><bdi className="truncate font-semibold">{entryTitle(entry, locale)}</bdi>{mark && <span className="shrink-0 text-xs text-muted-foreground">{mark}</span>}</span>
          {/* its own direction, so a long link is cut at its end in Arabic too */}
          <span dir="auto" className="truncate text-sm text-muted-foreground rtl:text-right">{line ?? entryLine(entry)}</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
      </button>
    </li>
  );
}

export function SwitchLine({ label, checked, onChange, disabled, note, help }: { label: string; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean; note?: string | undefined; help?: string }) {
  return (
    <div data-help={help} className="flex min-h-14 items-center justify-between gap-3 py-1">
      <span className="grid"><span className="font-medium">{label}</span>{note && <span className="text-sm text-muted-foreground">{note}</span>}</span>
      <span className={disabled ? "pointer-events-none opacity-40" : ""} aria-disabled={disabled}><Switch label={label} checked={checked} onCheckedChange={(next) => { if (!disabled) onChange(next); }} /></span>
    </div>
  );
}

/** Asks "Leave without saving?" before typed changes are lost: on this screen's own ways out and on Back or a reload. */
export function useLeaveGuard(locale: Locale, unsaved: () => boolean) {
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const latest = useRef(unsaved);
  latest.current = unsaved;
  const navigator = useContext(UNSAFE_NavigationContext)?.navigator;
  useEffect(() => navigator && guardLeaving({ navigator, win: window, hearHistory: hearHistoryFirst,
    unsaved: () => latest.current(), ask: (go) => setAsking(() => go) }), [navigator]);
  useCloseWarning(() => latest.current());
  return {
    /** Runs `go` now, or after the owner agrees to lose what was typed. */
    leave: (go: () => void) => { if (latest.current()) setAsking(() => go); else go(); },
    question: asking && <LeaveQuestion locale={locale} onStay={() => setAsking(null)} onLeave={() => { const go = asking; setAsking(null); latest.current = () => false; go(); }} />,
  };
}
