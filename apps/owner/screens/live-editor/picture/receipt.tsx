// Owns the guest's bill as the owner app draws it by hand: the paper of the real cart (its torn top edge, ink, dotted lines
// and the dashed line over the total; site.css `.bill`, `.cart-sum-row`, `.bill-stub`) in the page's own classic colours,
// light and dark app alike. Excludes the amounts and which line a question is about (each caller), and the real cart drawn
// inside the setup (setup/screens/checkout-picture.tsx).
import { cn } from "@/apps/shared/utils";

export type ReceiptLine = { id?: string | undefined; label: string; value: string; /** What the question is about. */ lit?: boolean | undefined };

const DOTTED = "border-b border-dotted border-black/35";

export function Receipt({ title, items, lines, total, testId, help }: {
  title?: string | undefined;
  /** What was ordered, each over a dotted line. */
  items: readonly ReceiptLine[];
  /** What comes on or off under it. */
  lines: readonly ReceiptLine[];
  total: { label: string; value: string };
  testId?: string | undefined;
  /** Its marker for the lit help. */
  help?: string | undefined;
}) {
  const row = (line: ReceiptLine, index: number, className: string) => (
    <p key={line.id ?? index} data-line={line.id} data-lit={line.lit || undefined}
      className={cn("flex items-baseline justify-between gap-3", className, line.lit && "-mx-2 rounded-md bg-[#d7ad58]/45 px-2 font-semibold text-[#490f24]")}>
      <span className="min-w-0">{line.label}</span>
      <bdi dir="auto" className="shrink-0 font-semibold text-[#490f24] tabular-nums">{line.value}</bdi>
    </p>
  );
  return (
    <div className="relative mt-1.5 bg-[#f5f1e9] px-4 pt-3.5 text-sm text-[#490f24] shadow-[0_6px_18px_rgb(73_15_36/.16)]" aria-live="polite" data-testid={testId} data-help={help}>
      <span aria-hidden="true" className="absolute inset-x-0 -top-1.5 h-1.5" style={{ background: "conic-gradient(from 135deg at 50% 0, #f5f1e9 90deg, transparent 0) 50% 0 / 10px 6px" }} />
      {title && <p className="border-b-[1.5px] border-[#490f24] pb-2 font-semibold">{title}</p>}
      {items.map((line, index) => row(line, index, cn("py-2 font-semibold", DOTTED)))}
      <div className="grid gap-1 pt-2.5 pb-3 empty:hidden">{lines.map((line, index) => row(line, index, "py-0.5 text-[13px] text-[#6b635c]"))}</div>
      <div data-line="total" className="relative -mx-4 grid px-4 pt-2.5 pb-3">
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-px" style={{ background: "repeating-linear-gradient(90deg, #490f24 0 6px, transparent 6px 11px)" }} />
        <span className="text-xs text-[#6b635c]">{total.label}</span>
        <bdi dir="auto" className="justify-self-start text-xl leading-tight font-semibold tabular-nums">{total.value}</bdi>
      </div>
    </div>
  );
}
