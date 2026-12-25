/** Staff branches screen module. */
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { FilePlus2 } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { EmptyState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { staffApi } from "../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../staff-state";
import { ScreenHeader, Field, ContractNotice, StillNeeded } from "./shared";
import { PageLifecycleAction } from "./page-lifecycle";
import { NoRight, useAllowed } from "../staff-rights";
import { pageAvailabilityLabel, pageKindLabel } from "../staff-wording";

export function BranchesScreen() {
  const { businessId = "" } = useParams(); const locale = useLocale(); const ar = locale === "ar";
  const canEdit = useAllowed("edit");
  const [showArchived, setShowArchived] = useState(false);
  const [savedZone, setSavedZone] = useState("");
  const overview = useRequest((signal) => staffApi.overview(businessId, signal, showArchived), `overview:${businessId}:${showArchived}`);
  const branches = useRequest((signal) => staffApi.branches(businessId, signal, showArchived), `branches:${businessId}:${showArchived}`);
  const [title, setTitle] = useState(""); const [slug, setSlug] = useState(""); const [parentPageId, setParentPageId] = useState(""); const [templateId, setTemplateId] = useState("profile-default"); const [message, setMessage] = useState(""); const [pending, setPending] = useState(false);
  async function createBranch(event: FormEvent) { event.preventDefault(); setPending(true); setMessage(""); try { await staffApi.createBranch(businessId, { parentPageId: parentPageId.trim(), title: title.trim(), slug: slug.trim(), language: locale, templateId: templateId.trim(), initialProfile: { businessName: title.trim() } }); setMessage(ar ? `تم إنشاء الفرع «${title.trim()}».` : `Branch “${title.trim()}” created.`); setTitle(""); setSlug(""); overview.reload(); } catch (error) { setMessage(failed(error).message); } finally { setPending(false); } }
  return <div className="grid gap-6"><ScreenHeader title={ar ? "الفروع والصفحات" : "Branches & pages"} description={ar ? "إنشاء فروع وصفحات باستخدام القالب المسجل المتاح للخادم." : "Create branches and pages with a template registered by the service."} />
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />{ar ? "عرض المؤرشف" : "Show archived"}</label>
    <div className="grid gap-4 xl:grid-cols-2"><Card><CardHeader><CardTitle>{ar ? "شجرة الفروع والصفحات" : "Branch and page tree"}</CardTitle></CardHeader><CardContent className="grid gap-3"><NoRight right="edit" does={["change time zones", "بتغيير المنطقة الزمنية"]} locale={locale} /><NoRight right="publish" does={["archive or restore pages", "بأرشفة الصفحات أو استعادتها"]} locale={locale} /><Region state={overview.state} retry={overview.reload} empty={<EmptyState title={ar ? "لا توجد صفحات" : "No pages"} description={ar ? "أضف الصفحة الرئيسية أولاً." : "Add the main page first."} />}>{(data) => data.pages.length ? <ul className="grid gap-2">{data.pages.map((page) => {
      const branch = branches.state.status === "success" ? branches.state.data.branches.find((item) => item.pageId === page.pageId) : undefined;
      return <li key={page.pageId} className={`grid gap-1 border-b pb-2 last:border-0 ${page.parentPageId ? "ms-5 border-s-2 ps-3" : ""}`}><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">{page.title} <Badge variant="outline">{pageKindLabel(page.pageKind, locale)}</Badge>{page.archivedAt && <> <Badge variant="outline">{ar ? "مؤرشفة" : "Archived"}</Badge></>}</p><p className="text-xs text-muted-foreground"><bdi dir="ltr">/{page.slug}</bdi> · {pageAvailabilityLabel(page.availabilityState, locale)}</p></div><Button type="button" variant="outline" size="sm" render={<Link to={`/business/${encodeURIComponent(businessId)}/profile?pageId=${encodeURIComponent(page.pageId)}`} />}>{ar ? "فتح" : "Open"}</Button><PageLifecycleAction businessId={businessId} page={{ pageId: page.pageId, pageKind: page.pageKind, revision: page.revision, archivedAt: page.archivedAt }} businessArchived={data.business.status === "archived"} locale={locale} onSaved={() => { overview.reload(); branches.reload(); }} /></div>{branch && <BranchTimezone businessId={businessId} pageId={branch.pageId} revision={branch.draftRevision ?? page.draftRevision} timezone={branch.timezone ?? "Africa/Cairo"} locale={locale} saved={savedZone === branch.pageId} onSaved={() => { setSavedZone(branch.pageId); overview.reload(); branches.reload(); }} />}</li>;
    })}</ul> : <EmptyState title={ar ? "لا توجد صفحات" : "No pages"} description={ar ? "أضف الصفحة الرئيسية أولاً." : "Add the main page first."} />}</Region></CardContent></Card>
      <Card><CardHeader><CardTitle>{ar ? "إضافة فرع" : "Add branch"}</CardTitle><CardDescription>{ar ? "ينشئ الخادم معرّف الصفحة الفريد عند حفظ الفرع." : "The service assigns a unique page ID when the branch is created."}</CardDescription></CardHeader><CardContent><form className="grid gap-3" onSubmit={createBranch}>
        <div className="grid gap-1.5 text-sm font-medium"><label htmlFor="staff-parent-page-id">{ar ? "الصفحة الأم" : "Parent page"}</label><Select items={overview.state.status === "success" ? overview.state.data.pages.map((page) => ({ value: page.pageId, label: `${page.title} · /${page.slug}` })) : []} value={parentPageId} onValueChange={(value) => setParentPageId(value ?? "")}><SelectTrigger id="staff-parent-page-id" className="w-full"><SelectValue placeholder={ar ? "اختر الصفحة الرئيسية" : "Select a main page"} /></SelectTrigger><SelectContent>{overview.state.status === "success" && overview.state.data.pages.filter((page) => page.pageKind === "main").map((page) => <SelectItem key={page.pageId} value={page.pageId}>{page.title} · /{page.slug}</SelectItem>)}</SelectContent></Select></div>
        <Field label={ar ? "اسم الصفحة" : "Page title"} value={title} onChange={setTitle} required />
        <Field label={ar ? "الرابط" : "Slug"} value={slug} onChange={setSlug} required />
        <div className="grid gap-1.5 text-sm font-medium"><label htmlFor="staff-registered-template">{ar ? "القالب المسجل" : "Registered template"}</label><Select items={[{ value: "profile-default", label: ar ? "الملف الافتراضي" : "Default profile" }]} value={templateId} onValueChange={(value) => setTemplateId(value ?? "")}><SelectTrigger id="staff-registered-template" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="profile-default">{ar ? "الملف الافتراضي" : "Default profile"}</SelectItem></SelectContent></Select></div>
        {message && <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{message}</p>}
        <Button type="submit" disabled={!canEdit || pending || !parentPageId || !title.trim() || !slug.trim() || !templateId}><FilePlus2 aria-hidden="true" />{pending ? (ar ? "جارٍ إنشاء الفرع…" : "Creating branch…") : ar ? "إنشاء فرع" : "Create branch"}</Button>
        <NoRight right="edit" does={["add a branch", "بإضافة فرع"]} locale={locale} />
        {canEdit && !pending && <StillNeeded locale={locale} items={[!parentPageId && (ar ? "الصفحة الأم" : "parent page"), !title.trim() && (ar ? "اسم الصفحة" : "page title"), !slug.trim() && (ar ? "الرابط" : "slug")]} />}
      </form></CardContent></Card></div>
    <ContractNotice title={ar ? "تعيين المنطقة الزمنية" : "Branch timezone"} description={ar ? "تحرير المنطقة الزمنية متاح من كل صفحة فرع. القيمة الافتراضية Africa/Cairo." : "Timezone belongs to each branch page. New branches default to Africa/Cairo."} />
  </div>;
}
function BranchTimezone({ businessId, pageId, revision, timezone, locale, saved, onSaved }: { businessId: string; pageId: string; revision: number; timezone: string; locale: "en" | "ar"; saved: boolean; onSaved: () => void }) {
  const canEdit = useAllowed("edit");
  const [value, setValue] = useState(timezone); const [message, setMessage] = useState(saved ? (locale === "ar" ? "تم حفظ المنطقة الزمنية." : "Branch timezone saved.") : ""); const [pending, setPending] = useState(false); const ar = locale === "ar";
  async function save() { setPending(true); setMessage(""); try { await staffApi.saveBranchTimezone(businessId, pageId, { expectedRevision: revision, timezone: value.trim() }); setMessage(ar ? "تم حفظ المنطقة الزمنية." : "Branch timezone saved."); onSaved(); } catch (error) { setMessage(failed(error).message); } finally { setPending(false); } }
  return <div className="grid gap-2 border-s ps-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"><Field id={`timezone-${pageId}`} label={ar ? "المنطقة الزمنية" : "Branch timezone"} value={value} onChange={setValue} required help={ar ? "اسم IANA مثل Africa/Cairo." : "Use an IANA zone such as Africa/Cairo."} /><Button type="button" variant="outline" size="sm" disabled={!canEdit || pending || value.trim() === timezone} onClick={save}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : ar ? "حفظ المنطقة" : "Save timezone"}</Button>{message && <p role="status" className="text-xs text-muted-foreground sm:col-span-2">{message}</p>}</div>;
}
