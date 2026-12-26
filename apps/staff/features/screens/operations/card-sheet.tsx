/** One card, opened from the staff card list: point it at a page, replace it or deactivate it. Each of the three asks first,
 * in the same sheet, and the app fills in the card's id and revision (docs/specs/ui-refactor/TASKS.md section 8, S-8). */
import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { staffApi, type StaffCard } from "../../staff-api";
import { failed } from "../../staff-state";
import { cardStateLabel } from "../../staff-wording";
import { Field, StillNeeded, operationError } from "../shared";

/** A page a card can be pointed at, by the name staff know it by. */
export type CardPage = { pageId: string; label: string };

/** The service numbers a card "BATCH-<32 characters>-0001", too long to read on a phone. Staff see the batch's first eight
 * characters and the card's number; the list's search finds that short form too (domain/staff-inventory.ts). */
const LONG_CODE = /^BATCH-([0-9A-F]{8})[0-9A-F]{24}(-\d+)?$/;
export const shortCode = (code: string) => code.replace(LONG_CODE, (_all, start: string, number?: string) => `${start}${number ?? ""}`);

/** "Opens Nile Corner · batch B-12": where a card goes and the batch it came from. */
export function cardLine(card: StaffCard, locale: "en" | "ar", pageName = card.assignedPageTitle ?? card.assignedPageId) {
  const ar = locale === "ar";
  const opens = pageName ? `${ar ? "تفتح" : "Opens"} ${pageName}` : ar ? "غير مسندة لصفحة" : "Not set to a page";
  return `${opens} · ${ar ? "الدفعة" : "batch"} ${shortCode(card.batchCode)}`;
}

export function CardStateTag({ state, locale }: { state: StaffCard["state"]; locale: "en" | "ar" }) {
  return <Badge variant={state === "active" ? "default" : "secondary"}>{cardStateLabel(state, locale)}</Badge>;
}

