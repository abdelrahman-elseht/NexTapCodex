import { ownerRequest, ownerGet, ownerPath, ownerRaw } from "../api";
import { labels, pathFor, asError, PageHeader, Frame } from "../ui";
// Owner route screen; route behavior and markup are kept local to this module.
// Owns owner workspace navigation and route composition; feature APIs and screens live in this module.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";

import { Button } from "@/apps/shared/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/apps/shared/components/ui/dropdown-menu";


import type { ContextProps, Lead } from "../types";
import { mayUse, type Access } from "../destinations";
import { dateClockTime, zoneWords } from "@/apps/shared/clock";
import { Input } from "@/apps/shared/components/ui/input";

/** The earliest day the Worker lists, on the café's calendar (routes/owner.ts, resolveLeadFilter): 7 days before today. */
export const earliestLeadDay = (today: string): string => new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);

/** Why the Worker would refuse the picked days, in the owner's words; empty when it takes them. */
export function leadDaysProblem(from: string, through: string, today: string, locale: "en" | "ar"): string {
  if (!from || !through) return "";
  const earliest = earliestLeadDay(today);
  if (from < earliest || through < earliest || from > today || through > today) {
    const named = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${earliest}T00:00:00Z`));
    return locale === "en" ? `Only the last 7 days can be picked: from ${named} to today.` : `يمكن اختيار آخر 7 أيام فقط: من ${named} حتى اليوم.`;
  }
  if (through < from) return locale === "en" ? "Choose a start date on or before the end date." : "اختر تاريخ بداية لا يأتي بعد تاريخ النهاية.";
  if (Date.parse(`${through}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > 6 * 86_400_000) return locale === "en" ? "Pick up to seven days." : "اختر سبعة أيام على الأكثر.";
  return "";
}

