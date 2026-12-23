// Owns one wizard field with its status look: ok (normal border, a small "from your photos" tag when the AI filled it),
// unsure (2 px red border, light red background, a Confirm button beside the input) and empty (2 px dashed yellow border).
// Excludes where the value is stored (fields.ts) and the step layout.
import { Input } from "@/apps/shared/components/ui/input";
import { Button } from "@/apps/shared/components/ui/button";
import type { FieldStatus } from "./types";

export const LOOK: Record<FieldStatus, { input: string; tag: string }> = {
  ok: { input: "border border-input bg-background", tag: "bg-green-50 text-green-800" },
  unsure: { input: "border-2 border-red-600 bg-red-50", tag: "bg-red-50 text-red-800" },
  empty: { input: "border-2 border-dashed border-yellow-600 bg-yellow-50", tag: "bg-yellow-100 text-yellow-900" },
};

type Props = {
  id: string; label: string; value: string; status: FieldStatus; tags: Record<FieldStatus, string>;
  /** Show the ok tag only for text the AI filled; a value the owner typed needs no tag. */
  fromPhotos?: boolean; placeholder?: string; confirmLabel: string; index?: number | undefined; inputMode?: "tel" | "text";
  onChange: (value: string) => void; onConfirm: () => void;
  /** The status as plain coloured words, not a pill (the page step's screens). */ plainTag?: boolean;
};

export function FieldRow({ id, label, value, status, tags, fromPhotos = false, placeholder, confirmLabel, index, inputMode = "text", onChange, onConfirm, plainTag = false }: Props) {
  const look = LOOK[status];
  const tag = status === "ok" ? (fromPhotos ? tags.ok : "") : tags[status];
  return (
    <div className={`grid gap-1.5 ${index !== undefined ? "ob-fill" : ""}`} style={index !== undefined ? ({ "--ob-i": index } as React.CSSProperties) : undefined} data-field-status={status}>
      <div className="flex min-h-6 items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold">{label}</label>
        {tag && <span className={plainTag ? `text-xs font-semibold ${status === "unsure" ? "text-red-800" : status === "empty" ? "text-amber-800" : "text-muted-foreground"}` : `rounded-full px-2 py-0.5 text-xs font-semibold ${look.tag}`}>{tag}</span>}
      </div>
      <div className="flex gap-2">
        <Input id={id} dir="auto" inputMode={inputMode} value={value} placeholder={placeholder} aria-invalid={status === "unsure"}
          className={`h-12 min-w-0 flex-1 rounded-[10px] px-3 text-base ${look.input}`} onChange={(event) => onChange(event.target.value)} />
        {status === "unsure" && <Button type="button" size="touch" className="h-12 px-4 text-sm font-semibold" onClick={onConfirm}>{confirmLabel}</Button>}
      </div>
    </div>
  );
}