export function CardSheet({ open, businessId, locale, card, pages, pagesFailed, onRetryPages, replacements, onClose, onDone, onStale, refresh }: {
  open: boolean; businessId: string; locale: "en" | "ar"; card: StaffCard; pages: CardPage[]; pagesFailed: boolean; onRetryPages: () => void;
  replacements: StaffCard[]; onClose: () => void; onDone: (message: string) => void;
  /** The card changed since the list was read: close, say so, and show the list as it is now. */
  onStale: (message: string) => void; refresh: () => void;
}) {
  const ar = locale === "ar";
  const [view, setView] = useState<"card" | "assign" | "off" | "replace">("card");
  // Empty until staff picks: the card's own page shows once the page names are in.
  const [picked, setPicked] = useState("");
  const [reason, setReason] = useState("");
  const [replacementId, setReplacementId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  // A second press can land before the button turns grey.
  const busy = useRef(false);

  const pageId = picked || (pages.some((page) => page.pageId === card.assignedPageId) ? card.assignedPageId ?? "" : "");
  const pageName = pages.find((page) => page.pageId === pageId)?.label;
  const dead = card.state === "disabled" || card.state === "retired";
  const samePage = card.state === "active" && pageId === card.assignedPageId;
  const why = reason.trim();

  async function send(action: () => Promise<unknown>, done: string) {
    if (busy.current) return;
    busy.current = true; setPending(true); setError("");
    try { await action(); onDone(done); }
    catch (issue) {
      const message = operationError(issue, ar, refresh);
      if (failed(issue).code === "revision_conflict") onStale(message);
      else { setError(message); if (view !== "replace") setView("card"); }
    } finally { busy.current = false; setPending(false); }
  }
  const recorded = ar ? "تم تسجيل التغيير." : "Card change recorded.";
  const assign = () => send(() => staffApi.mutateStaffCard(businessId, card.cardId, "assignment", { pageId, expectedRevision: card.revision, reason: why }), recorded);
  const deactivate = () => send(() => staffApi.mutateStaffCard(businessId, card.cardId, "state", { state: "disabled", expectedRevision: card.revision, reason: why }), recorded);
  const replace = () => send(() => staffApi.replaceStaffCard(businessId, card.cardId, { replacementCardId: replacementId, expectedRevision: card.revision, reason: why }), ar ? "تم استبدال البطاقة." : "Card replaced.");

  const reasonField = <Field id="staff-card-reason" label={ar ? "السبب (يُحفظ في السجل)" : "Reason (kept in the record)"} value={reason} onChange={setReason} required />;
  const serial = <bdi dir="ltr">{shortCode(card.serial)}</bdi>;
  const failure = error && <p role="alert" className="text-sm text-destructive">{error}</p>;
  const back = <Button type="button" size="touch-lg" variant="ghost" disabled={pending} onClick={view === "card" ? onClose : () => { setError(""); setView("card"); }}>{ar ? "ليس الآن" : "Not now"}</Button>;

  return <Sheet open={open} onOpenChange={(next) => { if (!next && !pending) onClose(); }}>
    <SheetContent side="bottom" showCloseButton={false} className="mx-auto max-h-[90dvh] max-w-lg overflow-y-auto rounded-t-2xl">
      <div className="grid gap-3 p-4">
        {view === "card" && <>
          <div className="flex items-center justify-between gap-3"><SheetTitle className="text-lg">{serial}</SheetTitle><CardStateTag state={card.state} locale={locale} /></div>
          <SheetDescription className="[overflow-wrap:anywhere]">{cardLine(card, locale, pages.find((page) => page.pageId === card.assignedPageId)?.label)}</SheetDescription>
          {shortCode(card.serial) !== card.serial && <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{ar ? "الرقم الكامل" : "Full number"}: <bdi dir="ltr">{card.serial}</bdi></p>}
          {dead ? <p className="text-sm text-muted-foreground">{ar ? "هذه البطاقة متوقفة ولا يمكن تغييرها." : "This card is turned off for good and cannot be changed."}</p> : <>
            <div className="grid gap-1.5 text-sm font-medium"><label htmlFor="staff-card-page">{ar ? "الصفحة التي تفتحها البطاقة" : "Page this card opens"}</label>
              <Select items={pages.map((page) => ({ value: page.pageId, label: page.label }))} value={pageId} onValueChange={(value) => setPicked(value ?? "")}>
                <SelectTrigger id="staff-card-page" className="w-full"><SelectValue placeholder={ar ? "اختر صفحة" : "Select a page"} /></SelectTrigger>
                <SelectContent>{pages.map((page) => <SelectItem key={page.pageId} value={page.pageId}>{page.label}</SelectItem>)}</SelectContent>
              </Select></div>
            {pagesFailed && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm"><span>{ar ? "تعذر تحميل أسماء الصفحات." : "The page names did not load."}</span><Button type="button" size="touch" variant="outline" onClick={onRetryPages}><RefreshCw aria-hidden="true" />{ar ? "إعادة المحاولة" : "Retry"}</Button></div>}
            {reasonField}
            {failure}
            <Button type="button" size="touch-lg" disabled={pending || !pageId || samePage || !why} onClick={() => { setError(""); setView("assign"); }}>{ar ? "إسناد البطاقة" : "Assign card"}</Button>
            {!pending && <StillNeeded locale={locale} items={[!pageId && (ar ? "الصفحة" : "the page"), samePage && (ar ? "صفحة أخرى" : "another page"), !why && (ar ? "السبب" : "the reason")]} />}
            {card.state === "active" && card.assignedPageId && <Button type="button" size="touch-lg" variant="secondary" disabled={pending} onClick={() => { setError(""); setView("replace"); }}><RefreshCw aria-hidden="true" />{ar ? "استبدال البطاقة" : "Replace card"}</Button>}
            <Button type="button" size="touch-lg" variant="secondary" className="text-destructive" disabled={pending} onClick={() => { setError(""); setView("off"); }}>{ar ? "تعطيل البطاقة" : "Deactivate card"}</Button>
          </>}
        </>}
        {view === "assign" && <>
          <SheetTitle className="text-lg">{ar ? "توجيه هذه البطاقة إلى هذه الصفحة؟" : "Point this card at this page?"}</SheetTitle>
          <SheetDescription render={<div />} className="grid gap-1">
            <p>{ar ? "من الآن، لمس هذه البطاقة أو مسحها يفتح الصفحة:" : "From now, a tap or a scan on this card opens the page:"}</p>
            <p className="font-medium text-foreground [overflow-wrap:anywhere]"><bdi>{pageName}</bdi></p>
            {card.assignedPageId && card.assignedPageId !== pageId && <p>{ar ? "وتتوقف عن فتح صفحتها الحالية." : "It stops opening the page it opens now."}</p>}
            <p className="text-xs">{ar ? "البطاقة" : "Card"} {serial}</p>
          </SheetDescription>
          <Button type="button" size="touch-lg" disabled={pending} onClick={() => void assign()}>{ar ? "إسناد البطاقة" : "Assign the card"}</Button>
        </>}
        {view === "off" && <>
          <SheetTitle className="text-lg">{ar ? "تعطيل البطاقة؟" : "Deactivate this card?"}</SheetTitle>
          <SheetDescription>{ar ? "تتوقف البطاقة عن فتح صفحتها، ولا يمكن تشغيلها مرة أخرى من هنا. يُسجل التغيير في سجل التدقيق." : "The card stops opening its page. You cannot turn it on again here. The change is saved in the audit log."}</SheetDescription>
          {reasonField}
          {failure}
          <Button type="button" size="touch-lg" className="bg-destructive text-white hover:bg-destructive/90" disabled={pending || !why} onClick={() => void deactivate()}>{ar ? "تأكيد التعطيل" : "Deactivate card"}</Button>
          {!pending && <StillNeeded locale={locale} items={[!why && (ar ? "السبب" : "the reason")]} />}
        </>}
        {view === "replace" && <>
          <SheetTitle className="text-lg">{ar ? "استبدال البطاقة؟" : "Replace this card?"}</SheetTitle>
          <SheetDescription>{ar ? "تتوقف البطاقة الحالية، وتفتح البديلة الصفحة نفسها." : "The current card stops working and the new one opens the same page."}</SheetDescription>
          {replacements.length ? <>
            <div className="grid gap-1.5 text-sm font-medium"><label htmlFor="staff-replacement-card">{ar ? "البطاقة البديلة" : "Replacement card"}</label>
              <Select items={replacements.map((candidate) => ({ value: candidate.cardId, label: shortCode(candidate.serial) }))} value={replacementId} onValueChange={(value) => setReplacementId(value ?? "")}>
                <SelectTrigger id="staff-replacement-card" className="w-full"><SelectValue placeholder={ar ? "اختر بطاقة" : "Select a card"} /></SelectTrigger>
                <SelectContent>{replacements.map((candidate) => <SelectItem key={candidate.cardId} value={candidate.cardId}>{shortCode(candidate.serial)}</SelectItem>)}</SelectContent>
              </Select></div>
            {reasonField}
            {failure}
            <Button type="button" size="touch-lg" disabled={pending || !replacementId || !why} onClick={() => void replace()}>{ar ? "استبدال" : "Replace"}</Button>
            {!pending && <StillNeeded locale={locale} items={[!replacementId && (ar ? "البطاقة البديلة" : "replacement card"), !why && (ar ? "السبب" : "the reason")]} />}
          </> : <p className="text-sm">{ar ? "لا توجد بطاقات متاحة. أنشئ دفعة أولاً." : "No unused cards available. Create a batch first."}</p>}
        </>}
        {back}
      </div>
    </SheetContent>
  </Sheet>;
}
