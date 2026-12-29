/**
 * "Refresh pages": after an update, staff bring the new code to every live page. One page first, a look at it, then the rest; stop and
 * go back at any time. While this screen is open it asks for the next few pages itself; closed, the Worker goes on every five minutes.
 * Words per state: page-refresh-model.ts. Rules and order: domain/page-refresh-run.ts. Administrators only (the Worker checks).
 */
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { cn } from "@/apps/shared/utils";
import { EmptyState } from "@/apps/shared/data-state";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { staffApi, type StaffPageRefresh } from "../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../staff-state";
import { ConfirmSheet } from "./confirm-sheet";
import { isWorking, pages, passed, refreshReason, refreshSummary } from "./page-refresh-model";
import { ScreenHeader, StillNeeded } from "./shared";

type Action = "continue" | "stop" | "undo";
/** Wait before asking again when the Worker's own turn is on the run. */
const WAIT_MS = 5000;

export function PageRefreshScreen() {
  const locale = useLocale(); const ar = locale === "ar";
  const loaded = useRequest((signal) => staffApi.pageRefresh(signal), "page-refresh");
  const denied = loaded.state.status === "error" && loaded.state.error.code === "forbidden";
  return <div className="grid gap-5" data-testid="page-refresh">
    <ScreenHeader title={ar ? "تحديث الصفحات" : "Refresh pages"} description={ar ? "يوصل آخر تحديث من NexTap إلى كل صفحة منشورة. ما لم ينشره المالك يبقى غير منشور." : "Brings NexTap's latest update to every live page. Anything an owner hasn't published stays unpublished."} />
    {denied ? <EmptyState title={ar ? "للمسؤولين فقط" : "Administrators only"} description={ar ? "اطلب من مسؤول NexTap تشغيل التحديث." : "Ask a NexTap administrator to run the refresh."} />
      : <Region state={loaded.state} retry={loaded.reload} empty={null}>{(data) => <RefreshPanel initial={data} />}</Region>}
  </div>;
}

export function RefreshPanel({ initial }: { initial: StaffPageRefresh }) {
  const locale = useLocale(); const ar = locale === "ar";
  const [view, setView] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const run = view.run, working = isWorking(run);

  // Asks for the next pages while a run is at work; an answer with no progress means the Worker has it, so it waits a little.
  useEffect(() => {
    if (!run || !working || pending || error) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const step = () => staffApi.stepPageRefresh(run.id).then((next) => {
      if (!current) return;
      if (next.data.run?.updatedAt === run.updatedAt) timer = setTimeout(() => void step(), WAIT_MS);
      else setView(next.data);
    }).catch((cause: unknown) => { if (current) setError(failed(cause, locale).message); });
    void step();
    return () => { current = false; clearTimeout(timer); };
  }, [run, working, pending, error, locale]);

  async function send(request: () => Promise<{ data: StaffPageRefresh }>) {
    setPending(true); setError("");
    try { setView((await request()).data); } catch (cause) { setError(failed(cause, locale).message); } finally { setPending(false); }
  }
  const act = (action: Action) => run && void send(() => staffApi.actOnPageRefresh(run.id, action));
  const summary = refreshSummary(view, locale);
  const left = run ? Math.max(0, run.total - passed(run)) : 0;
  const looked = run !== null && run.refreshed + run.unchanged > 0;
  const canGoBack = run !== null && ["check", "running", "stopped", "done"].includes(run.state) && run.refreshed > 0;

  return <>
    {run && <Card>
      <CardHeader><CardTitle role="status">{summary.title}</CardTitle><CardDescription>{summary.text}</CardDescription></CardHeader>
      <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {run.state === "running" && <progress className="h-2 w-full accent-primary" max={Math.max(1, run.total)} value={passed(run)} aria-label={summary.title} />}
        {run.state === "check" && run.firstPage && (run.firstPage.url
          ? <a className={cn(buttonVariants({ size: "touch", variant: "outline", className: "max-w-full justify-self-start" }))} href={run.firstPage.url} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" />{ar ? "افتح" : "Open"} <bdi className="min-w-0 truncate">{run.firstPage.business}</bdi></a>
          : <p className="text-sm">{run.firstPage.business} · {run.firstPage.title}</p>)}
        <div className="flex flex-wrap gap-2">
          {run.state === "check" && <Button type="button" size="touch" disabled={pending} onClick={() => act("continue")}>{ar ? `تبدو سليمة، حدّث الباقي (${left})` : `It looks right, refresh the other ${left}`}</Button>}
          {run.state === "stopped" && looked && left > 0 && <Button type="button" size="touch" disabled={pending} onClick={() => act("continue")}>{ar ? `تابع الباقي (${left})` : `Go on with the other ${left}`}</Button>}
          {(run.state === "running" || run.state === "check") && <Button type="button" size="touch" variant="secondary" disabled={pending} onClick={() => act("stop")}>{ar ? "أوقف" : "Stop"}</Button>}
          {canGoBack && <Button type="button" size="touch" variant="outline" disabled={pending} onClick={() => setAsking(true)}>{ar ? "ارجع إلى النسخة القديمة" : "Go back to the old version"}</Button>}
        </div>
        {view.listed.length > 0 && <ul className="grid gap-2 text-sm">{view.listed.map((page) => <li key={page.pageId} className="rounded-lg border p-3">
          <b><bdi>{page.business}</bdi></b> · <bdi>{page.title}</bdi><br /><span className="text-muted-foreground">{refreshReason(page.reason, locale)}</span></li>)}</ul>}
      </CardContent>
    </Card>}
    {error && <div className="flex flex-wrap items-center gap-2"><p role="alert" className="text-sm text-destructive">{error}</p>
      <Button type="button" size="touch" variant="outline" onClick={() => void send(() => staffApi.pageRefresh())}>{ar ? "حدّث الحالة" : "Check again"}</Button></div>}
    {(!run || ["stopped", "done", "undone"].includes(run.state)) && <StartCard pending={pending} onStart={(pageId) => void send(() => staffApi.startPageRefresh(pageId))} />}
    <ConfirmSheet open={asking} locale={locale} destructive title={ar ? "الرجوع إلى النسخة القديمة؟" : "Go back to the old version?"} confirm={ar ? "ارجع" : "Go back"}
      onClose={() => setAsking(false)} onConfirm={() => act("undo")}>
      <p>{ar ? `يعود ما حدّثه هذا التشغيل إلى ما كان عليه (${pages(run?.refreshed ?? 0, true)}). الصفحة التي نشرها مالكها بعد ذلك تبقى كما هي.` : `What this refresh changed goes back to what guests had before (${pages(run?.refreshed ?? 0, false)}). A page its owner published since then stays as it is.`}</p>
    </ConfirmSheet>
  </>;
}

