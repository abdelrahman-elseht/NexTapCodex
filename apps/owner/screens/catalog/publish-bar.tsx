// Owns the one large button at the bottom of the Products page, which is always the next step: save what was typed, then
// publish what waits. Nothing is shown when nothing waits. The result of a publish is said above it, and "Undo" after a
// product's delete (or what a category's delete did) sits on top.
import type { ReactNode } from "react";
import { Loader2, RotateCw } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { ownerErrorText } from "../../error-text";
import { PublishingLabel } from "../../publish-feedback";
import { useOwnSignedInLine, useSignedInAgain } from "../../session";
import type { SaveState } from "./save-changes";
import type { Locale } from "./catalog-model";

/** "Not saved." and why. A helper whose access was turned off is told why by the bar below (access-off/), so the reason
 *  there only says it again (api.ts) and is left out. */
function notSavedLine(locale: Locale, reason: string): string {
  const words = locale === "en" ? "Not saved." : "لم يُحفظ.";
  return reason === ownerErrorText("access_off_save", "", locale) ? words : `${words} ${reason}`;
}

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

/** "Espresso, Flat white and 3 more". */
export function waitingLine(names: string[], locale: Locale): string {
  if (!names.length) return text(locale, "Saved changes are waiting to be published.", "تعديلات محفوظة في انتظار النشر.");
  const shown = names.slice(0, 3).join(text(locale, ", ", "، "));
  const more = names.length - 3;
  return text(locale, `Waiting to be published: ${shown}${more > 0 ? ` and ${more} more` : ""}.`, `في انتظار النشر: ${shown}${more > 0 ? ` و${more} غيرها` : ""}.`);
}

/** "Not saved yet." and, on a product's page, whose other changes go with it. */
function notSavedYet(locale: Locale, also: string[]): string {
  if (!also.length) return text(locale, "Not saved yet.", "لم يُحفظ بعد.");
  const names = also.slice(0, 2).join(text(locale, ", ", "، "));
  const more = also.length - 2;
  return text(locale, `Not saved yet. Also saves your changes to ${names}${more > 0 ? ` and ${more} more` : ""}.`, `لم يُحفظ بعد. وستُحفظ معه تعديلات: ${names}${more > 0 ? ` و${more} غيرها` : ""}.`);
}

type Props = {
  locale: Locale;
  /** What the last publish answered. */
  status: ReactNode;
  statusShown: boolean;
  /** Null: nothing typed waits to be saved. */
  /** `also`: other products this press would save too, by name. */
  save: { state: SaveState | undefined; disabled: boolean; problem: string; also?: string[]; onSave: () => void } | null;
  /** Null: nothing saved waits to be published. */
  publish: { state: string; busy: boolean; disabled: boolean; waiting: string; onPublish: () => void } | null;
  /** The one thing a product's page adds to, above Save: "+ Add to this item". */
  extra?: ReactNode;
  /** The last thing done here was a save: the line says so before what waits. */
  saved?: boolean;
  /** A delete still held: who it was, and the way back (use-held-delete.ts). `said`: another thing done that can be undone, in its own words. */
  undo?: { name: string; onUndo: () => void; said?: string } | null;
  /** Something done that cannot be taken back, in one line: where a deleted category's items went. */
  said?: string;
  /** False: this person may not publish, so the line says who has to, in the button's place (as on Your page). */
  mayPublish?: boolean;
};

