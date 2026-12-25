/** Staff business directory with responsive mobile records and desktop ReUI grid. */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { Building2, FilePlus2, Search } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { EmptyState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { Input } from "@/apps/shared/components/ui/input";
import { DataGrid, DataGridContainer, dataGridFeatures, type DataGridFeatures } from "@/apps/shared/components/reui/data-grid/index";
import { DataGridPagination } from "@/apps/shared/components/reui/data-grid/index";
import { DataGridTable } from "@/apps/shared/components/reui/data-grid/index";
import { staffApi, type StaffBusiness } from "./staff-api";
import { StillNeeded } from "./screens/shared";
import { presetNames } from "./presentation";
import { AsyncRegion, failed, useDebouncedValue, useRequest } from "./staff-state";
import { formatStaffDate, staffLabels } from "./staff-labels";
import { businessStatusLabel, planTierLabel } from "./staff-wording";
import { arCount, enCount } from "@/apps/shared/plural";

const newBusinessSetupKey = "nextap.staff.new-business-setup";
type NewBusinessSetup = { name: string; tier: "T1" | "T2" | "T3" | "T4"; pageTitle: string; slug: string; timezone: string; ownerEmail: string; businessId: string; pageCreated: boolean; invitationCreated: boolean; invitationKey: string; complete: boolean };
function restoreNewBusinessSetup(): Partial<NewBusinessSetup> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(newBusinessSetupKey) ?? "null");
    return value && typeof value === "object" ? value as Partial<NewBusinessSetup> : {};
  } catch { return {}; }
}