function StartCard({ pending, onStart }: { pending: boolean; onStart: (pageId: string) => void }) {
  const locale = useLocale(); const ar = locale === "ar";
  const pages = useRequest((signal) => staffApi.refreshablePages(signal), "page-refresh-pages");
  const [pageId, setPageId] = useState("");
  return <Card>
    <CardHeader><CardTitle>{ar ? "ابدأ بصفحة واحدة" : "Start with one page"}</CardTitle>
      <CardDescription>{ar ? "تتغير هذه الصفحة وحدها أولًا. بعد أن تراجعها، تختار تحديث الباقي أو الرجوع." : "Only this page changes at first. After you look at it, you choose to refresh the rest or go back."}</CardDescription></CardHeader>
    <CardContent><Region state={pages.state} retry={pages.reload} empty={null}>{(data) => data.pages.length === 0
      ? <EmptyState title={ar ? "لا توجد صفحات منشورة" : "No live pages"} description={ar ? "لا يوجد ما يُحدَّث بعد." : "There is nothing to refresh yet."} />
      : <form className="grid grid-cols-[minmax(0,1fr)] gap-3" onSubmit={(event) => { event.preventDefault(); if (pageId) onStart(pageId); }}>
        <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5 text-sm font-medium" htmlFor="page-refresh-first">{ar ? "الصفحة الأولى" : "First page"}
          <select id="page-refresh-first" value={pageId} onChange={(event) => setPageId(event.target.value)} required className="h-11 w-full min-w-0 rounded-md border bg-background px-3 text-sm font-normal">
            <option value="">{ar ? "اختر صفحة" : "Choose a page"}</option>
            {data.pages.map((page) => <option key={page.pageId} value={page.pageId}>{page.business} · {page.title} · /{page.slug}</option>)}
          </select></label>
        <Button type="submit" size="touch" className="justify-self-start" disabled={pending || !pageId}>{pending ? (ar ? "جارٍ التحديث…" : "Refreshing…") : ar ? "حدّث هذه الصفحة" : "Refresh this page"}</Button>
        <StillNeeded locale={locale} items={[!pageId && (ar ? "الصفحة الأولى" : "the first page")]} />
      </form>}</Region></CardContent>
  </Card>;
}
