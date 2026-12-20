// Owns the "How to do this" fold inside an editor window: one How to use topic (content.ts), read in place so the owner
// never leaves an open editor and loses what they typed. The guide's words load only when the fold is first opened.
// Excludes the full guide screen (screens/help.tsx), which a PageHeader `help` link opens instead.
import { useState } from "react";
import { CircleHelp } from "lucide-react";
import type { HelpTopic } from "./content";

export function HelpInline({ topic, locale }: { topic: string; locale: "en" | "ar" }) {
  const [shown, setShown] = useState<HelpTopic | null | undefined>(undefined);
  const load = () => {
    if (shown !== undefined) return;
    void import("./content")
      .then(({ helpParts }) => setShown(helpParts(locale).flatMap((part) => part.topics).find((entry) => entry.id === topic) ?? null))
      .catch(() => setShown(null));
  };
  return (
    <details className="rounded-lg border text-sm" onToggle={(event) => { if (event.currentTarget.open) load(); }}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 px-3 font-medium text-primary [&::-webkit-details-marker]:hidden">
        <CircleHelp aria-hidden="true" className="size-4" />
        {locale === "en" ? "How to do this" : "كيف أفعل هذا"}
      </summary>
      <div className="grid gap-2 px-3 pb-3" aria-live="polite">
        {shown === undefined && <p className="text-muted-foreground">{locale === "en" ? "Loading…" : "جارٍ التحميل…"}</p>}
        {shown === null && <p className="text-muted-foreground">{locale === "en" ? "Open How to use from the menu." : "افتح طريقة الاستخدام من القائمة."}</p>}
        {shown && (
          <>
            <ol className="grid list-decimal gap-1 ps-5">{shown.steps.map((step) => <li key={step}>{step}</li>)}</ol>
            {[...(shown.careful ?? []), ...(shown.tips ?? [])].map((line) => <p key={line} className="text-muted-foreground">{line}</p>)}
          </>
        )}
      </div>
    </details>
  );
}
