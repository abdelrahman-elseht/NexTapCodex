/** What the "Refresh pages" screen says for each state of a run (domain/page-refresh-run.ts), in both languages. No rendering. */
import { arCount, enCount } from "@/apps/shared/plural";
import type { StaffPageRefresh, StaffPageRefreshRun } from "../staff-api";

type Locale = "en" | "ar";
type Pair = readonly [en: string, ar: string];

/** Why a page was left out, stopped the run, or did not go back. */
const REASONS: Record<string, Pair> = {
  not_live: ["It went offline while the refresh was running.", "أصبحت غير متاحة أثناء التحديث."],
  old_version: ["Its last publish is too old to refresh. Ask its owner to publish it once.", "آخر نشر لها أقدم من أن يُحدَّث. اطلب من المالك نشرها مرة واحدة."],
  page_busy: ["Its owner was publishing at the same time. Run the refresh again later.", "كان المالك ينشرها في الوقت نفسه. شغّل التحديث مرة أخرى لاحقًا."],
  published_since: ["Its owner published after the refresh, so their newer version stays.", "نشرها المالك بعد التحديث، فتبقى نسخته الأحدث."],
  refresh_files_late: ["Its new version is saved, but guests may see the old one for a few minutes. NexTap retries it by itself.", "حُفظت نسختها الجديدة، وقد يرى الضيوف القديمة لدقائق. يعيد NexTap المحاولة تلقائيًا."],
  refresh_site_file_missing: ["The update lacks a file this page needs. Ask a NexTap developer before going on.", "ينقص التحديث ملف تحتاجه هذه الصفحة. اسأل مطوّر NexTap قبل المتابعة."],
  refresh_menu_item_missing: ["The new version lost a menu item. Ask a NexTap developer before going on.", "فقدت النسخة الجديدة صنفًا من المنيو. اسأل مطوّر NexTap قبل المتابعة."],
};
const FAULT: Pair = ["The new version could not be made. Ask a NexTap developer before going on.", "تعذر إنشاء النسخة الجديدة. اسأل مطوّر NexTap قبل المتابعة."];

export const refreshReason = (code: string | null, locale: Locale): string => (REASONS[code ?? ""] ?? FAULT)[locale === "ar" ? 1 : 0];

export const isWorking = (run: StaffPageRefreshRun | null): boolean => run !== null && ["first", "running", "undoing"].includes(run.state);
/** Pages the run is through with. */
export const passed = (run: StaffPageRefreshRun): number => Math.min(run.total, run.refreshed + run.unchanged + run.skipped + run.failed);

export const pages = (count: number, ar: boolean) => ar ? arCount(count, ["صفحة واحدة", "صفحتان", "صفحات", "صفحة"]) : enCount(count, "page");

export function refreshSummary(view: StaffPageRefresh, locale: Locale): { title: string; text: string } {
  const run = view.run, ar = locale === "ar";
  const say = (en: string, arabic: string) => ar ? arabic : en;
  if (!run) return { title: say("No refresh yet", "لا يوجد تحديث بعد"), text: say("Run one after an update that guests should see.", "شغّله بعد تحديث يجب أن يراه الضيوف.") };
  const left = Math.max(0, run.total - passed(run));
  const counts = [pages(run.refreshed, ar) + say(" refreshed", " حُدّثت"), run.unchanged ? pages(run.unchanged, ar) + say(" already up to date", " محدّثة من قبل") : "",
    run.skipped + run.failed ? pages(run.skipped + run.failed, ar) + say(" not refreshed", " لم تُحدَّث") : ""].filter(Boolean).join(say(", ", "، ")) + ".";
  switch (run.state) {
    case "first": return { title: say("Making the first page", "جارٍ إنشاء الصفحة الأولى"), text: say("The other pages wait.", "الصفحات الأخرى تنتظر.") };
    case "check": return { title: say("Look at the first page", "راجع الصفحة الأولى"),
      text: run.refreshed ? say(`Open it on a phone and try it. The other ${pages(left, ar)} wait for you.`, `افتحها على هاتف وجرّبها. في انتظارك: ${pages(left, ar)}.`)
        : say(`It was up to date already. Open it on a phone and try it. The other ${pages(left, ar)} wait for you.`, `كانت محدّثة من قبل. افتحها على هاتف وجرّبها. في انتظارك: ${pages(left, ar)}.`) };
    case "running": return { title: say(`${passed(run)} of ${pages(run.total, ar)} done`, `تم ${passed(run)} من ${run.total}`), text: say("You can close this screen. It goes on, more slowly.", "يمكنك إغلاق هذه الشاشة. سيستمر التحديث ببطء.") };
    case "stopped": return { title: say("Stopped", "متوقف"), text: `${run.errorCode ? `${refreshReason(run.errorCode, locale)} ` : ""}${counts}` };
    case "done": return { title: say("Done", "تم"), text: counts };
    case "undoing": return { title: say("Going back", "جارٍ الرجوع"), text: say(`${pages(run.undone, ar)} back so far.`, `رجعت حتى الآن: ${pages(run.undone, ar)}.`) };
    default: return { title: say("Pages are back to the old version", "رجعت الصفحات إلى النسخة القديمة"),
      text: `${say(`${pages(run.undone, ar)} went back.`, `رجعت: ${pages(run.undone, ar)}.`)}${run.kept ? say(` ${pages(run.kept, ar)} kept the new version.`, ` بقيت على النسخة الجديدة: ${pages(run.kept, ar)}.`) : ""}` };
  }
}
