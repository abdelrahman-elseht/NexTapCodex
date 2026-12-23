// Owns the owner photo crop interaction and normalized source rectangle.
import { useEffect, useRef, useState } from "react";
import { PHOTO_SLOT_PIXELS, type PhotoSlot } from "@/apps/owner/media-upload";
import { Button } from "@/apps/shared/components/ui/button";
import { pick, type Locale } from "../copy";

export type CropRect = { x: number; y: number; w: number; h: number };
export type ImagePlacement = { width: number; height: number; left: number; top: number };
type Point = { x: number; y: number };

export function cropRectangle(sourceWidth: number, sourceHeight: number, aspect: number, zoom: number, panX: number, panY: number): CropRect {
  const baseW = sourceWidth / sourceHeight > aspect ? sourceHeight * aspect : sourceWidth;
  const baseH = sourceWidth / sourceHeight > aspect ? sourceHeight : sourceWidth / aspect;
  const w = baseW / zoom / sourceWidth;
  const h = baseH / zoom / sourceHeight;
  return {
    x: Math.max(0, Math.min(1 - w, (1 - w) / 2 + panX * (1 - w) / 2)),
    y: Math.max(0, Math.min(1 - h, (1 - h) / 2 + panY * (1 - h) / 2)), w, h,
  };
}

export function imagePlacement(rect: CropRect, frameWidth: number, frameHeight: number): ImagePlacement {
  const clean = (value: number) => {
    const rounded = Math.round(value * 10_000) / 10_000;
    return Object.is(rounded, -0) ? 0 : rounded;
  };
  const width = clean(frameWidth / rect.w);
  const height = clean(frameHeight / rect.h);
  return { width, height, left: clean(-rect.x * width), top: clean(-rect.y * height) };
}

export function clampDrag(rect: CropRect, dx: number, dy: number, frameWidth: number, frameHeight: number): CropRect {
  const x = Math.max(0, Math.min(1 - rect.w, rect.x - dx * rect.w / frameWidth));
  const y = Math.max(0, Math.min(1 - rect.h, rect.y - dy * rect.h / frameHeight));
  return { ...rect, x, y };
}

export function pinchZoom(rect: CropRect, factor: number, centerX: number, centerY: number, minWidth: number, minHeight: number): CropRect {
  const w = Math.min(minWidth, Math.max(Number.EPSILON, rect.w / factor));
  const h = Math.min(minHeight, Math.max(Number.EPSILON, rect.h / factor));
  const x = rect.x + (rect.w - w) * centerX;
  const y = rect.y + (rect.h - h) * centerY;
  return { x: Math.max(0, Math.min(1 - w, x)), y: Math.max(0, Math.min(1 - h, y)), w, h };
}

/** The pan (-1..1 each way) that centres a zoom-1 crop on a point of the source, as near as the source edges allow. */
export function panToward(rect: CropRect, center: { x: number; y: number }): { x: number; y: number } {
  const axis = (size: number, point: number) => size >= 1 ? 0 : Math.max(-1, Math.min(1, (2 * point - 1) / (1 - size)));
  return { x: axis(rect.w, center.x), y: axis(rect.h, center.y) };
}

