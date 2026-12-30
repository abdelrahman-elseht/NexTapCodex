// Owns one same-origin preview iframe: bridge message intake, scroll-preserving reload, and its load signal.
// Excludes what the messages mean for the page (the screen decides) and the preview markup, which the Worker renders.
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { parseBridgeMessage, type BridgeMessage, type PreviewCommand, type PreviewPanel } from "./bridge-messages";

export type PreviewHandle = {
  /** Reloads the draft preview and restores the scroll position after it loads. */
  reload: () => void;
  /** The panel the preview last reported as active (home, catalog or cart). */
  panel: () => PreviewPanel | null;
  /** Tells the preview's bridge something; dropped while the frame is loading. */
  post: (command: PreviewCommand) => void;
};

type Props = {
  src: string;
  title: string;
  onMessage: (message: BridgeMessage) => void;
  /** Called after every load of the frame, the first one and each reload, with the loaded document. */
  onLoaded?: (doc: Document | null) => void;
  /** A hidden frame stays laid out at full size (so switching to it is instant) but takes no input and is not read out. */
  hidden?: boolean;
  testId?: string;
};

export const PreviewFrame = forwardRef<PreviewHandle, Props>(function PreviewFrame(
  { src, title, onMessage, onLoaded, hidden = false, testId = "live-editor-preview" },
  ref,
) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const pendingScrollRef = useRef<number | null>(null);
  const panelRef = useRef<PreviewPanel | null>(null);
  const restorePanelRef = useRef<PreviewPanel | null>(null);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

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
      if (message.type === "nextap-editor:panel") panelRef.current = message.panel;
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
    post(command) {
      frameRef.current?.contentWindow?.postMessage(command, window.location.origin);
    },
  }), []);

  function handleLoad() {
    const doc = frameRef.current?.contentDocument;
    if (doc && !doc.querySelector("style[data-owner-preview-scrollbar]")) {
      const style = doc.createElement("style");
      style.setAttribute("data-owner-preview-scrollbar", "");
      style.textContent = "html{scrollbar-width:none}html::-webkit-scrollbar{display:none}";
      (doc.head || doc.documentElement).appendChild(style);
    }
    onLoadedRef.current?.(doc ?? null);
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
      frameBorder="0"
      data-testid={testId}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      className={`absolute inset-0 block h-full w-full bg-background ${hidden ? "invisible pointer-events-none" : ""}`}
      style={{ border: 0, width: "100%", height: "100%" }}
    />
  );
});
