// Owns what the Home screen shows about setup: the new café setup (../setup) opens itself for a page that is neither
// begun nor published, its "finish setting up" card for someone part way through it or through the setup used before it,
// and the "get your page ready" checklist (menu, hours, Wi-Fi, QR) that ticks from saved data and can be hidden.
import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Check, ChevronRight, Circle } from "lucide-react";
import { ownerGet } from "@/apps/owner/api";
import { mayUse, type Access } from "@/apps/owner/destinations";
import { pathFor } from "@/apps/owner/ui";
import { begunBefore, positionFromOld } from "../setup/from-old";
import { SetupCard } from "../setup/home-card";
import { getProgress } from "./api";
import { copyFor, type OnboardingCopy } from "./copy";
import type { Locale, Progress } from "./types";

export type ChecklistItem = { id: "menu" | "hours" | "wifi" | "qr"; route: string; done: boolean };
const hiddenKey = (pageId: string) => `nextap.owner.setup-checklist-hidden.${pageId}`;
export const qrSeenKey = (pageId: string) => `nextap.owner.qr-opened.${pageId}`;

/** Setup opens by itself only for a page that is not live, not finished and not yet begun in it: one part way through the old
 *  setup included, as before the switch. A live page is never forced into it. */
export const setupOpensItself = (progress: Progress | null): boolean => Boolean(progress && progress.completedAt === null && !progress.published && !progress.resume.setup);
/** The card: someone part way through setup, or a live page whose earlier setup was begun and never finished. */
export const setupCardIsDue = (progress: Progress | null): boolean => Boolean(progress && progress.completedAt === null && (progress.resume.setup || (progress.published && begunBefore(progress))));

/** One line with the count, opened by a press, so it stays quiet beside the rest of Home. */
export function Checklist({ t, items, hrefs, onHide, onQr }: { t: OnboardingCopy; items: ChecklistItem[]; hrefs: Record<string, string>; onHide: () => void; onQr: () => void }) {
  const done = items.filter((item) => item.done).length;
  return (
    <details className="group rounded-xl border px-4">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 font-medium">{t.home.checklistTitle}</span>
        <span className="ms-auto shrink-0 text-muted-foreground" data-testid="setup-progress">{t.home.progress(done, items.length)}</span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-open:rotate-90 rtl:rotate-180 rtl:group-open:rotate-90" />
      </summary>
      <ul className="grid">
        {items.map((item) => (
          <li key={item.id}>
            <Link to={hrefs[item.id]!} onClick={item.id === "qr" ? onQr : undefined} data-done={item.done} className="flex min-h-12 items-center gap-3 border-b text-base">
              {item.done ? <Check aria-hidden="true" className="size-5 text-foreground" /> : <Circle aria-hidden="true" className="size-5 text-muted-foreground" />}
              <span className={item.done ? "text-muted-foreground line-through" : ""}>{t.home.items[item.id]}</span>
              <ChevronRight aria-hidden="true" className="ms-auto size-4 text-muted-foreground rtl:rotate-180" />
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex justify-end"><button type="button" onClick={onHide} className="min-h-11 px-2 text-sm text-muted-foreground">{t.home.hide}</button></div>
    </details>
  );
}

type Saved = { progress: Progress | null; items: ChecklistItem[] };

async function readSetup(businessId: string, pageId: string): Promise<Saved> {
  const [progress, catalog, draft, wifi] = await Promise.all([
    getProgress(businessId, pageId).catch(() => null),
    ownerGet<{ products?: unknown[] }>(businessId, pageId, "/catalog").catch(() => undefined),
    ownerGet<{ sections?: Array<{ kind?: string; content?: { openingHours?: unknown[]; openingWeek?: unknown } }> }>(businessId, pageId, "/draft").catch(() => null),
    ownerGet<{ ssid?: string; entitled?: boolean }>(businessId, pageId, "/wifi-network").catch(() => null),
  ]);
  const profile = draft?.sections?.find((section) => section.kind === "profile-view")?.content;
  const qrSeen = typeof localStorage !== "undefined" && localStorage.getItem(qrSeenKey(pageId)) === "1";
  return {
    progress,
    items: [
      ...(catalog !== undefined ? [{ id: "menu" as const, route: "catalog", done: Boolean(catalog?.products?.length) }] : []),
      { id: "hours", route: "pages", done: Boolean(profile?.openingHours?.length || profile?.openingWeek) },
      ...(wifi?.entitled !== false ? [{ id: "wifi" as const, route: "wifi", done: Boolean(wifi?.ssid) }] : []),
      { id: "qr", route: "share", done: qrSeen },
    ],
  };
}

/** `onSetupCard` says whether the card is on screen, so Home can leave its own publish button to it. */
export function OnboardingHome({ businessId, pageId, locale, access = null, onSetupCard }: { businessId: string; pageId: string; locale: Locale; access?: Access; onSetupCard?: (shown: boolean) => void }) {
  const t = copyFor(locale);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [hidden, setHidden] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(hiddenKey(pageId)) === "1");
  const [qrOpened, setQrOpened] = useState(false);
  useEffect(() => {
    let current = true;
    void readSetup(businessId, pageId).then((value) => { if (current) setSaved(value); });
    return () => { current = false; };
  }, [businessId, pageId]);
  const card = Boolean(saved && setupCardIsDue(saved.progress));
  useEffect(() => { onSetupCard?.(card); }, [card, onSetupCard]);
  if (!saved) return null;
  if (setupOpensItself(saved.progress)) return <Navigate to={pathFor(businessId, pageId, "setup")} replace />;
  const items = saved.items.filter((item) => mayUse(item.route, access)).map((item) => (item.id === "qr" && qrOpened ? { ...item, done: true } : item));
  const hrefs = Object.fromEntries(items.map((item) => [item.id, pathFor(businessId, pageId, item.route)]));
  return (
    <div className="mb-4 grid gap-4">
      {card && <SetupCard businessId={businessId} pageId={pageId} locale={locale} position={saved.progress!.resume.setup ?? positionFromOld(saved.progress!)!} />}
      {!hidden && items.length > 0 && (
        <Checklist t={t} items={items} hrefs={hrefs} onHide={() => { localStorage.setItem(hiddenKey(pageId), "1"); setHidden(true); }}
          onQr={() => { localStorage.setItem(qrSeenKey(pageId), "1"); setQrOpened(true); }} />
      )}
    </div>
  );
}
