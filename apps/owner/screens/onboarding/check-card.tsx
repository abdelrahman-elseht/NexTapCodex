// Owns the checkbox card the services, options and offers steps share: a tappable title row with a checkbox, an optional note and
// busy line, and, once ticked, its details inline. Also the small labelled field around an input. Excludes what a card holds.
import { Checkbox } from "@/apps/shared/components/ui/checkbox";

type CardProps = { checked: boolean; onChange: (checked: boolean) => void; title: string; note?: string; status?: string; id?: string; children?: React.ReactNode };

export function CheckCard({ checked, onChange, title, note, status, id, children }: CardProps) {
  return (
    <article data-ticked={checked} {...(id ? { "data-card": id } : {})} className={`grid gap-3 rounded-xl border-2 bg-card p-3 ${checked ? "border-foreground" : "border-border"}`}>
      <label className="flex min-h-11 items-center gap-3">
        <Checkbox checked={checked} onCheckedChange={(value) => onChange(Boolean(value))} className="size-6 rounded-md" />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-base font-semibold leading-snug">{title}</span>
          {note && <span className="text-xs text-muted-foreground">{note}</span>}
          {status && <span role="status" className="text-xs text-muted-foreground">{status}</span>}
        </span>
      </label>
      {checked && children && <div className="grid gap-3 border-t pt-3">{children}</div>}
    </article>
  );
}

export function Labeled({ label, children, note }: { label: string; children: React.ReactNode; note?: string }) {
  return (
    <label className="grid gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </label>
  );
}

export const INPUT_CLASS = "h-12 rounded-[10px] px-3 text-base";