/** `onChanged` runs after each submit that created or finished a business, so the directory above lists it without a reload. */
function CreateBusiness({ onChanged, onAnother }: { onChanged: () => void; onAnother: () => void }) {
  const locale = useLocale();
  const [restored] = useState(restoreNewBusinessSetup);
  const [name, setName] = useState(restored.name ?? "");
  const [tier, setTier] = useState<"T1" | "T2" | "T3" | "T4">(restored.tier ?? "T1");
  const [presetId, setPresetId] = useState("");
  // Picking a business type moves the tier to the type's suggestion until staff pick a tier themselves (owner, Dec 17 2026:
  // a type with no catalog and no cart starts on tier 1).
  const [tierTouched, setTierTouched] = useState(false);
  const presets = useRequest((signal) => staffApi.businessTypePresets(signal), "business-type-presets");
  const presetList = presets.state.status === "success" ? presets.state.data.presets : [];
  const suggestedTier = presetList.find((preset) => preset.id === presetId)?.suggestedPlanTier;
  function chooseType(next: string) {
    setPresetId(next);
    const suggestion = presetList.find((preset) => preset.id === next)?.suggestedPlanTier;
    if (suggestion && !tierTouched && !businessId) setTier(suggestion);
  }
  const [pageTitle, setPageTitle] = useState(restored.pageTitle ?? "");
  const [slug, setSlug] = useState(restored.slug ?? "");
  const [timezone, setTimezone] = useState(restored.timezone ?? "Africa/Cairo");
  const [ownerEmail, setOwnerEmail] = useState(restored.ownerEmail ?? "");
  const [businessId, setBusinessId] = useState(restored.businessId ?? "");
  const [pageCreated, setPageCreated] = useState(restored.pageCreated ?? false);
  const [invitationCreated, setInvitationCreated] = useState(restored.invitationCreated ?? false);
  const [invitationKey, setInvitationKey] = useState(restored.invitationKey ?? "");
  const [complete, setComplete] = useState(restored.complete ?? false);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (complete) { sessionStorage.removeItem(newBusinessSetupKey); return; }
    sessionStorage.setItem(newBusinessSetupKey, JSON.stringify({ name, tier, pageTitle, slug, timezone, ownerEmail,
      businessId, pageCreated, invitationCreated, invitationKey, complete } satisfies NewBusinessSetup));
  }, [businessId, complete, invitationCreated, invitationKey, name, ownerEmail, pageCreated, pageTitle, slug, tier, timezone]);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setPending(true); setStatus("");
    const email = ownerEmail.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus(locale === "ar" ? "أدخل بريداً إلكترونياً صالحاً للمالك." : "Enter a valid owner email address.");
      setPending(false);
      return;
    }
    let mainPageReady = pageCreated;
    let createdBusinessId = businessId;
    try {
      if (!createdBusinessId) {
        createdBusinessId = `biz-${crypto.randomUUID()}`;
        const result = await staffApi.createBusiness({ businessId: createdBusinessId, name: name.trim(), imagePlanTier: tier });
        createdBusinessId = result.data.businessId;
        setBusinessId(createdBusinessId);
      }
      if (!pageCreated) {
        await staffApi.createMainPage(createdBusinessId, {
          pageId: `page-${crypto.randomUUID()}`, title: pageTitle.trim(), slug: slug.trim(),
          language: locale, templateId: "profile-default", initialProfile: { businessName: name.trim() }, timezone: timezone.trim(), businessTypePresetId: presetId,
        // Added meanwhile from the business's own screen, or by a first try that did succeed.
        }).catch((error: unknown) => { if (failed(error, locale).code !== "main_page_exists") throw error; });
        mainPageReady = true;
        setPageCreated(true);
      }
      if (email && !invitationCreated) {
        const key = invitationKey || crypto.randomUUID();
        setInvitationKey(key);
        // A newly created business starts at grant revision 1. Reuse the same key on retry
        // so a delivery failure can safely replay the existing invitation operation.
        const invitation = await staffApi.issueOwnerInvitation(createdBusinessId, { email, expectedGrantRevision: 1, idempotencyKey: key });
        if (invitation.data.deliveryStatus !== "sent") {
          setStatus(locale === "ar" ? "تم إعداد النشاط والصفحة وتسجيل الدعوة، لكن لم يتأكد وصول البريد. أعد المحاولة لإرسالها." : "Business and page created; the invitation is recorded, but email delivery is unconfirmed. Retry to send it.");
          return;
        }
        setInvitationCreated(true);
      }
      setComplete(true);
      setStatus(locale === "ar" ? (email ? "تم إعداد النشاط وصفحته الرئيسية وإرسال دعوة المالك." : "تم إعداد النشاط وصفحته الرئيسية.") : (email ? "Business and main page created; owner invitation sent." : "Business and main page created."));
    } catch (error) {
      const { code, message } = failed(error, locale);
      if (!mainPageReady && /^(slug_reserved|invalid_slug)$/.test(code)) {
        setStatus(locale === "ar" ? "عنوان الصفحة مستخدم أو غير صالح. اختر عنوانًا آخر ثم أعد المحاولة." : "That page address is taken or not valid. Choose another address and try again.");
        return;
      }
      setStatus(mainPageReady
        ? locale === "ar" ? "تم إنشاء النشاط وصفحته الرئيسية، لكن تعذر إرسال دعوة المالك. أعد المحاولة لإكمال الدعوة." : "Business and main page created, but the owner invitation could not be completed. Retry to finish the invitation."
        : businessId ? locale === "ar" ? "تم إنشاء النشاط، لكن تعذر إعداد الصفحة الرئيسية. أعد المحاولة للمتابعة." : "Business created, but its main page could not be set up. Retry to continue." : message
      );
    }
    finally { setPending(false); if (createdBusinessId) onChanged(); }
  }
  return <form className="grid gap-4" onSubmit={submit}>
    <label className="grid gap-2 text-sm font-medium" htmlFor="new-business-name">{locale === "ar" ? "اسم النشاط التجاري" : "Business name"}<Input id="new-business-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={200} autoComplete="organization" disabled={Boolean(businessId)} /></label>
    {!businessId && <fieldset className="grid gap-2"><legend className="text-sm font-medium">{locale === "ar" ? "خطة الصور" : "Image plan"}</legend><div className="flex flex-wrap gap-2">{(["T1", "T2", "T3", "T4"] as const).map((value) => <label key={value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm focus-within:ring-2 focus-within:ring-ring ${tier === value ? "border-primary bg-muted" : "border-input"}`}><input type="radio" name="new-business-tier" value={value} checked={tier === value} onChange={() => { setTier(value); setTierTouched(true); }} />{planTierLabel(value, locale)}</label>)}</div></fieldset>}
    <div className="grid gap-3 border-t pt-4"><h3 className="text-sm font-semibold">{locale === "ar" ? "الصفحة الرئيسية" : "Main page"}</h3>
      <label className="grid gap-2 text-sm font-medium" htmlFor="new-business-type">{locale === "ar" ? "نوع النشاط" : "Business type"}<select id="new-business-type" value={presetId} onChange={(event) => chooseType(event.target.value)} required={!pageCreated} disabled={pageCreated} className="h-11 rounded-md border bg-background px-3 text-sm font-normal"><option value="">{locale === "ar" ? "اختر النوع" : "Choose a type"}</option>{Object.entries(presetNames).map(([id, name]) => <option key={id} value={id}>{locale === "ar" ? name.ar : name.en}</option>)}</select></label>
      {!businessId && suggestedTier && <p className="text-xs text-muted-foreground" role="status">{suggestedTier === "T1"
        ? (locale === "ar" ? "هذا النوع بلا قائمة منتجات ولا سلة، فيبدأ على الفئة 1." : "This type has no catalog and no cart, so it starts on Tier 1.")
        : (locale === "ar" ? `قائمة المنتجات والسلة تبدآن من ${planTierLabel(suggestedTier, locale)}.` : `Its catalog and cart start at ${planTierLabel(suggestedTier, locale)}.`)}
        {tier !== suggestedTier && (locale === "ar" ? ` الفئة المختارة: ${planTierLabel(tier, locale)}.` : ` Chosen: ${planTierLabel(tier, locale)}.`)}</p>}
      <label className="grid gap-2 text-sm font-medium" htmlFor="new-main-page-title">{locale === "ar" ? "اسم الصفحة" : "Page title"}<Input id="new-main-page-title" value={pageTitle} onChange={(event) => setPageTitle(event.target.value)} required maxLength={200} disabled={pageCreated} /></label>
      <label className="grid gap-2 text-sm font-medium" htmlFor="new-main-page-slug">{locale === "ar" ? "الرابط المختصر" : "Page slug"}<Input id="new-main-page-slug" value={slug} onChange={(event) => setSlug(event.target.value)} required maxLength={80} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" autoCapitalize="none" disabled={pageCreated} /><span className="text-xs text-muted-foreground">{locale === "ar" ? "أحرف لاتينية صغيرة وأرقام وواصلات فقط." : "Lowercase letters, numbers and hyphens."}</span></label>
      <label className="grid gap-2 text-sm font-medium" htmlFor="new-business-timezone">{locale === "ar" ? "المنطقة الزمنية" : "Business timezone"}<Input id="new-business-timezone" value={timezone} onChange={(event) => setTimezone(event.target.value)} required placeholder="Africa/Cairo" disabled={pageCreated} /></label>
    </div>
    <div className="grid gap-2 border-t pt-4">
      <h3 className="text-sm font-semibold">{locale === "ar" ? "دعوة المالك" : "Owner invitation"}</h3>
      <label className="grid gap-2 text-sm font-medium" htmlFor="new-owner-email">{locale === "ar" ? "البريد الإلكتروني للمالك (اختياري)" : "Owner email (optional)"}<Input id="new-owner-email" type="text" inputMode="email" autoComplete="email" value={ownerEmail} onChange={(event) => setOwnerEmail(event.target.value)} maxLength={320} disabled={Boolean(invitationKey) || invitationCreated || complete} /><span className="text-xs text-muted-foreground">{locale === "ar" ? "إذا أضفت بريداً، سيرسل النظام دعوة المالك بعد إنشاء الصفحة الرئيسية." : "If provided, the invitation is sent after the main page is created."}</span></label>
    </div>
    {status && <p className="text-sm" role="status">{status}</p>}
    <Button type="submit" size="touch" disabled={pending || complete || (!businessId && !name.trim()) || (!pageCreated && (!pageTitle.trim() || !slug.trim() || !timezone.trim() || !presetId))}><Building2 aria-hidden="true" />{pending ? (locale === "ar" ? "جارٍ الإعداد…" : "Setting up…") : locale === "ar" ? complete ? "تم إعداد النشاط" : pageCreated ? "إعادة محاولة الدعوة" : businessId ? "إعادة محاولة الصفحة الرئيسية" : "إنشاء النشاط والصفحة" : complete ? "Setup complete" : pageCreated ? "Retry owner invitation" : businessId ? "Retry main page" : "Create business and page"}</Button>
    {!pending && !complete && <StillNeeded locale={locale} items={[
      !businessId && !name.trim() && (locale === "ar" ? "اسم النشاط التجاري" : "business name"),
      !pageCreated && !presetId && (locale === "ar" ? "نوع النشاط" : "business type"),
      !pageCreated && !pageTitle.trim() && (locale === "ar" ? "اسم الصفحة" : "page title"),
      !pageCreated && !slug.trim() && (locale === "ar" ? "الرابط المختصر" : "page slug"),
      !pageCreated && !timezone.trim() && (locale === "ar" ? "المنطقة الزمنية" : "business timezone"),
    ]} />}
    {businessId && <Button type="button" size="touch" variant="outline" disabled={pending} onClick={onAnother}>{locale === "ar" ? "بدء نشاط آخر" : "Start another business"}</Button>}
  </form>;
}

const branchesLabel = (count: number | undefined, ar: boolean) => count === undefined ? `— ${ar ? "فروع" : "branches"}`
  : ar ? arCount(count, ["فرع واحد", "فرعان", "فروع", "فرعًا"]) : enCount(count, "branch", "branches");

export function BusinessDirectory() {
  const locale = useLocale(); const ar = locale === "ar";
  const labels = staffLabels[locale].directory;
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [newRound, setNewRound] = useState(0);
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
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="grid gap-0.5"><h1 className="text-xl font-semibold tracking-tight">{labels.title}</h1><p className="text-sm text-muted-foreground">{labels.description}</p></div><Button type="button" variant="outline" onClick={() => { document.getElementById("new-business")?.scrollIntoView({ behavior: "auto", block: "start" }); document.getElementById("new-business-name")?.focus(); }}><FilePlus2 aria-hidden="true" />{labels.newBusiness}</Button></div>
    <Card><CardHeader><CardTitle>{ar ? "النشاطات التجارية" : "Businesses"}</CardTitle><CardDescription>{ar ? "نتائج من دليل الفريق المصرح به." : "Results from the staff-authorized directory."}</CardDescription></CardHeader><CardContent className="grid min-w-0 grid-cols-1 gap-4">
      <label className="relative block max-w-lg" htmlFor="staff-business-search"><Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-muted-foreground" aria-hidden="true" /><Input id="staff-business-search" className="ps-9" placeholder={ar ? "الاسم أو النشاط…" : "Search businesses…"} value={query} onChange={(event) => setQuery(event.target.value)} type="search" /></label>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />{ar ? "عرض الأنشطة المؤرشفة" : "Show archived businesses"}</label>
      <AsyncRegion state={state} onRetry={reload} empty={directoryEmpty}>
        {() => records.length === 0 ? directoryEmpty : <>
          <ul className="grid min-w-0 grid-cols-1 gap-2 md:hidden" aria-label={ar ? "نتائج الأعمال" : "Business results"}>{records.map((business) => <li key={business.businessId} className="flex min-h-11 items-center justify-between gap-3 border-b py-3 last:border-0"><div className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><Building2 aria-hidden="true" className="size-4" /></span><div className="min-w-0"><Link dir="auto" to={`/business/${encodeURIComponent(business.businessId)}`} className="block truncate text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{business.name}</Link><p className="truncate text-xs text-muted-foreground">{business.ownerEmail ?? business.businessId}</p></div></div><div className="grid shrink-0 justify-items-end gap-1"><Badge variant={business.status === "active" ? "default" : "outline"}>{businessStatusLabel(business.status ?? "unknown", locale)}</Badge><span className="text-xs text-muted-foreground">{branchesLabel(business.branchCount, ar)}</span></div></li>)}</ul>
          <div className="hidden min-w-0 overflow-x-auto md:block" role="region" aria-label={ar ? "نتائج الأعمال" : "Business results"} tabIndex={0}><DataGrid table={table} recordCount={records.length} tableLayout={{ dense: true, headerBackground: true }} tableClassNames={{ base: "min-w-[720px]" }}><DataGridContainer><DataGridTable /></DataGridContainer><DataGridPagination rowsPerPageLabel={ar ? "صفوف لكل صفحة" : "Rows per page"} previousPageLabel={ar ? "الصفحة السابقة" : "Previous page"} nextPageLabel={ar ? "الصفحة التالية" : "Next page"} info={ar ? "{from}–{to} من {count}" : "{from}–{to} of {count}"} /></DataGrid></div>
        </>}
      </AsyncRegion>
    </CardContent></Card>
    <Card id="new-business"><CardHeader><CardTitle>{ar ? "بدء نشاط تجاري" : "Start a business"}</CardTitle><CardDescription>{ar ? "إنشاء النشاط يتطلب صلاحية التعديل؛ إعداد الصفحة الأولى والقالب يأتيان بعد ذلك." : "Business creation requires edit access. First-page and template setup follow as separate steps."}</CardDescription></CardHeader><CardContent><CreateBusiness key={newRound} onChanged={reload} onAnother={() => { sessionStorage.removeItem(newBusinessSetupKey); setNewRound(newRound + 1); }} /></CardContent></Card>
  </div>;
}
