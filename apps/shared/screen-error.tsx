/**
 * What a person sees when part of an app crashes or its file cannot load, instead of a blank page. `ErrorBoundary` shows a
 * fallback and recovers when `resetKey` changes; `ScreenBoundary` is that with the plain words and a button that reloads;
 * `latePart` is for what loads by itself beside the screen. Nothing reloads by itself, and nothing wraps the children while they work.
 */
import { Component, lazy, Suspense, useCallback, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "./components/ui/button";
import { useLocale } from "./locale";

export class ErrorBoundary extends Component<{ resetKey?: string | undefined; fallback: ReactNode; children: ReactNode }, { failed: boolean; key: string | undefined }> {
  state = { failed: false, key: this.props.resetKey };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  static getDerivedStateFromProps(props: { resetKey?: string | undefined }, state: { key: string | undefined }) {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** A failed file stays failed until the page is loaded again. Offline, only the owner app's worker (pager-sw.js) can serve it. */
export function canReload() {
  return globalThis.navigator?.onLine !== false || Boolean(globalThis.navigator?.serviceWorker?.controller?.scriptURL.includes("pager-sw.js"));
}

const words = {
  en: { screen: "This screen couldn't open. Check your internet connection and try again.", menu: "This screen couldn't open. Check your internet connection and try again, or choose another screen from the menu.", orders: "This screen stopped working. Orders may be waiting: reload now to see them.", offline: "You're offline, so it can't load yet. Connect to the internet, then try again.", retry: "Try again", reload: "Reload" },
  ar: { screen: "تعذر فتح هذه الشاشة. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.", menu: "تعذر فتح هذه الشاشة. تحقق من اتصالك بالإنترنت وحاول مرة أخرى، أو اختر شاشة أخرى من القائمة.", orders: "توقفت هذه الشاشة عن العمل. قد تكون هناك طلبات في الانتظار: أعد التحميل الآن لتراها.", offline: "أنت غير متصل، لذلك لا يمكن تحميلها الآن. اتصل بالإنترنت ثم حاول مرة أخرى.", retry: "حاول مرة أخرى", reload: "إعادة التحميل" },
};

/** `menu`: the app menu is still on screen. `ordersWaiting`: an order screen, so say that orders may be waiting. */
export function ScreenError({ menu, ordersWaiting }: { menu?: boolean | undefined; ordersWaiting?: boolean | undefined }) {
  const t = words[useLocale()];
  const [offline, setOffline] = useState(false);
  const retry = () => { if (canReload()) window.location.reload(); else setOffline(true); };
  return (
    <div className="grid justify-items-start gap-3 p-4" role="alert" data-testid="screen-error">
      <p className="text-sm text-destructive">{ordersWaiting ? t.orders : menu ? t.menu : t.screen}</p>
      {offline && <p className="text-sm text-muted-foreground">{t.offline}</p>}
      <Button type="button" variant="outline" size="touch" onClick={retry}><RefreshCw aria-hidden="true" />{ordersWaiting ? t.reload : t.retry}</Button>
    </div>
  );
}

export function ScreenBoundary({ resetKey, menu, ordersWaiting, children }: { resetKey?: string; menu?: boolean; ordersWaiting?: boolean; children: ReactNode }) {
  return <ErrorBoundary resetKey={resetKey} fallback={<ScreenError menu={menu} ordersWaiting={ordersWaiting} />}>{children}</ErrorBoundary>;
}

/** Offline, the file may simply not be on the phone yet: nothing is said, and it is asked for again with the connection. */
function PartFailed({ again }: { again: () => void }) {
  const [offline] = useState(() => globalThis.navigator?.onLine === false);
  useEffect(() => {
    if (!offline) return;
    if (navigator.onLine) { again(); return; }
    window.addEventListener("online", again, { once: true });
    return () => window.removeEventListener("online", again);
  }, [offline, again]);
  return offline ? null : <ScreenError ordersWaiting />;
}

/** A part nobody asked for that loads after the page, about orders (those being made, those that rang no phone, the ring).
 * Online, a failure says orders may be waiting, as an order screen does; see PartFailed for offline. */
export function latePart<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  // one lazy part for every place and visit, replaced only after it failed offline
  let current = { Part: lazy(load), tries: 0 };
  return function LatePart(props: P) {
    const [shown, setShown] = useState(() => current);
    const { Part, tries } = shown;
    const again = useCallback(() => {
      if (current.tries === tries) current = { Part: lazy(load), tries: tries + 1 };
      setShown(current);
    }, [tries]);
    return (
      <ErrorBoundary resetKey={String(tries)} fallback={<PartFailed again={again} />}>
        <Suspense fallback={null}><Part {...(props as P & Record<string, never>)} /></Suspense>
      </ErrorBoundary>
    );
  };
}
