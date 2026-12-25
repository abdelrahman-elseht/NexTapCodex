/** Staff business directory with responsive mobile records and desktop ReUI grid. Creating a business is new-business.tsx. */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { NoRight, useAllowed } from "./staff-rights";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { Building2, Plus, Search } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { EmptyState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { DataGrid, DataGridContainer, dataGridFeatures, type DataGridFeatures } from "@/apps/shared/components/reui/data-grid/index";
import { DataGridPagination } from "@/apps/shared/components/reui/data-grid/index";
import { DataGridTable } from "@/apps/shared/components/reui/data-grid/index";
import { staffApi, type StaffBusiness } from "./staff-api";
import { AsyncRegion, useDebouncedValue, useRequest } from "./staff-state";
import { formatStaffDate, staffLabels } from "./staff-labels";
import { businessStatusLabel } from "./staff-wording";
import { arCount, enCount } from "@/apps/shared/plural";

const branchesLabel = (count: number | undefined, ar: boolean) => count === undefined ? `— ${ar ? "فروع" : "branches"}`
  : ar ? arCount(count, ["فرع واحد", "فرعان", "فروع", "فرعًا"]) : enCount(count, "branch", "branches");

export function BusinessDirectory() {
  const canCreate = useAllowed("edit");
  const locale = useLocale(); const ar = locale === "ar";
  const labels = staffLabels[locale].directory;
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const search = useDebouncedValue(query.trim());
  const { state, reload } = useRequest((signal) => staffApi.listBusinesses(search, signal, showArchived), `directory:${search}:${showArchived}`);
  const records = state.status === "success" ? state.data.businesses : [];
  const columns = useMemo<ColumnDef<DataGridFeatures, StaffBusiness>[]>(() => [
    { id: "business", accessorFn: (business) => business.name, header: labels.business, cell: ({ row }) => <div className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><Building2 aria-hidden="true" className="size-4" /></span><div className="min-w-0"><Link dir="auto" className="block truncate text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" to={`/business/${encodeURIComponent(row.original.businessId)}`} aria-label={`${ar ? "فتح" : "Open"} ${row.original.name}`}>{row.original.name}</Link><span className="block truncate text-xs text-muted-foreground">{row.original.ownerEmail ?? row.original.businessId}</span></div></div> },
    { id: "status", accessorFn: (business) => business.status ?? "unavailable", header: labels.status, cell: ({ row }) => <Badge variant={row.original.status === "active" ? "default" : "outline"}>{row.original.status ? businessStatusLabel(row.original.status, locale) : (ar ? "غير معروف" : "Status unavailable")}</Badge> },
    { id: "branches", accessorFn: (business) => business.branchCount ?? 0, header: labels.branches, cell: ({ row }) => <span className="text-sm tabular-nums">{row.original.branchCount ?? "—"}</span> },
    { id: "updated", accessorFn: (business) => business.updatedAt ?? "", header: labels.updated, cell: ({ row }) => <span className="text-sm text-muted-foreground">{formatStaffDate(row.original.updatedAt, locale)}</span> },
  ], [ar]);
  const directoryEmpty = search
    ? <EmptyState title={ar ? "لا توجد نتائج" : "No matching businesses"} description={showArchived ? (ar ? "جرّب كلمة بحث أخرى." : "Try a different search term.") : (ar ? "جرّب كلمة بحث أخرى، أو اعرض الأنشطة المؤرشفة أيضاً." : "Try a different search term, or include archived businesses.")} action={<Button type="button" variant="outline" onClick={() => setQuery("")}>{ar ? "مسح البحث" : "Clear search"}</Button>} />
    : <EmptyState title={ar ? "لا توجد نشاطات تجارية بعد" : "No businesses yet"} description={ar ? "أنشئ نشاطاً تجارياً للبدء." : "Create a business to begin the setup."} />;
  const table = useTable({ features: dataGridFeatures, data: records, columns, getRowId: (business) => business.businessId });
  return <div className="grid min-w-0 grid-cols-1 gap-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-xl font-semibold tracking-tight">{labels.title}</h1><Button size="touch-lg" className="w-full sm:w-auto" {...(canCreate ? { nativeButton: false, render: <Link to="/new-business" /> } : { disabled: true })}><Plus aria-hidden="true" />{labels.newBusiness}</Button></div>
    <NoRight right="edit" does={["create a business", "بإنشاء نشاط"]} locale={locale} />
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <label className="relative block max-w-lg" htmlFor="staff-business-search"><Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-muted-foreground" aria-hidden="true" /><Input id="staff-business-search" className="ps-9" placeholder={ar ? "الاسم أو النشاط…" : "Search businesses…"} value={query} onChange={(event) => setQuery(event.target.value)} type="search" /></label>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />{ar ? "عرض الأنشطة المؤرشفة" : "Show archived businesses"}</label>
      <AsyncRegion state={state} onRetry={reload} empty={directoryEmpty}>
        {() => records.length === 0 ? directoryEmpty : <>
          <ul className="grid min-w-0 grid-cols-1 gap-2 md:hidden" aria-label={ar ? "نتائج الأعمال" : "Business results"}>{records.map((business) => <li key={business.businessId} className="flex min-h-11 items-center justify-between gap-3 border-b py-3 last:border-0"><div className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><Building2 aria-hidden="true" className="size-4" /></span><div className="min-w-0"><Link dir="auto" to={`/business/${encodeURIComponent(business.businessId)}`} className="block truncate text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{business.name}</Link><p className="truncate text-xs text-muted-foreground">{business.ownerEmail ?? business.businessId}</p></div></div><div className="grid shrink-0 justify-items-end gap-1"><Badge variant={business.status === "active" ? "default" : "outline"}>{businessStatusLabel(business.status ?? "unknown", locale)}</Badge><span className="text-xs text-muted-foreground">{branchesLabel(business.branchCount, ar)}</span></div></li>)}</ul>
          <div className="hidden min-w-0 overflow-x-auto md:block" role="region" aria-label={ar ? "نتائج الأعمال" : "Business results"} tabIndex={0}><DataGrid table={table} recordCount={records.length} tableLayout={{ dense: true, headerBackground: true }} tableClassNames={{ base: "min-w-[720px]" }}><DataGridContainer><DataGridTable /></DataGridContainer><DataGridPagination rowsPerPageLabel={ar ? "صفوف لكل صفحة" : "Rows per page"} previousPageLabel={ar ? "الصفحة السابقة" : "Previous page"} nextPageLabel={ar ? "الصفحة التالية" : "Next page"} info={ar ? "{from}–{to} من {count}" : "{from}–{to} of {count}"} /></DataGrid></div>
        </>}
      </AsyncRegion>
    </div>
  </div>;
}
