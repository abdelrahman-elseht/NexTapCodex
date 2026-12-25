/** Staff cards operation panel. */
import { useState } from "react";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";
import { staffApi, type StaffCard } from "../../staff-api";
import { ConfirmSheet } from "../confirm-sheet";
import { AsyncRegion as Region, failed, useRequest } from "../../staff-state";
import { Field, StillNeeded, operationError } from "../shared";
import { cardStateLabel } from "../../staff-wording";

export function CardManagement({ businessId, locale }: { businessId: string; locale: "en" | "ar" }) {
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("all");
  const [pageFilter, setPageFilter] = useState("");
  const [after, setAfter] = useState("");
  const [earlier, setEarlier] = useState<StaffCard[]>([]);
  /** Back to the first page: a new search, or a change that may have moved what is already listed. */
  const firstPage = () => { setEarlier([]); setAfter(""); };
  const cards = useRequest((signal) => staffApi.staffCards(businessId, { search, ...(stateFilter !== "all" ? { state: stateFilter as StaffCard["state"] } : {}), ...(pageFilter ? { pageId: pageFilter } : {}), ...(after ? { after } : {}) }, signal), `staff-cards:${businessId}:${search}:${stateFilter}:${pageFilter}:${after}`);
  const replacements = useRequest((signal) => staffApi.staffCards(businessId, { state: "inactive", limit: 100 }, signal), `staff-replacements:${businessId}`);
  const [selected, setSelected] = useState<StaffCard | null>(null);
  const [cardId, setCardId] = useState("");
  const [pageId, setPageId] = useState("");
  const [revision, setRevision] = useState("1");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [confirmAssign, setConfirmAssign] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [replacementCardId, setReplacementCardId] = useState("");
  const ar = locale === "ar";

  async function mutate(mode: "assignment" | "state") {
    setPending(true); setMessage("");
    try {
      await staffApi.mutateStaffCard(businessId, cardId, mode, { ...(mode === "assignment" ? { pageId } : { state: "disabled" as const }), expectedRevision: Number(revision), reason });
      setMessage(ar ? "تم تسجيل التغيير." : "Card change recorded."); setSelected(null); firstPage(); cards.reload();
    } catch (error) {
      setMessage(operationError(error, ar, () => { firstPage(); cards.reload(); }));
      if (failed(error).code === "revision_conflict") setSelected(null);
    } finally { setPending(false); }
  }

  async function replace() {
    if (!selected || !replacementCardId || !reason.trim()) return;
    setPending(true); setMessage(""); setMessageError(false);
    try {
      await staffApi.replaceStaffCard(businessId, selected.cardId, { replacementCardId, expectedRevision: selected.revision, reason });
      setMessage(ar ? "تم استبدال البطاقة." : "Card replaced."); setSelected(null); setConfirmReplace(false); firstPage(); cards.reload(); replacements.reload();
    } catch (error) {
      setMessageError(true); setMessage(failed(error).message);
    } finally { setPending(false); }
  }

  function selectCard(card: StaffCard) {
    setSelected(card); setCardId(card.cardId); setPageId(card.assignedPageId ?? ""); setRevision(String(card.revision));
    setReplacementCardId(""); setReason(""); setMessage(""); setMessageError(false);
  }

  function beginReplace(card: StaffCard) {
    selectCard(card);
    setConfirmReplace(true);
  }

  const replacementCards = replacements.state.status === "success"
    ? replacements.state.data.cards.filter((candidate) => candidate.state === "inactive" && candidate.assignedPageId === null)
    : [];

  // The target page's name, only when a listed card already opens it: a name is never worth another request.
  const targetName = [...earlier, ...(cards.state.status === "success" ? cards.state.data.cards : [])].find((card) => card.assignedPageId === pageId)?.assignedPageTitle;

  const cardRow = (card: StaffCard) => <li key={card.cardId} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0"><div className="grid min-w-0 gap-0.5"><span className="text-sm font-medium">{card.serial} · {cardStateLabel(card.state, locale)}</span><span className="break-all text-xs text-muted-foreground">{card.batchCode} · {card.assignedPageTitle ?? card.assignedPageId ?? (ar ? "غير مسندة" : "Unassigned")} · {ar ? "الإصدار" : "revision"} {card.revision}</span></div><div className="flex gap-2"><Button type="button" size="touch" variant="outline" onClick={() => selectCard(card)}>{ar ? "إدارة" : "Manage"}</Button>{card.state === "active" && card.assignedPageId && <Button type="button" size="touch" variant="ghost" onClick={() => beginReplace(card)}>{ar ? "استبدال البطاقة" : "Replace card"}</Button>}</div></li>;

  return <><div className="grid gap-4">
    <div className="grid gap-3 sm:grid-cols-3">
      <Field id="staff-card-search" label={ar ? "بحث" : "Search serial or batch"} value={search} onChange={(value) => { setSearch(value); firstPage(); }} />
      <div className="grid gap-1.5 text-sm font-medium"><label htmlFor="staff-card-state">{ar ? "الحالة" : "State"}</label><Select items={[{ value: "all", label: ar ? "كل الحالات" : "All states" }, ...(["inactive", "active", "disabled", "retired"] as const).map((state) => ({ value: state, label: cardStateLabel(state, locale) }))]} value={stateFilter} onValueChange={(value) => { setStateFilter(value ?? "all"); firstPage(); }}><SelectTrigger id="staff-card-state" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">{ar ? "كل الحالات" : "All states"}</SelectItem>{(["inactive", "active", "disabled", "retired"] as const).map((state) => <SelectItem key={state} value={state}>{cardStateLabel(state, locale)}</SelectItem>)}</SelectContent></Select></div>
      <Field id="staff-card-page-filter" label={ar ? "معرف الصفحة" : "Assigned page ID"} value={pageFilter} onChange={(value) => { setPageFilter(value); firstPage(); }} />
    </div>
    {earlier.length > 0 && <ul className="grid gap-2">{earlier.map(cardRow)}</ul>}
    <Region state={cards.state} retry={cards.reload} empty={<EmptyState title={ar ? "لا توجد بطاقات" : "No cards"} description={ar ? "عدّل عوامل البحث أو أنشئ دفعة." : "Adjust the filters or create a manufacturing batch."} />}>
      {(result) => result.cards.length ? <ul className="grid gap-2">{result.cards.map(cardRow)}</ul> : <EmptyState title={ar ? "لا توجد بطاقات مطابقة" : "No matching cards"} description={ar ? "غيّر البحث أو المرشحات." : "Change the search or filters."} />}
    </Region>
    {message && <p role={messageError ? "alert" : "status"} className="text-sm text-muted-foreground">{message}</p>}
    {cards.state.status === "success" && cards.state.data.nextAfter && <Button type="button" variant="outline" size="touch" onClick={() => { if (cards.state.status !== "success") return; setEarlier([...earlier, ...cards.state.data.cards]); setAfter(cards.state.data.nextAfter ?? ""); }}>{ar ? "المزيد" : "Load more"}</Button>}
    {selected && !confirmReplace && <div className="grid gap-3 border-t pt-4 sm:grid-cols-2"><p className="text-sm font-medium sm:col-span-2">{ar ? "إدارة البطاقة" : "Manage card"}: {selected.serial}</p><Field id="staff-card-id" label={ar ? "معرف البطاقة" : "Card ID"} value={cardId} onChange={setCardId} required /><Field id="staff-card-page-id" label={ar ? "معرف الصفحة المستهدفة" : "Target page ID"} value={pageId} onChange={setPageId} /><Field id="staff-card-revision" label={ar ? "إصدار البطاقة المتوقع" : "Expected card revision"} value={revision} onChange={setRevision} required /><Field id="staff-card-reason" label={ar ? "سبب التدقيق" : "Audit reason"} value={reason} onChange={setReason} required /><div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="button" size="touch" variant="outline" disabled={pending || !pageId || !reason.trim() || selected.state === "disabled" || selected.state === "retired"} onClick={() => setConfirmAssign(true)}>{ar ? "إسناد البطاقة" : "Assign card"}</Button><Button type="button" size="touch" variant="destructive" disabled={pending || !reason.trim() || selected.state === "disabled" || selected.state === "retired"} onClick={() => setConfirmDisable(true)}>{ar ? "تعطيل البطاقة" : "Deactivate card"}</Button><Button type="button" size="touch" variant="outline" disabled={pending} onClick={() => setSelected(null)}>{ar ? "إلغاء" : "Cancel"}</Button></div>{!pending && <div className="grid gap-1 sm:col-span-2"><StillNeeded locale={locale} items={[!pageId && (ar ? "معرف الصفحة المستهدفة" : "target page ID"), !reason.trim() && (ar ? "سبب التدقيق" : "audit reason")]} />{(selected.state === "disabled" || selected.state === "retired") && <p className="text-xs text-muted-foreground">{ar ? "هذه البطاقة متوقفة ولا يمكن تغييرها." : "This card is turned off for good and cannot be changed."}</p>}</div>}</div>}
  </div>
  <ConfirmSheet open={confirmAssign && selected !== null} locale={locale} title={ar ? "توجيه هذه البطاقة إلى هذه الصفحة؟" : "Point this card at this page?"}
      confirm={ar ? "إسناد البطاقة" : "Assign the card"} onClose={() => setConfirmAssign(false)} onConfirm={() => void mutate("assignment")}>
      <p>{ar ? "من الآن، لمس هذه البطاقة أو مسحها يفتح الصفحة:" : "From now, a tap or a scan on this card opens the page:"}</p>
      <p className="font-medium text-foreground [overflow-wrap:anywhere]"><bdi>{targetName ?? pageId}</bdi></p>
      {selected?.assignedPageId && selected.assignedPageId !== pageId && <p>{ar ? "وتتوقف عن فتح صفحتها الحالية." : "It stops opening the page it opens now."}</p>}
      <p className="text-xs [overflow-wrap:anywhere]">{ar ? "البطاقة" : "Card"} <bdi dir="ltr">{selected?.serial}</bdi></p>
    </ConfirmSheet>
  <AlertDialog open={confirmDisable} onOpenChange={(open) => { if (!open && !pending) setConfirmDisable(false); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{ar ? "تعطيل البطاقة؟" : "Deactivate this card?"}</AlertDialogTitle><AlertDialogDescription>{ar ? "تتوقف البطاقة عن فتح صفحتها، ولا يمكن تشغيلها مرة أخرى من هنا. يُسجل التغيير في سجل التدقيق." : "The card stops opening its page. You cannot turn it on again here. The change is saved in the audit log."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={pending}>{ar ? "الإبقاء على البطاقة" : "Keep card"}</AlertDialogCancel><AlertDialogAction disabled={pending || !selected || !reason.trim()} onClick={(event) => { event.preventDefault(); void mutate("state").then(() => setConfirmDisable(false)); }}>{ar ? "تأكيد التعطيل" : "Deactivate card"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  <AlertDialog open={confirmReplace} onOpenChange={(open) => { if (!open && !pending) setConfirmReplace(false); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{ar ? "استبدال البطاقة؟" : "Replace this card?"}</AlertDialogTitle><AlertDialogDescription>{ar ? "تتوقف البطاقة الحالية، وتفتح البديلة الصفحة نفسها." : "The current card stops working and the new one opens the same page."}</AlertDialogDescription></AlertDialogHeader>
    {replacementCards.length ? <><label className="grid gap-1.5 text-sm font-medium" htmlFor="staff-replacement-card">{ar ? "البطاقة البديلة" : "Replacement card"}<Select items={replacementCards.map((candidate) => ({ value: candidate.cardId, label: candidate.serial }))} value={replacementCardId} onValueChange={(value) => setReplacementCardId(value ?? "")}><SelectTrigger id="staff-replacement-card" className="w-full"><SelectValue placeholder={ar ? "اختر بطاقة" : "Select a card"} /></SelectTrigger><SelectContent>{replacementCards.map((candidate) => <SelectItem key={candidate.cardId} value={candidate.cardId}>{candidate.serial}</SelectItem>)}</SelectContent></Select></label><Field id="staff-replacement-reason" label={ar ? "السبب" : "Reason"} value={reason} onChange={setReason} required /><StillNeeded locale={locale} items={[!replacementCardId && (ar ? "البطاقة البديلة" : "replacement card"), !reason.trim() && (ar ? "السبب" : "the reason")]} /></> : <p className="text-sm">{ar ? "لا توجد بطاقات متاحة. أنشئ دفعة أولاً." : "No unused cards available. Create a batch first."}</p>}
    <AlertDialogFooter><AlertDialogCancel disabled={pending}>{ar ? "إلغاء" : "Cancel"}</AlertDialogCancel><AlertDialogAction disabled={pending || !replacementCardId || !reason.trim()} onClick={(event) => { event.preventDefault(); void replace(); }}>{ar ? "استبدال" : "Replace"}</AlertDialogAction></AlertDialogFooter>
  </AlertDialogContent></AlertDialog></>;
}