export default function Leads({ businessId, pageId, locale, access = null }: ContextProps & { access?: Access }) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [sources, setSources] = useState<
    Array<{ formId: string; label: string }>
  >([]);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [formId, setFormId] = useState("");
  // The days are the café's, not the phone's: empty until the first read names them.
  const [fromDay, setFromDay] = useState("");
  const [throughDay, setThroughDay] = useState("");
  const [cafe, setCafe] = useState<{ timeZone: string; today: string }>();
  const [pending, setPending] = useState("");
  const [fieldLabels, setFieldLabels] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [deleteState, setDeleteState] = useState("idle"); // told to lessons (help/)
  function queryString() {
    const params = new URLSearchParams(fromDay && throughDay
      ? { limit: "100", fromUtcDay: fromDay, throughUtcDay: throughDay }
      : { limit: "100", lastDays: "7" });
    if (search) params.set("search", search);
    if (formId) params.set("formId", formId);
    return params.toString();
  }
  function exportQueryString() {
    const params = new URLSearchParams(fromDay && throughDay ? { fromUtcDay: fromDay, throughUtcDay: throughDay } : {});
    if (search) params.set("search", search);
    if (formId) params.set("formId", formId);
    return params.toString();
  }
  const daysProblem = cafe ? leadDaysProblem(fromDay, throughDay, cafe.today, locale) : "";
  async function load(query = queryString()) {
    setLoading(true);
    setError(null);
    try {
      const [result, form] = await Promise.all([
        ownerGet<{
          sources: Array<{ formId: string; label: string }>;
          leads: Lead[];
          timeZone: string;
          today: string;
          days?: { from: string; through: string };
        }>(businessId, pageId, `/leads?${query}`),
        // Field labels for the owner; leads are stored by generated field keys. Without the form the keys are shown.
        ownerGet<{ fields: Array<{ name: string; label: string }> }>(businessId, pageId, "/wifi-form").catch(() => ({ fields: [] })),
      ]);
      setSources(result.sources);
      setLeads(result.leads);
      setCafe({ timeZone: result.timeZone, today: result.today });
      if (result.days) { setFromDay(result.days.from); setThroughDay(result.days.through); }
      setFieldLabels(Object.fromEntries(form.fields.map((field) => [field.name, field.label.trim() || field.name])));
    } catch (e) {
      setError(asError(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [businessId, pageId]);
  async function exportCsv() {
    try {
      const blob = await ownerRaw(
        businessId,
        pageId,
        `/leads.csv?${exportQueryString()}`,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "wifi-leads.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setNotice(asError(e).message);
    }
  }
  return (
    <div data-testid="owner-main" data-page="owner-leads">
      <PageHeader
        title={labels[locale].leads}
        description={
          locale === "en"
            ? "People who filled in your Wi-Fi form. Old, expired sign-ups are not shown."
            : "من ملأوا نموذج الواي فاي في صفحتك. لا تظهر التسجيلات القديمة المنتهية."
        }
        actions={
          <Button
            type="button"
            variant="outline"
            data-quick-action="export-leads"
            data-help="leads.export"
            onClick={() => void exportCsv()}
          >
            {locale === "en" ? "Export CSV" : "تصدير CSV"}
          </Button>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5" data-help="tour.leads.filters">
        <label className="grid gap-1 text-sm">
          {locale === "en" ? "Search text" : "بحث نصي"}
          <Input
            aria-label={locale === "en" ? "Search leads" : "البحث في العملاء"}
            placeholder={
              locale === "en" ? "Search submitted text" : "البحث في النص المرسل"
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="grid gap-1 text-sm">
          <span>{locale === "en" ? "Source" : "المصدر"}</span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  size="touch"
                  variant="outline"
                  className="w-full justify-between"
                  aria-label={locale === "en" ? "Lead source" : "مصدر العميل"}
                />
              }
            >
              {sources.find((source) => source.formId === formId)?.label ??
                (locale === "en" ? "All Wi-Fi forms" : "كل نماذج Wi-Fi")}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  {locale === "en" ? "Capture source" : "مصدر التسجيل"}
                </DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setFormId("")}>
                  {locale === "en" ? "All Wi-Fi forms" : "كل نماذج Wi-Fi"}
                </DropdownMenuItem>
                {sources.map((source) => (
                  <DropdownMenuItem
                    key={source.formId}
                    onClick={() => setFormId(source.formId)}
                  >
                    {source.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <label className="grid gap-1 text-sm">
          {locale === "en" ? "From" : "من"}
          <Input
            type="date"
            aria-label={locale === "en" ? "From date" : "تاريخ البداية"}
            value={fromDay}
            min={cafe && earliestLeadDay(cafe.today)}
            max={throughDay}
            onChange={(e) => setFromDay(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          {locale === "en" ? "Through" : "إلى"}
          <Input
            type="date"
            aria-label={locale === "en" ? "Through date" : "تاريخ النهاية"}
            value={throughDay}
            min={fromDay || (cafe && earliestLeadDay(cafe.today))}
            max={cafe?.today}
            onChange={(e) => setThroughDay(e.target.value)}
          />
        </label>
        <Button
          type="button"
          size="touch"
          variant="outline"
          disabled={!fromDay || !throughDay || Boolean(daysProblem)}
          onClick={() => void load()}
        >
          <Search aria-hidden="true" />
          {locale === "en" ? "Apply filters" : "تطبيق المرشحات"}
        </Button>
        {daysProblem && <p role="alert" className="text-sm text-destructive sm:col-span-2 xl:col-span-5">{daysProblem}</p>}
        <p className="text-xs text-muted-foreground sm:col-span-2 xl:col-span-5">
          {locale === "en"
            ? "Pick up to seven days. Only visitors of this page are listed."
            : "اختر حتى سبعة أيام. تظهر هنا زيارات هذه الصفحة فقط."}
          {cafe && ` ${locale === "en" ? `Days and times are ${zoneWords(cafe.timeZone, "en")}.` : `الأيام والأوقات ${zoneWords(cafe.timeZone, "ar")}.`}`}
        </p>
      </div>
      {notice && (
        <p role="status" className="mb-3 text-sm">
          {notice}
        </p>
      )}
      <Frame title={locale === "en" ? "Recent leads" : "العملاء الأحدث"} data-help="tour.leads.list">
        {loading ? (
          <LoadingState label={locale === "ar" ? "جارٍ تحميل العملاء المحتملين" : "Loading leads"} />
        ) : error ? (
          <ErrorState
            error={{ code: "leads_load_failed", message: error.message }}
            onRetry={() => void load()}
          />
        ) : !leads.length ? (
          <div data-help="leads.empty"><EmptyState
            title={locale === "en" ? "No active leads" : "لا يوجد عملاء نشطون"}
            description={
              locale === "en"
                ? "Check that the form is turned on in Wi-Fi setup."
                : "تأكد من تشغيل النموذج في إعداد الواي فاي."
            }
            action={mayUse("wifi", access) ? (
              <Link
                className="text-sm font-medium underline underline-offset-4"
                to={pathFor(businessId, pageId, "wifi")}
              >
                {labels[locale].wifi}
              </Link>
            ) : undefined}
          /></div>
        ) : (
          <div className="overflow-x-auto" data-help="leads.list">
            <div>
              <div className="hidden grid-cols-[minmax(0,1fr)_12rem_8rem] gap-3 border-b pb-2 text-xs font-medium text-muted-foreground sm:grid">
                <span>
                  {locale === "en" ? "Submitted fields" : "الحقول المرسلة"}
                </span>
                <span>{locale === "en" ? "Received" : "تاريخ الاستلام"}</span>
                <span>{locale === "en" ? "Action" : "الإجراء"}</span>
              </div>
              {leads.map((lead) => (
                <div
                  key={lead.id}
                  className="grid gap-2 border-b py-3 text-sm sm:grid-cols-[minmax(0,1fr)_12rem_8rem] sm:gap-3"
                >
                  <div className="grid gap-1">
                    {Object.entries(lead.values).map(([key, value]) => (
                      <p key={key} className="break-words">
                        <span className="text-muted-foreground">{fieldLabels[key] ?? key}: </span>
                        {value}
                      </p>
                    ))}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {dateClockTime(lead.createdAt, locale, { day: "numeric", month: "short" }, cafe?.timeZone)}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="justify-self-start"
                    onClick={() => { setDeleteState("idle"); setPending(lead.id); }}
                  >
                    {locale === "en" ? "Delete" : "حذف"}
                  </Button>
                  {pending === lead.id && (
                    <div
                      className="flex flex-wrap items-center gap-2 bg-muted p-3 sm:col-span-3"
                      role="alert"
                    >
                      <span className="text-sm">
                        {locale === "en"
                          ? "Delete this sign-up for good?"
                          : "هل تريد حذف هذا التسجيل نهائياً؟"}
                      </span>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        data-help="leads.confirm"
                        onClick={async () => {
                          setDeleteState("saving");
                          try {
                            await ownerRequest(
                              ownerPath(
                                businessId,
                                pageId,
                                `/leads/${encodeURIComponent(lead.id)}`,
                              ),
                              { method: "DELETE" },
                            );
                            setPending("");
                            setDeleteState("saved");
                            await load();
                          } catch (e) {
                            setDeleteState("failed");
                            setNotice(asError(e).message);
                          }
                        }}
                      >
                        {locale === "en" ? "Confirm delete" : "تأكيد الحذف"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setPending("")}
                      >
                        {locale === "en" ? "Cancel" : "إلغاء"}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </Frame>
      <span hidden data-help-report="leads.confirm" data-help-state={deleteState} />
    </div>
  );
}

