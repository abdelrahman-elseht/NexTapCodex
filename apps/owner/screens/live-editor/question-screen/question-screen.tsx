// Owns the shell of a "one question" screen of Your page (ordering, About, Wi-Fi; docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md):
// the way back, the picture and the question above the answers, and at the bottom what became of the last save and the one
// Done button. Excludes the answers themselves and saving (each screen saves its own).
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { Check, ChevronLeft } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { followDone } from "../editors/done-result";
import { pick, type Locale } from "../copy";

/** What became of the screen's saves: nothing yet, on its way, stored, or not stored with the reason. */
export type SaveState = {
  status: "idle" | "saving" | "saved" | "error";
  /** Why the last save did not go through, for a save that is not the page draft's. */
  message?: string | undefined;
  retry?: (() => void) | undefined;
  /** Another phone saved first: which version stays. */
  onKeepMine?: (() => void) | undefined;
  onTakeLatest?: (() => void) | undefined;
};

/** False for a helper without "Publish changes": their save must not promise that they publish it. */
export const MayPublish = createContext(true);

export function QuestionScreen({ locale, testId, name, onBack, corner, picture, title, sub, children, foot, action, onDone, save, trouble }: {
  locale: Locale;
  testId: string;
  /** The screen's name beside the way back. */
  name?: string | undefined;
  onBack?: (() => void) | undefined;
  /** Beside the title, on a screen that is a page of its own: its "?" (TourButton in ui.tsx). */
  corner?: ReactNode;
  /** What the guest sees, or the bill, above the question. */
  picture?: ReactNode;
  title: string;
  /** Today's answer in plain words. */
  sub?: string | undefined;
  children: ReactNode;
  /** The rare things, as closed lines at the bottom. */
  foot?: ReactNode;
  /** The screen's own main button and its lines, in place of Done. */
  action?: ReactNode;
  /** Saves what is still unsaved and leaves; false keeps the screen (a box says why). */
  onDone: () => Promise<boolean>;
  save: SaveState;
  /** Why the page draft did not save and what to do about it (the Pages bar with `problemOnly`). */
  trouble?: ReactNode;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [title]);
  const mayPublish = useContext(MayPublish);
  const busy = useRef(false);
  function done() {
    if (busy.current) return;
    busy.current = true;
    const answer = onDone();
    followDone(answer);
    void answer.catch(() => false).then(() => { busy.current = false; });
  }
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid={testId} data-help="question.screen">
      {onBack && (
        <header className="flex shrink-0 items-center gap-1 px-3 pt-2">
          <Button type="button" variant="ghost" size="touch-icon" data-help="part.back" aria-label={t("Back", "رجوع")} onClick={onBack}>
            <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
          </Button>
          {name && <p className="text-lg font-semibold tracking-tight">{name}</p>}
        </header>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[430px] flex-col gap-3 px-4 py-3">
          {picture}
          <div className="grid gap-1">
            <div className="flex items-center gap-2">
              <h1 ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-2xl leading-tight font-bold tracking-tight outline-none">{title}</h1>
              {corner}
            </div>
            {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
          </div>
          {children}
          {foot && <div className="mt-auto grid divide-y border-t">{foot}</div>}
        </div>
      </div>
      <footer className="shrink-0 px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto grid w-full max-w-[430px] gap-2">
          {trouble || (save.status === "error" ? (
            <div role="alert" className="grid gap-2 text-sm text-destructive">
              {save.message && save.retry && <p className="font-semibold">{t("Not saved yet", "لم يُحفظ بعد")}</p>}
              <p>{save.message ?? t("Not saved yet", "لم يُحفظ بعد")}</p>
              {save.onKeepMine && save.onTakeLatest && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" className="min-h-11" onClick={save.onKeepMine}>{t("Keep my change", "احتفظ بتعديلي")}</Button>
                  <Button type="button" variant="outline" className="min-h-11 text-foreground" onClick={save.onTakeLatest}>{t("Use the other version", "استخدم النسخة الأخرى")}</Button>
                </div>
              )}
              {save.retry && <Button type="button" variant="outline" className="min-h-11 justify-self-start text-foreground" onClick={save.retry}>{t("Try again", "حاول مرة أخرى")}</Button>}
            </div>
          ) : save.status !== "idle" && (
            <p role="status" aria-live="polite" className="flex items-center justify-center gap-1.5 text-center text-sm text-muted-foreground">
              {save.status === "saved" && <Check aria-hidden="true" className="size-4 shrink-0" />}
              {save.status === "saving" ? t("Saving…", "جارٍ الحفظ…") : mayPublish ? t("Saved. Customers see it after you publish.", "تم الحفظ. يراه العملاء بعد النشر.")
                : t("Saved. Someone who can publish has to publish it.", "تم الحفظ. يلزم أن ينشره من له صلاحية النشر.")}
            </p>
          ))}
          {action ?? (
            <Button type="button" size="touch-lg" data-help="editor.done" className="w-full text-base font-semibold transition-transform active:scale-[0.98] motion-reduce:transition-none" onClick={done}>
              {t("Done", "تم")}
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
}
