// Owns the same-origin preview iframe: bridge message intake and scroll-preserving reload.
// Excludes what the messages mean for the page (the screen decides) and the preview markup, which the Worker renders.
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { parseBridgeMessage, type BridgeMessage, type PreviewPanel } from "./bridge-messages";

export type PreviewHandle = {
  /** Reloads the draft preview and restores the scroll position after it loads. */
  reload: () => void;
  /** The panel the preview last reported as active (home, catalog or cart). */
  panel: () => PreviewPanel | null;
};

type Props = {
  src: string;
  title: string;
  interactive: boolean;
  onMessage: (message: BridgeMessage) => void;
};

export const PreviewFrame = forwardRef<PreviewHandle, Props>(function PreviewFrame(
  { src, title, interactive, onMessage },
  ref,
) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const pendingScrollRef = useRef<number | null>(null);
  const panelRef = useRef<PreviewPanel | null>(null);
  const restorePanelRef = useRef<PreviewPanel | null>(null);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  useEffect(() => {
    function handle(event: MessageEvent) {
      const frame = frameRef.current;
      if (event.origin !== window.location.origin || !frame || event.source !== frame.contentWindow) return;
      const message = parseBridgeMessage(event.data);
      if (!message) return;
      if (message.type === "nextap-editor:ready") {
        // A reload resets the preview to home; the panel that was open before the reload is posted back once it is ready.
        const restore = restorePanelRef.current;
        restorePanelRef.current = null;
        if (restore && restore !== message.panel) frame.contentWindow?.postMessage({ type: "nextap-editor:panel", panel: restore }, window.location.origin);
        panelRef.current = restore ?? message.panel;
      }
      onMessageRef.current(message);
    }
    window.addEventListener("message", handle);
    return () => window.removeEventListener("message", handle);
  }, []);

  useImperativeHandle(ref, () => ({
    reload() {
      const win = frameRef.current?.contentWindow;
      if (!win) return;
      pendingScrollRef.current = win.scrollY;
      restorePanelRef.current = panelRef.current;
      win.location.reload();
    },
    panel() {
      return panelRef.current;
    },
  }), []);

  function handleLoad() {
    const scroll = pendingScrollRef.current;
    if (scroll === null) return;
    pendingScrollRef.current = null;
    frameRef.current?.contentWindow?.scrollTo({ left: 0, top: scroll, behavior: "instant" });
  }

  return (
    <iframe
      ref={frameRef}
      src={src}
      title={title}
      onLoad={handleLoad}
      data-testid="live-editor-preview"
      className={interactive ? "block h-full w-full bg-background" : "pointer-events-none block h-full w-full bg-background"}
    />
  );
});
