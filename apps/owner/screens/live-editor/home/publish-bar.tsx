// Owns the bottom of the Pages lists: what waits to be published, the one Publish button, what a publish answered, and
// the questions a save can ask (another phone changed the page). The button is there only while something waits.
// Someone who may not publish gets no button, only who has to publish it. It is under "See my page" too. The offers window can ring Publish: the rest of the screen dims, as in a lesson, until
// the next tap or key. Excludes publishing itself (../publish.ts, ../use-profile-draft.ts).
import { useEffect, useRef, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { PublishingLabel, slowPublishText } from "@/apps/owner/publish-feedback";
import { pick, type Locale } from "../copy";
import { sectionTitle } from "../editors/section-editor";
import type { PublishIssue } from "../publish";
import type { SaveStatus } from "../use-profile-draft";
import { savedWords } from "./part-values";

export type PublishBarProps = {
  locale: Locale;
  status: SaveStatus;
  /** Saved changes customers do not see yet. */
  waiting: boolean;
  neverPublished: boolean;
  /** The part saved last on this visit. */
  savedSection: string | null;
  publishing: boolean;
  slow: boolean;
  publishState: "idle" | "publishing" | "published" | "failed";
  issue: PublishIssue | null;
  notice: string;
  conflict: boolean;
  liveUrl: string | null;
  onPublish: () => void;
  /** False for a helper without "Publish changes": the server refuses their publish. */
  canPublish?: boolean | undefined;
  /** What has to be done before Publish can work, said while the button waits. */
  before?: string | undefined;
  /** Point Publish out, after "Show me the Publish button". */
  ring?: boolean | undefined;
  onRingDone?: (() => void) | undefined;
  /** A quieter button that sits above Publish. */
  extra?: ReactNode;
  /** Only why a save did not happen and what to do about it, for a footer that has its own main button. */
  problemOnly?: boolean;
  onOpen: (section: string) => void;
  onKeepMine: () => void;
  onTakeLatest: () => void;
  onDismiss: () => void;
  /** The last change on this screen can be taken back (screens that save by themselves). */
  onUndo?: (() => void) | undefined;
  /** What the line beside Undo says instead of the usual "Saved", such as "Removed.". */
  savedText?: string | undefined;
  /** A failed save can be sent again (screens with no window whose button does it). */
  onRetry?: (() => void) | undefined;
};

export function PagePublishBar(props: PublishBarProps) {
  const { locale, status, waiting, publishing, publishState, issue, notice, conflict, liveUrl, ring, onRingDone, canPublish = true } = props;
  const publish = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!ring) return;
    publish.current?.focus();
    const done = () => onRingDone?.();
    document.addEventListener("keydown", done);
    return () => document.removeEventListener("keydown", done);
  }, [ring]);
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const published = publishState === "published" && !waiting;
  // "Your page is published." is this bar's own line; other notices say why something was not saved.
  const problem = publishState === "published" ? "" : notice;
  const show = waiting || publishing || published || Boolean(issue) || Boolean(problem) || conflict || status === "saving";
  // Read by a screen reader, and by the lesson that would otherwise wait for a Publish button.
  if (!show) return <span className="sr-only m-0" data-help="pages.live">{t("Nothing new to publish.", "لا يوجد جديد للنشر.")}</span>;
  const saved = savedWords(props.savedSection, locale);
  const undo = status === "saving" || status === "error" ? undefined : props.onUndo;
  const line = status === "saving" ? t("Saving…", "جارٍ الحفظ…")
    : status === "error" ? t("Not saved yet", "لم يُحفظ بعد")
      : undo ? props.savedText ?? t("Saved. Customers don't see it yet.", "تم الحفظ. العملاء لا يرونه بعد.")
      : !canPublish ? `${saved ? `${saved} ` : ""}${t("Someone who can publish has to publish it.", "يلزم أن ينشره من له صلاحية النشر.")}`
      : props.neverPublished ? t("Your page is not online yet. Publish it for customers to see it.", "صفحتك ليست على الإنترنت بعد. انشرها ليراها العملاء.")
        : saved ? `${saved} ${t("Customers see it after you publish.", "يراه العملاء بعد النشر.")}`
          : t("You have changes customers don't see yet.", "عندك تعديلات لم يرها العملاء بعد.");
  const trouble = (problem || conflict) && (
    <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-2 text-sm">
      {/* Wide buttons drop to their own line instead of squeezing the words into a column. */}
      <span className="min-w-48 flex-1">
        {status === "error" && !conflict && <strong className="block">{t("Not saved yet", "لم يُحفظ بعد")}</strong>}
        {problem}
      </span>
      {conflict ? (
        <>
          <Button type="button" className="min-h-11" onClick={props.onKeepMine}>{t("Keep my change", "احتفظ بتعديلي")}</Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={props.onTakeLatest}>{t("Use the other version", "استخدم النسخة الأخرى")}</Button>
        </>
      ) : status === "error" && props.onRetry ? (
        <Button type="button" variant="outline" className="min-h-11" onClick={props.onRetry}>{t("Try again", "حاول مرة أخرى")}</Button>
      ) : (
        <Button type="button" variant="ghost" className="min-h-11" onClick={props.onDismiss}>{t("Close", "إغلاق")}</Button>
      )}
    </div>
  );
  if (props.problemOnly) return trouble || null;
  return (
    <div className="shrink-0 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]" data-testid="page-bar">
      <div className="mx-auto grid w-full max-w-[430px] gap-2">
        {issue && (
          <div role="alert" className="grid gap-2 text-sm text-destructive">
            <p>{issue.message}</p>
            {issue.missingSections.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {issue.missingSections.map((section) => (
                  <Button key={section} type="button" variant="outline" className="min-h-11" onClick={() => props.onOpen(section)}>
                    {section === "contact-actions" ? t("Phone and links", "الأرقام والروابط") : sectionTitle(section, locale, false)}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
        {trouble}
        {props.slow && <p role="status" className="text-center text-sm">{slowPublishText(locale)}</p>}
        {published ? (
          <div data-help="pages.publish" data-help-state="published" className="grid justify-items-center gap-1 text-sm">
            <p role="status" className="flex items-center gap-2 font-semibold"><Check aria-hidden="true" className="size-4" />{t("Your page is live.", "صفحتك على الإنترنت.")}</p>
            {liveUrl && (
              <a href={liveUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
                {t("Open my page", "افتح صفحتي")}
              </a>
            )}
          </div>
        ) : (waiting || publishing || status === "saving") && (
          <>
            {/* A failed save says "Not saved yet" above, with why. */}
            {!issue && !conflict && !(status === "error" && problem) && (
              <div className="flex items-center justify-center gap-2">
                <p role="status" aria-live="polite" className="text-center text-sm text-balance text-muted-foreground">
                  {(saved || undo) && status !== "saving" && status !== "error" && (undo || !canPublish || !props.neverPublished) && <Check aria-hidden="true" className="me-1.5 inline size-4 align-text-bottom" />}
                  <span data-help={canPublish || status === "saving" || status === "error" ? undefined : "pages.ask-publisher"}>{line}</span>
                </p>
                {undo && <Button type="button" variant="link" className="min-h-11 shrink-0 px-1 font-semibold underline" data-help="identity.undo" onClick={undo}>{t("Undo", "تراجع")}</Button>}
              </div>
            )}
            {canPublish && props.before && !issue && <p role="status" className="text-center text-sm text-balance text-destructive">{props.before}</p>}
            {props.extra}
            {/* Takes the next tap, over the preview frame too (its own taps never reach this document). */}
            {canPublish && ring && <div aria-hidden="true" data-testid="publish-ring-catcher" className="fixed inset-0 z-[59]" onClick={onRingDone} />}
            {canPublish && (
              <Button ref={publish} type="button" size="touch-lg" data-help="pages.publish" data-help-state={publishState} data-ring={ring || undefined}
                className={cn("w-full text-base font-semibold motion-reduce:transition-none", ring && "relative z-[60] shadow-[0_0_0_6px_var(--background),0_0_0_200vmax_rgb(0_0_0/0.55)]")}
                disabled={publishing} aria-busy={publishing} onClick={() => { onRingDone?.(); props.onPublish(); }}>
                {publishing ? <PublishingLabel locale={locale} /> : t("Publish", "نشر")}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
