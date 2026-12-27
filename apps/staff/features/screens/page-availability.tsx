// Owns who can open a café's page: three choices, and a question before any of them acts (docs/specs/ui-refactor/TASKS.md
// section 8). Excludes what each state does (the Worker) and the rest of the page screen (profile-factory.tsx).
import { useState, type FormEvent } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { staffApi } from "../staff-api";
import { failed } from "../staff-state";
import { Field, StillNeeded } from "./shared";
import { NoRight, useAllowed } from "../staff-rights";

export type PageState = "available" | "unavailable" | "takedown";
type Page = { id: string; title: string; availabilityState: string; publicationVersion?: number | null };

const words = {
  en: {
    heading: "Who can open this page", reason: "Reason (kept in the record)", saving: "Saving…",
    now: { available: "Now: customers can open it.", unavailable: "Now: it is hidden. Customers can't open it.", takedown: "Now: it is turned off. Customers can't open it." },
    never: "Now: customers can't open it. It was never published.",
    button: { available: "Open it", unavailable: "Hide for now", takedown: "Turn off" },
    ask: { available: ["Open ", "?"], unavailable: ["Hide ", " for now?"], takedown: ["Turn off ", "?"] },
    why: {
      available: "Customers can open it again.",
      unavailable: "Customers can't open it. The owner sees “Your page is turned off” and can still publish.",
      takedown: "Customers can't open it. The owner sees “Your page is turned off” and can't publish.",
    },
    whyNever: "Customers can open it once it is published.",
    confirm: { available: "Open the page", unavailable: "Hide the page", takedown: "Turn the page off" },
    keepOpen: "Keep it open", keepClosed: "Keep it closed",
    done: { available: "The page is open.", unavailable: "The page is hidden.", takedown: "The page is turned off." },
  },
  ar: {
    heading: "من يستطيع فتح هذه الصفحة", reason: "السبب (يُحفظ في السجل)", saving: "جارٍ الحفظ…",
    now: { available: "الآن: العملاء يستطيعون فتحها.", unavailable: "الآن: الصفحة مخفية، والعملاء لا يستطيعون فتحها.", takedown: "الآن: الصفحة متوقفة، والعملاء لا يستطيعون فتحها." },
    never: "الآن: العملاء لا يستطيعون فتحها. لم تُنشر بعد.",
    button: { available: "فتحها", unavailable: "إخفاء مؤقت", takedown: "إيقاف" },
    ask: { available: ["فتح صفحة ", "؟"], unavailable: ["إخفاء صفحة ", " مؤقتًا؟"], takedown: ["إيقاف صفحة ", "؟"] },
    why: {
      available: "يستطيع العملاء فتحها من جديد.",
      unavailable: "لا يستطيع العملاء فتحها. يرى صاحب المكان «صفحتك متوقفة»، ويمكنه النشر.",
      takedown: "لا يستطيع العملاء فتحها. يرى صاحب المكان «صفحتك متوقفة» ولا يمكنه النشر.",
    },
    whyNever: "يستطيع العملاء فتحها بعد نشرها.",
    confirm: { available: "فتح الصفحة", unavailable: "إخفاء الصفحة", takedown: "إيقاف الصفحة" },
    keepOpen: "إبقاؤها مفتوحة", keepClosed: "إبقاؤها مغلقة",
    done: { available: "الصفحة مفتوحة الآن.", unavailable: "الصفحة مخفية الآن.", takedown: "تم إيقاف الصفحة." },
  },
};

/** The message is held by the caller: the reload after a save redraws this control. */
export function AvailabilityControl({ businessId, page, locale, status, onStatus, onSaved }: {
  businessId: string; page: Page; locale: "en" | "ar"; status: string; onStatus: (message: string) => void; onSaved: () => void;
}) {
  const canPublish = useAllowed("publish");
  const [asked, setAsked] = useState<PageState | null>(null);
  const [reason, setReason] = useState(""); const [pending, setPending] = useState(false); const [error, setError] = useState("");
  const text = words[locale];
  const current = page.availabilityState as PageState;
  // The service answers version 0 for a page that was never published.
  const published = Boolean(page.publicationVersion);
  function ask(next: PageState) { setReason(""); setError(""); onStatus(""); setAsked(next); }
  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!asked || !reason.trim()) return;
    setPending(true); setError("");
    const operationId = crypto.randomUUID();
    try {
      await staffApi.setPageAvailability(businessId, page.id, { state: asked, reason, operationId, idempotencyKey: operationId });
      onStatus(text.done[asked]); setAsked(null); onSaved();
    } catch (cause) { setError(failed(cause).message); } finally { setPending(false); }
  }
  return <div className="grid gap-3 border-t pt-4">
    <div className="grid gap-0.5">
      <h2 className="text-sm font-semibold">{text.heading}</h2>
      <p className="text-sm text-muted-foreground">{current === "available" && !published ? text.never : text.now[current]}</p>
    </div>
    <div className="flex flex-wrap gap-2">
      {(["available", "unavailable", "takedown"] as const).map((state) => <Button key={state} type="button" size="touch"
        variant={state === "takedown" ? "destructive" : "outline"} disabled={!canPublish || current === state} onClick={() => ask(state)}>{text.button[state]}</Button>)}
    </div>
    <NoRight right="publish" does={["open, hide or turn off a page", "بفتح الصفحة أو إخفائها أو إيقافها"]} locale={locale} />
    {status && <p className="text-sm" role="status">{status}</p>}
    <Sheet open={asked !== null} onOpenChange={(open) => { if (!open && !pending) setAsked(null); }}>
      <SheetContent side="bottom" showCloseButton={false} className="mx-auto max-h-[90dvh] max-w-lg overflow-y-auto rounded-t-2xl">
        {asked && <form className="grid gap-3 p-4" onSubmit={confirm}>
          <SheetTitle className="text-lg">{text.ask[asked][0]}<bdi>{page.title}</bdi>{text.ask[asked][1]}</SheetTitle>
          <SheetDescription>{asked === "available" && !published ? text.whyNever : text.why[asked]}</SheetDescription>
          <Field id="page-availability-reason" label={text.reason} value={reason} onChange={setReason} required />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" size="touch-lg" className={asked === "available" ? undefined : "bg-destructive text-white hover:bg-destructive/90"} disabled={pending || !reason.trim()}>{pending ? text.saving : text.confirm[asked]}</Button>
          {!pending && <StillNeeded locale={locale} items={[!reason.trim() && (locale === "ar" ? "السبب" : "the reason")]} />}
          <Button type="button" size="touch-lg" variant="secondary" disabled={pending} onClick={() => setAsked(null)}>{current === "available" ? text.keepOpen : text.keepClosed}</Button>
        </form>}
      </SheetContent>
    </Sheet>
  </div>;
}
