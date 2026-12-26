/** Staff cards operation panel: one short row per card; a press opens it (card-sheet.tsx). */
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { staffApi, type StaffCard, type StaffOverview } from "../../staff-api";
import { AsyncRegion as Region, useRequest } from "../../staff-state";
import { Field } from "../shared";
import { cardStateLabel } from "../../staff-wording";
import { CardSheet, CardStateTag, cardLine, shortCode, type CardPage } from "./card-sheet";

const states = ["inactive", "active", "disabled", "retired"] as const;

/** Page names for the filter and the sheet. Two pages with one name carry their address too. */
export function cardPages(pages: StaffOverview["pages"], locale: "en" | "ar", withArchived: boolean): CardPage[] {
  return pages.filter((page) => withArchived || !page.archivedAt).map((page) => {
    const twin = pages.some((other) => other.pageId !== page.pageId && other.title === page.title);
    const name = twin ? `${page.title} · /${page.slug}` : page.title;
    return { pageId: page.pageId, label: page.archivedAt ? `${name} (${locale === "ar" ? "مؤرشفة" : "archived"})` : name };
  });
}

export function CardManagement({ businessId, locale }: { businessId: string; locale: "en" | "ar" }) {
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("all");
  const [pageFilter, setPageFilter] = useState("all");
  const [after, setAfter] = useState("");
  const [earlier, setEarlier] = useState<StaffCard[]>([]);
  /** Back to the first page: a new search, or a change that may have moved what is already listed. */
  const firstPage = () => { setEarlier([]); setAfter(""); };
  const cards = useRequest((signal) => staffApi.staffCards(businessId, { search, ...(stateFilter !== "all" ? { state: stateFilter as StaffCard["state"] } : {}), ...(pageFilter !== "all" ? { pageId: pageFilter } : {}), ...(after ? { after } : {}) }, signal), `staff-cards:${businessId}:${search}:${stateFilter}:${pageFilter}:${after}`);
  const replacements = useRequest((signal) => staffApi.staffCards(businessId, { state: "inactive", limit: 100 }, signal), `staff-replacements:${businessId}`);
  const overview = useRequest((signal) => staffApi.overview(businessId, signal, true), `card-pages:${businessId}`);
  // The sheet keeps its card while it closes; each opening starts it afresh.
  const [selected, setSelected] = useState<StaffCard | null>(null);
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(0);
  const [message, setMessage] = useState("");
  const ar = locale === "ar";

  const pages = overview.state.status === "success" ? overview.state.data.pages : [];
  const filterOptions = [{ pageId: "all", label: ar ? "كل الصفحات" : "All pages" }, ...cardPages(pages, locale, true)];
  const stateOptions = [{ value: "all", label: ar ? "كل الحالات" : "All states" }, ...states.map((state) => ({ value: state, label: cardStateLabel(state, locale) }))];
  const replacementCards = replacements.state.status === "success"
    ? replacements.state.data.cards.filter((candidate) => candidate.state === "inactive" && candidate.assignedPageId === null)
    : [];

  function show(card: StaffCard) { setSelected(card); setOpen(true); setOpening(opening + 1); setMessage(""); }
  function refresh() { firstPage(); cards.reload(); }
  function finish(text: string) {
    // Assigning an unused card, or replacing one, takes a card off the list of unused ones.
    if (selected?.state === "inactive" || selected?.state === "active") replacements.reload();
    setOpen(false); setMessage(text); refresh();
  }

  const cardRow = (card: StaffCard) => <li key={card.cardId} className="min-w-0"><button type="button" onClick={() => show(card)} className="flex min-h-14 w-full items-center gap-3 border-b py-2 text-start outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
    <span className="grid min-w-0 flex-1 gap-0.5"><span className="text-sm font-medium [overflow-wrap:anywhere]"><bdi dir="ltr">{shortCode(card.serial)}</bdi></span><span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{cardLine(card, locale)}</span></span>
    <CardStateTag state={card.state} locale={locale} />
    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
  </button></li>;

  return <><div className="grid grid-cols-1 gap-4">
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div className="col-span-2 sm:col-span-1"><Field id="staff-card-search" label={ar ? "بحث بالرقم أو الدفعة" : "Search serial or batch"} value={search} onChange={(value) => { setSearch(value); firstPage(); }} /></div>
      <div className="grid min-w-0 gap-1.5 text-sm font-medium"><label htmlFor="staff-card-state">{ar ? "الحالة" : "State"}</label><Select items={stateOptions} value={stateFilter} onValueChange={(value) => { setStateFilter(value ?? "all"); firstPage(); }}><SelectTrigger id="staff-card-state" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{stateOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>
      <div className="grid min-w-0 gap-1.5 text-sm font-medium"><label htmlFor="staff-card-page-filter">{ar ? "الصفحة" : "Page"}</label><Select items={filterOptions.map((page) => ({ value: page.pageId, label: page.label }))} value={pageFilter} onValueChange={(value) => { setPageFilter(value ?? "all"); firstPage(); }}><SelectTrigger id="staff-card-page-filter" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{filterOptions.map((page) => <SelectItem key={page.pageId} value={page.pageId}>{page.label}</SelectItem>)}</SelectContent></Select></div>
    </div>
    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
    {earlier.length > 0 && <ul className="grid grid-cols-1">{earlier.map(cardRow)}</ul>}
    <Region state={cards.state} retry={cards.reload} empty={<EmptyState title={ar ? "لا توجد بطاقات" : "No cards"} description={ar ? "عدّل عوامل البحث أو أنشئ دفعة." : "Adjust the filters or create a manufacturing batch."} />}>
      {(result) => result.cards.length ? <ul className="grid grid-cols-1">{result.cards.map(cardRow)}</ul> : <EmptyState title={ar ? "لا توجد بطاقات مطابقة" : "No matching cards"} description={ar ? "غيّر البحث أو المرشحات." : "Change the search or filters."} />}
    </Region>
    {cards.state.status === "success" && cards.state.data.nextAfter && <Button type="button" variant="outline" size="touch" onClick={() => { if (cards.state.status !== "success") return; setEarlier([...earlier, ...cards.state.data.cards]); setAfter(cards.state.data.nextAfter ?? ""); }}>{ar ? "المزيد" : "Load more"}</Button>}
  </div>
  {selected && <CardSheet key={opening} open={open} businessId={businessId} locale={locale} card={selected} pages={cardPages(pages, locale, false)}
    pagesFailed={overview.state.status === "error"} onRetryPages={overview.reload} replacements={replacementCards}
    onClose={() => setOpen(false)} onDone={finish} onStale={(text) => { setOpen(false); setMessage(text); }} refresh={refresh} />}
  </>;
}
