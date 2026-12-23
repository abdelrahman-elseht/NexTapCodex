// Owns what the Home screen shows about setup: the wizard opens itself for a page that is neither finished nor published,
// a "finish setting up" card for a published page that never finished it, and the "get your page ready" checklist
// (menu, hours, Wi-Fi, QR) that ticks from saved data and can be hidden. Excludes the wizard (onboarding-screen.tsx).
import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Check, ChevronRight, Circle } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { ownerGet } from "@/apps/owner/api";
import { Frame, pathFor } from "@/apps/owner/ui";
import { getProgress } from "./api";
import { copyFor, type OnboardingCopy } from "./copy";
import type { Locale, Progress } from "./types";

export type ChecklistItem = { id: "menu" | "hours" | "wifi" | "qr"; route: string; done: boolean };
const hiddenKey = (pageId: string) => `nextap.owner.setup-checklist-hidden.${pageId}`;
export const qrSeenKey = (pageId: string) => `nextap.owner.qr-opened.${pageId}`;

/** The wizard opens by itself only while the page is neither finished nor live (existing pages are never forced into it). */
export const wizardIsDue = (progress: Progress | null): boolean => Boolean(progress && progress.completedAt === null && !progress.published);
export const resumeCardIsDue = (progress: Progress | null): boolean => Boolean(progress && progress.completedAt === null && progress.published && progress.step !== "welcome");

export function Checklist({ t, items, hrefs, onHide, onQr }: { t: OnboardingCopy; items: ChecklistItem[]; hrefs: Record<string, string>; onHide: () => void; onQr: () => void }) {
  const done = items.filter((item) => item.done).length;
  return (
    <Frame title={t.home.checklistTitle} action={<button type="button" onClick={onHide} className="min-h-11 px-2 text-sm text-muted-foreground">{t.home.hide}</button>}>
      <p className="mb-1 text-xs text-muted-foreground" data-testid="setup-progress">{t.home.progress(done, items.length)}</p>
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
    </Frame>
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

export function OnboardingHome({ businessId, pageId, locale }: { businessId: string; pageId: string; locale: Locale }) {
  const t = copyFor(locale);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [hidden, setHidden] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(hiddenKey(pageId)) === "1");
  const [qrOpened, setQrOpened] = useState(false);
  useEffect(() => {
    let current = true;
    void readSetup(businessId, pageId).then((value) => { if (current) setSaved(value); });
    return () => { current = false; };
  }, [businessId, pageId]);
  if (!saved) return null;
  if (wizardIsDue(saved.progress)) return <Navigate to={pathFor(businessId, pageId, "setup")} replace />;
  const items = saved.items.map((item) => (item.id === "qr" && qrOpened ? { ...item, done: true } : item));
  const hrefs = Object.fromEntries(items.map((item) => [item.id, pathFor(businessId, pageId, item.route)]));
  return (
    <div className="mb-4 grid gap-4">
      {resumeCardIsDue(saved.progress) && (
        <Frame title={t.home.resumeTitle} action={<Button nativeButton={false} size="touch" render={<Link to={pathFor(businessId, pageId, "setup")} />}>{t.home.resume}</Button>}>
          <span className="sr-only">{t.home.resumeTitle}</span>
        </Frame>
      )}
      {!hidden && items.length > 0 && (
        <Checklist t={t} items={items} hrefs={hrefs} onHide={() => { localStorage.setItem(hiddenKey(pageId), "1"); setHidden(true); }}
          onQr={() => { localStorage.setItem(qrSeenKey(pageId), "1"); setQrOpened(true); }} />
      )}
    </div>
  );
}