export function PhotoCropScreen({ file, slot, locale, title, hint, initialCenter, onCancel, onConfirm }: {
  file: File;
  slot: PhotoSlot;
  locale: Locale;
  /** Heading for a second crop of the same file (the product's item window). */
  title?: string;
  hint?: string;
  /** Source point (0..1) the frame starts centred on, such as the centre of the product card crop. */
  initialCenter?: { x: number; y: number };
  onCancel: () => void;
  onConfirm: (rect: CropRect) => void;
}) {
  const dims = PHOTO_SLOT_PIXELS[slot];
  const aspect = dims.width / dims.height;
  const [url, setUrl] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef(new Map<number, Point>());
  const pinchDistance = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  useEffect(() => {
    if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }, []);

  const startedCentred = useRef(false);
  useEffect(() => {
    if (!initialCenter || !size.width || startedCentred.current) return;
    startedCentred.current = true;
    setPan(panToward(cropRectangle(size.width, size.height, aspect, 1, 0, 0), initialCenter));
  }, [initialCenter, size.width, size.height, aspect]);

  const rect = size.width ? cropRectangle(size.width, size.height, aspect, zoom, pan.x, pan.y) : null;
  function setZoomAround(factor: number, cx = 0.5, cy = 0.5) {
    if (!size.width) return;
    const min = cropRectangle(size.width, size.height, aspect, 1, 0, 0);
    const current = cropRectangle(size.width, size.height, aspect, zoom, pan.x, pan.y);
    const next = pinchZoom(current, factor, cx, cy, min.w, min.h);
    const nextZoom = min.w / next.w;
    setZoom(Math.min(5, nextZoom));
    setPan({
      x: next.w === min.w ? 0 : (2 * (next.x + next.w / 2) - 1) / (1 - next.w / min.w),
      y: next.h === min.h ? 0 : (2 * (next.y + next.h / 2) - 1) / (1 - next.h / min.h),
    });
  }
  function key(event: React.KeyboardEvent) {
    if (event.key.startsWith("Arrow") && rect) {
      event.preventDefault();
      const step = 12;
      setPan((p) => ({
        x: p.x + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0) / (150 * zoom),
        y: p.y + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0) / (150 * zoom),
      }));
    } else if (event.key === "+" || event.key === "=") setZoomAround(1.1);
    else if (event.key === "-") setZoomAround(1 / 1.1);
  }

  // The owner editor is a native modal <dialog> (morph-dialog.tsx), which sits in the browser's top layer. A z-index
  // cannot beat it, so the crop is a native modal too: opened later, it stacks above the editor. Escape ("cancel") closes only the crop.
  return <dialog
    ref={dialogRef}
    aria-label={title ?? pick(locale, "Crop photo", "اقتصاص الصورة")}
    onKeyDown={key}
    onCancel={(event) => { event.preventDefault(); onCancel(); }}
    className="m-auto grid w-full max-w-lg gap-4 rounded-xl bg-background p-4 text-foreground shadow-xl backdrop:bg-black/70"
  >
      <h2 className="text-lg font-semibold">{title ?? pick(locale, "Crop photo", "اقتصاص الصورة")}</h2>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      <div className="relative mx-auto w-full max-w-md touch-none overflow-hidden bg-black" style={{ aspectRatio: `${dims.width}/${dims.height}` }}
        onWheel={(event) => { event.preventDefault(); setZoomAround(event.deltaY < 0 ? 1.08 : 1 / 1.08); }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (drag.current.size === 2) {
            const [first, second] = [...drag.current.values()];
            if (first && second) pinchDistance.current = Math.hypot(first.x - second.x, first.y - second.y);
          }
        }}
        onPointerMove={(event) => {
          const previous = drag.current.get(event.pointerId);
          if (!previous || !rect) return;
          const nextPoint = { x: event.clientX, y: event.clientY };
          drag.current.set(event.pointerId, nextPoint);
          if (drag.current.size >= 2) {
            const [first, second] = [...drag.current.values()];
            if (!first || !second) return;
            const distance = Math.hypot(first.x - second.x, first.y - second.y);
            if (pinchDistance.current && distance) {
              const bounds = event.currentTarget.getBoundingClientRect();
              setZoomAround(
                distance / pinchDistance.current,
                ((first.x + second.x) / 2 - bounds.left) / bounds.width,
                ((first.y + second.y) / 2 - bounds.top) / bounds.height,
              );
            }
            pinchDistance.current = distance;
          } else {
            const bounds = event.currentTarget.getBoundingClientRect();
            const moved = clampDrag(rect, nextPoint.x - previous.x, nextPoint.y - previous.y, bounds.width, bounds.height);
            setPan({
              x: moved.w === 1 ? 0 : (2 * (moved.x + moved.w / 2) - 1) / (1 - moved.w),
              y: moved.h === 1 ? 0 : (2 * (moved.y + moved.h / 2) - 1) / (1 - moved.h),
            });
          }
        }}
        onPointerUp={(event) => { drag.current.delete(event.pointerId); pinchDistance.current = null; }}
        onPointerCancel={(event) => { drag.current.delete(event.pointerId); pinchDistance.current = null; }}>
        {rect && url && <img
          src={url}
          alt=""
          onLoad={(event) => setSize({
            width: event.currentTarget.naturalWidth,
            height: event.currentTarget.naturalHeight,
          })}
          className="absolute max-w-none"
          style={(() => {
          const placement = imagePlacement(rect, 100, 100);
          return {
            width: `${placement.width}%`, height: `${placement.height}%`,
            left: `${placement.left}%`, top: `${placement.top}%`,
          };
        })()} />}
        {!rect && url && <img
          src={url}
          alt=""
          onLoad={(event) => setSize({
            width: event.currentTarget.naturalWidth,
            height: event.currentTarget.naturalHeight,
          })}
          className="size-full object-contain"
        />}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button type="button" variant="outline" size="touch-icon" aria-label={pick(locale, "Zoom out", "تصغير")} onClick={() => setZoomAround(1 / 1.15)}>−</Button>
        <span className="px-2 text-sm">{Math.round(zoom * 100)}%</span>
        <Button type="button" variant="outline" size="touch-icon" aria-label={pick(locale, "Zoom in", "تكبير")} onClick={() => setZoomAround(1.15)}>+</Button>
        <Button type="button" variant="outline" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>{pick(locale, "Reset", "إعادة ضبط")}</Button>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>{pick(locale, "Cancel", "إلغاء")}</Button>
        <Button type="button" disabled={!size.width || !rect} onClick={() => rect && onConfirm(rect)}>{pick(locale, "Confirm", "تأكيد")}</Button>
      </div>
  </dialog>;
}