export function PublishBar({ locale, status, statusShown, save, publish, extra, saved, undo, said, mayPublish = true }: Props) {
  const shown = statusShown || save !== null || publish !== null || Boolean(extra);
  // Just signed in again over this page: the save that was refused is not "failed" any more, only still to be pressed.
  const back = useSignedInAgain() && save !== null;
  useOwnSignedInLine(back);
  const saving = save?.state?.status === "saving", failed = !back && save?.state?.status === "failed";
  return <div data-pinned-bar className={shown || undo || said ? "sticky bottom-[var(--nx-bar,0px)] z-30 -mx-4 -mb-4 mt-4 sm:-mx-6 sm:-mb-6" : undefined}>
    {/* Kept in place for a screen reader, so the words are read when they appear. */}
    <div role="status">{!undo && said && <div data-testid="catalog-said" className="mx-3 mb-2 break-words rounded-xl bg-foreground px-4 py-3 text-sm font-semibold text-background shadow-lg">{said}</div>}
    {undo && <div data-help={undo.said ? undefined : "catalog.product.delete.held"} className="mx-3 mb-2 flex items-center gap-3 rounded-xl bg-foreground py-2 pe-2 ps-4 text-background shadow-lg">
      <span className="min-w-0 flex-1 break-words text-sm font-semibold">{undo.said ?? text(locale, `${undo.name} deleted`, `تم حذف «${undo.name}»`)}</span>
      <Button type="button" variant="ghost" size="touch" data-testid={undo.said ? "undo-add" : "undo-delete"} className="shrink-0 bg-background/15 font-semibold text-background hover:bg-background/25 hover:text-background" onClick={undo.onUndo}>{text(locale, "Undo", "تراجع")}</Button>
    </div>}</div>
    <div className={shown ? "border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6" : undefined} data-testid="catalog-bar">
    {status}
    {extra && <div className={save || publish ? "mb-2" : undefined}>{extra}</div>}
    {save ? <div className="grid gap-1.5">
      <p aria-live="polite" className={cn("text-center text-sm", failed || save.problem ? "text-destructive" : "text-muted-foreground")}>
        {save.problem || (back ? text(locale, "Signed in again. Press Save changes.", "تم تسجيل الدخول. اضغط «حفظ التغييرات».")
          : save.state?.status === "failed" ? notSavedLine(locale, save.state.reason) : notSavedYet(locale, save.also ?? []))}
      </p>
      <Button type="button" size="touch-lg" variant={failed ? "outline" : "default"} data-help="catalog.product.save" data-help-state={save.state?.status ?? "idle"}
        className={cn("w-full text-base font-semibold", failed && "border-destructive text-destructive hover:text-destructive")}
        disabled={save.disabled || saving} focusableWhenDisabled={saving} aria-label={saving ? text(locale, "Saving…", "جارٍ الحفظ…") : undefined} onClick={save.onSave}>
        {saving ? <Loader2 aria-hidden="true" className="size-5 motion-safe:animate-spin" />
          : failed ? <><RotateCw aria-hidden="true" />{text(locale, "Not saved. Try again", "لم يُحفظ. حاول مرة أخرى")}</>
            : text(locale, "Save changes", "حفظ التغييرات")}
      </Button>
    </div> : publish && (!mayPublish ? <div className="grid gap-1.5 text-center text-sm text-muted-foreground" aria-live="polite">
      {!saved && <p>{publish.waiting}</p>}
      <p data-help="catalog.ask-publisher">{saved && text(locale, "Saved. ", "تم الحفظ. ")}{text(locale, "Someone who can publish has to publish it.", "يلزم أن ينشره من له صلاحية النشر.")}</p>
    </div> : <div className="grid gap-1.5">
      <p aria-live="polite" className="text-center text-sm text-muted-foreground">{saved ? text(locale, "Saved. Only you see it until you publish.", "تم الحفظ. لا يراه غيرك حتى تنشر.") : publish.waiting}</p>
      <Button type="button" size="touch-lg" className="w-full text-base font-semibold" data-help="catalog.publish" data-help-state={publish.state}
        disabled={publish.disabled} aria-busy={publish.busy} onClick={publish.onPublish}>
        {publish.busy ? <PublishingLabel locale={locale} /> : text(locale, "Publish changes", "نشر التغييرات")}
      </Button>
    </div>)}
    {/* Read by a screen reader, and by the lesson that would otherwise wait for a Publish button. */}
    {!save && !publish && <span className="sr-only" data-help="catalog.nothing-waiting">{text(locale, "Nothing waits to be published.", "لا يوجد ما ينتظر النشر.")}</span>}
    </div>
  </div>;
}
