// Owns Home's "Changes not published" line and its Publish: the same publish as the page editor's (live-editor/publish.ts),
// with the same one notice before ordering times start. Loaded only when changes wait. Excludes what waits (../overview.tsx).
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { PublishingLabel, useSlowPublish, slowPublishText } from "../../publish-feedback";
import { pathFor } from "../../ui";
import { sendUnsent } from "../../unsent-page";
import { publishEverything, publishIssueFrom } from "../live-editor/publish";
import { useOrderTimesNotice } from "../live-editor/order-times-notice";
import type { Locale } from "./texts";

type Props = { businessId: string; pageId: string; locale: Locale; draftRevision: number; waiting: boolean;
  /** Home reads again: after a publish, and after one that failed because the page changed elsewhere. */
  onDone: () => Promise<void> };

export default function PublishLine({ businessId, pageId, locale, draftRevision, waiting, onDone }: Props) {
  const en = locale === "en";
  const navigate = useNavigate();
  const editor = pathFor(businessId, pageId, "pages");
  const [state, setState] = useState<"idle" | "publishing" | "published">("idle");
  const [problem, setProblem] = useState("");
  const slow = useSlowPublish(state === "publishing");
  // The times are changed in the page editor.
  const notice = useOrderTimesNotice({ businessId, pageId, locale, flush: async () => {}, onChangeTimes: () => navigate(editor) });

  async function publish() {
    setState("publishing"); setProblem("");
    // A change to the page still waiting on this phone goes first: an older page is never published without saying so.
    const waited = await sendUnsent(businessId, pageId);
    if (waited === false) {
      setProblem(en ? "Nothing was published. A change on Your page isn't saved yet." : "لم يُنشر شيء. يوجد تعديل في «صفحتك» لم يُحفظ بعد.");
      setState("idle");
      return;
    }
    try {
      await publishEverything(businessId, pageId, waited ?? draftRevision);
      await onDone();
      setState("published");
      return;
    } catch (error) {
      const issue = publishIssueFrom(error, locale);
      setProblem(issue.missingSections.length
        ? (en ? "Your page is not ready to publish. Open Your page to see what is missing." : "صفحتك ليست جاهزة للنشر. افتح «صفحتك» لترى الناقص.")
        : issue.message);
      setState("idle");
    }
    await onDone();
  }
  // "Published" stands until a later read finds new changes.
  const done = state === "published" && !waiting;
  if (!waiting && state === "idle" && !problem) return null;

  return (
    <div className="grid gap-2 border-t pt-4" data-testid="home-changes">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base font-medium" role="status">{done ? (en ? "Published" : "تم النشر") : en ? "Changes not published" : "تغييرات لم تُنشر"}</p>
        {!done && (
          <Button type="button" variant="secondary" size="touch" className="min-w-24" disabled={state === "publishing" || notice.checking}
            onClick={() => void notice.guard(() => void publish())}>
            {state === "publishing" ? <PublishingLabel locale={locale} /> : en ? "Publish" : "انشر"}
          </Button>
        )}
      </div>
      {slow && <p className="text-sm text-muted-foreground">{slowPublishText(locale)}</p>}
      {problem && (
        <div className="grid justify-items-start gap-1 text-sm">
          <p role="alert" className="text-destructive">{problem}</p>
          <Button variant="link" className="h-auto min-h-11 px-0" nativeButton={false} render={<Link to={editor} />}>{en ? "Open Your page" : "افتح «صفحتك»"}</Button>
        </div>
      )}
      {notice.sheet}
    </div>
  );
}
