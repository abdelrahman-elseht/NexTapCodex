// Owns registering the owner app's service worker (public/pager-sw.js) on every open of a built app, and the "new version"
// banner. Pager subscription stays in pager-devices.ts; both use the same worker and scope, so pushes keep working.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";

export const OWNER_SW_URL = "/pager-sw.js";
export const OWNER_SW_SCOPE = "/owner/";
export const UPDATE_MESSAGE = "nextap-owner-app-update";
/** Seconds after the page has loaded before the worker is registered, so its downloads never compete with the first screen. */
const REGISTER_DELAY_MS = 3_000;
/** Looks for a new version when the app comes back to the screen, at most this often (one small request for pager-sw.js). */
const CHECK_EVERY_MS = 30 * 60 * 1000;

type Container = Pick<ServiceWorkerContainer, "register" | "controller" | "addEventListener">;
export type UpdateHooks = { onUpdateReady: () => void; now?: () => number };
export type OwnerAppUpdates = { applyUpdate: () => void; stop: () => void };

/** Registers the worker and reports a waiting new version. A new version waits until applyUpdate (the banner's button),
 * which reloads once it has taken over; an open app is never switched to new code on its own. */
export function watchOwnerAppUpdates(container: Container, doc: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">,
  reload: () => void, hooks: UpdateHooks): Promise<OwnerAppUpdates> {
  const now = hooks.now ?? Date.now;
  let waiting: ServiceWorker | null = null;
  let requested = false;
  let stopped = false;
  let lastCheck = now();
  // Only our own worker running the page means an older version is open. A guest page's worker (/sw.js, scope /) can run
  // this page before ours first installs on the same host; ours taking over then is a first install, not an update (job 7).
  const ours = (worker: ServiceWorker | null) => {
    try { return Boolean(worker) && new URL(worker!.scriptURL, "https://x").pathname === OWNER_SW_URL; } catch { return false; }
  };
  let ranOurs = ours(container.controller);
  const ready = (worker: ServiceWorker) => { if (stopped || !ours(container.controller)) return; waiting = worker; hooks.onUpdateReady(); };
  const track = (worker: ServiceWorker | null) => {
    if (!worker) return;
    if (worker.state === "installed") { ready(worker); return; }
    worker.addEventListener("statechange", () => { if (worker.state === "installed") ready(worker); });
  };
  container.addEventListener("controllerchange", () => {
    if (stopped) return;
    // Our own Update tap: load the new version. Another tab's tap: this tab still runs old code, so offer the reload.
    // Our worker replacing a guest page's worker (or none) is its first install: nothing old is running.
    const wasOurs = ranOurs;
    ranOurs = ours(container.controller);
    if (requested) reload(); else if (wasOurs) hooks.onUpdateReady();
  });
  return container.register(OWNER_SW_URL, { scope: OWNER_SW_SCOPE }).then((registration) => {
    track(registration.waiting);
    track(registration.installing);
    registration.addEventListener("updatefound", () => track(registration.installing));
    const check = () => {
      if (stopped || doc.visibilityState !== "visible" || now() - lastCheck < CHECK_EVERY_MS) return;
      lastCheck = now();
      registration.update().catch(() => undefined);
    };
    doc.addEventListener("visibilitychange", check);
    const timer = setInterval(check, CHECK_EVERY_MS);
    return {
      applyUpdate: () => {
        requested = true;
        const worker = waiting ?? registration.waiting;
        if (worker) worker.postMessage({ type: UPDATE_MESSAGE }); else reload();
      },
      stop: () => { stopped = true; clearInterval(timer); doc.removeEventListener("visibilitychange", check); },
    };
  });
}

const words = {
  en: { text: "A new version of NexTap is ready.", button: "Update", later: "Later" },
  ar: { text: "نسخة جديدة من NexTap جاهزة.", button: "تحديث", later: "لاحقًا" },
};

/** Sits at the bottom, never over the header's menu button; its Later button hides it (it covered the guest cart in tests). On phones it stays above the round quick-actions button
 * (bottom 1rem, 3.5rem tall, shown below md); from md up that button is hidden, so the bar sits at the bottom edge. */
export const UPDATE_BAR_CLASS = "fixed inset-x-3 bottom-[calc(var(--nx-bar,env(safe-area-inset-bottom))+0.75rem)] z-50 mx-auto flex max-w-md items-center gap-3 rounded-lg border bg-background p-3 text-sm shadow-lg md:bottom-[calc(0.75rem+env(safe-area-inset-bottom))]";

export function AppUpdateBanner({ locale }: { locale: "en" | "ar" }) {
  const [updates, setUpdates] = useState<OwnerAppUpdates | null>(null);
  const [ready, setReady] = useState(false);
  // Later hides the bar until the app opens again, so it never stays over the cart or other bottom controls.
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    // `vite dev` has no hashed files, so the worker is registered only by "Connect this device" there, as before.
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    let active: OwnerAppUpdates | null = null;
    let cancelled = false;
    const start = () => {
      watchOwnerAppUpdates(navigator.serviceWorker, document, () => window.location.reload(), { onUpdateReady: () => setReady(true) })
        .then((value) => { if (cancelled) value.stop(); else { active = value; setUpdates(value); } })
        .catch(() => undefined);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => { timer = setTimeout(start, REGISTER_DELAY_MS); };
    if (document.readyState === "complete") later(); else window.addEventListener("load", later, { once: true });
    // A lazy screen whose file is gone (an update while this app was open): offer the reload instead of a broken screen.
    // Offline, a file that could not load says nothing about a new version.
    const onPreloadError = () => { if (navigator.onLine !== false) setReady(true); };
    window.addEventListener("vite:preloadError", onPreloadError);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener("load", later);
      window.removeEventListener("vite:preloadError", onPreloadError);
      active?.stop();
    };
  }, []);
  if (!ready || dismissed) return null;
  return <UpdateBar locale={locale} onLater={() => setDismissed(true)} onUpdate={() => (updates ? updates.applyUpdate() : window.location.reload())} />;
}

/** The bar itself: the message, Later (hides it until the app opens again) and Update. */
export function UpdateBar({ locale, onLater, onUpdate }: { locale: "en" | "ar"; onLater: () => void; onUpdate: () => void }) {
  const t = words[locale];
  return (
    <div role="status" data-testid="owner-app-update" className={UPDATE_BAR_CLASS}>
      <span className="flex-1">{t.text}</span>
      <Button size="sm" variant="ghost" onClick={onLater}>{t.later}</Button>
      <Button size="sm" onClick={onUpdate}>{t.button}</Button>
    </div>
  );
}
