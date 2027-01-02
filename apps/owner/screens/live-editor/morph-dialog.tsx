// Owns the morph dialog: a native modal whose window flies from the tapped section's rect and back on close (port of the owner prototype's morphing dialog).
// Excludes editor content and saving; the parent passes the body, the origin rect (viewport px), and close intent. Motion styles: morph-dialog.css.
import { useEffect, useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { PreviewRect } from "./bridge-messages";
import { pick, type Locale } from "./copy";
import "./morph-dialog.css";

type Props = {
  open: boolean;
  origin: PreviewRect | null;
  title: ReactNode;
  locale: Locale;
  onRequestClose: () => void;
  onClosed: () => void;
  children: ReactNode;
  /** Its "?" (TourButton in ui.tsx). */
  tour?: ReactNode;
  surfaceStyle?: CSSProperties;
  dialogStyle?: CSSProperties;
};

type Parts = { dialog: HTMLDialogElement; surface: HTMLElement; overlay: HTMLElement; content: HTMLElement };

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const durationOf = (name: "--md-open" | "--md-close", fallback: number) => {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!value) return fallback;
  return value.endsWith("ms") ? parseFloat(value) : parseFloat(value) * 1000;
};

/** Measures the window at rest and writes the card's place as four numbers; the CSS transition does the rest. */
function place(parts: Parts, origin: PreviewRect) {
  const box = parts.surface.getBoundingClientRect();
  const sx = origin.width / box.width;
  const sy = origin.height / box.height;
  parts.surface.style.setProperty("--tx", `${origin.x - box.left}px`);
  parts.surface.style.setProperty("--ty", `${origin.y - box.top}px`);
  parts.surface.style.setProperty("--sx", String(sx));
  parts.surface.style.setProperty("--sy", String(sy));
}

/** Resolves when the window's transform transition lands, or after the duration if nothing moved. */
function whenLanded(surface: HTMLElement, ms: number, done: () => void) {
  let landed = false;
  const land = () => {
    if (landed) return;
    landed = true;
    window.clearTimeout(timer);
    surface.removeEventListener("transitionend", onEnd);
    done();
  };
  const onEnd = (event: TransitionEvent) => {
    if (event.target === surface && event.propertyName === "transform") land();
  };
  const timer = window.setTimeout(land, ms + 80);
  surface.addEventListener("transitionend", onEnd);
}

function clearMotion(parts: Parts) {
  parts.dialog.classList.remove("md-snap", "md-flying", "md-opening", "md-closing", "md-fade-in", "md-fade-out");
  for (const name of ["--tx", "--ty", "--sx", "--sy"]) parts.surface.style.removeProperty(name);
}

export function MorphDialog({ open, origin, title, locale, onRequestClose, onClosed, children, tour, surfaceStyle, dialogStyle }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const pressedOnBackdrop = useRef(false);
  const closeQueued = useRef(false);
  const callbacks = useRef({ onRequestClose, onClosed, origin });
  callbacks.current = { onRequestClose, onClosed, origin };

  function parts(): Parts | null {
    const dialog = dialogRef.current;
    const surface = surfaceRef.current;
    const overlay = overlayRef.current;
    const content = contentRef.current;
    return dialog && surface && overlay && content ? { dialog, surface, overlay, content } : null;
  }

  /** Runs the close: the window flies back onto the origin, or fades when there is no origin or motion is reduced. */
  function beginClose() {
    const p = parts();
    if (!p || !p.dialog.open || p.dialog.classList.contains("md-closing")) return;
    if (p.dialog.classList.contains("md-opening")) { closeQueued.current = true; return; }
    const origin = callbacks.current.origin;
    if (!origin || reducedMotion()) {
      if (!origin && !reducedMotion()) { p.dialog.close(); return; }
      p.dialog.classList.add("md-fade-out");
      window.setTimeout(() => p.dialog.close(), 180);
      return;
    }
    place(p, origin);
    p.dialog.classList.add("md-closing", "md-flying");
    whenLanded(p.surface, durationOf("--md-close", 300), () => p.dialog.close());
  }

  useLayoutEffect(() => {
    const p = parts();
    if (!p) return;
    if (open && !p.dialog.open) {
      p.dialog.showModal();
      p.surface.scrollTop = 0;
      const origin = callbacks.current.origin;
      if (!origin || reducedMotion()) {
        p.dialog.classList.add("md-fade-in");
        return;
      }
      place(p, origin); // measured at rest, before any transform
      p.dialog.classList.add("md-snap", "md-flying"); // the card's place, drawn with no transition
      void p.surface.offsetWidth;
      p.dialog.classList.remove("md-snap", "md-flying"); // now fly to the layout box
      p.dialog.classList.add("md-opening");
      whenLanded(p.surface, durationOf("--md-open", 380), () => {
        p.dialog.classList.remove("md-opening");
        if (closeQueued.current) {
          closeQueued.current = false;
          beginClose();
        }
      });
    } else if (!open && p.dialog.open) {
      beginClose();
    }
  }, [open]);

  useEffect(() => {
    const p = parts();
    if (!p) return;
    const handleClose = () => {
      clearMotion(p);
      closeQueued.current = false;
      callbacks.current.onClosed();
    };
    const handleCancel = (event: Event) => {
      // Escape runs the morph close instead of the native one.
      event.preventDefault();
      callbacks.current.onRequestClose();
    };
    p.dialog.addEventListener("close", handleClose);
    p.dialog.addEventListener("cancel", handleCancel);
    return () => {
      p.dialog.removeEventListener("close", handleClose);
      p.dialog.removeEventListener("cancel", handleCancel);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="md-dialog"
      style={dialogStyle}
      onPointerDown={(event) => { pressedOnBackdrop.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        if (event.target === event.currentTarget && pressedOnBackdrop.current) onRequestClose();
      }}
    >
      <div ref={overlayRef} aria-hidden="true" className="md-overlay" />
      <div ref={surfaceRef} data-part="surface" className="md-surface" style={surfaceStyle}>
        <div ref={contentRef} className="md-content flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
            <h2 id={titleId} className="min-w-0 flex-1 text-base font-semibold tracking-tight">{title}</h2>
            {tour}
            <Button type="button" variant="ghost" size="touch-icon" data-help="editor.close" onClick={onRequestClose} aria-label={pick(locale, "Close", "إغلاق")}>
              <X aria-hidden="true" />
            </Button>
          </div>
          {children}
        </div>
      </div>
    </dialog>
  );
}
