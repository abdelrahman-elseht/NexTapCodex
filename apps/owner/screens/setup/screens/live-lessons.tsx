// The rows under "You are live" (piece O of docs/specs/ui-refactor/ONBOARDING.md): the two things done every day, each
// opening its own Help, the way to all lessons, and last a line that a menu for a day or a season can be made. Only what the plan includes is offered. Excludes the lessons (help/).
import { CalendarDays, CircleHelp, CirclePlay, type LucideIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { pathFor } from "@/apps/owner/ui";
import { setupCopy } from "../copy";
import { useSetup } from "../step";
import { SetupRow } from "./setup-row";

export function LiveLessons() {
  const { businessId, pageId, locale, plan, save } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const navigate = useNavigate();
  /** Leaving setup: what is waiting is saved first. */
  const open = (route: string) => { const go = () => navigate(pathFor(businessId, pageId, route)); void save().then(go, go); };
  const how = t("Show me how", "أرني الطريقة");
  const lessons: Array<{ key: string; icon: LucideIcon; title: string; route: string }> = [
    // Help's page about a new order: the cashier phone and its ring start with that plan
    ...(plan.ringing ? [{ key: "order", icon: CirclePlay, title: t("A new order arrives", "وصول طلب جديد"), route: "help/new-order" }] : []),
    // the lesson that marks one item sold out, on Products (help/launcher.tsx reads the address)
    ...(plan.catalog ? [{ key: "sold-out", icon: CirclePlay, title: t("Marking an item sold out", "إيقاف صنف نفد"), route: "catalog#lesson=sold-out" }] : []),
  ];
  return (
    <div className="grid w-full gap-1 text-start" data-lessons>
      {lessons.length > 0 && <h2 className="text-xs font-semibold text-muted-foreground">{t("Learn in 2 minutes", "تعلّم في دقيقتين")}</h2>}
      <ul className="grid">
        {lessons.map((lesson) => (
          <li key={lesson.key} className="border-b"><SetupRow icon={lesson.icon} testId={`lesson-${lesson.key}`} wrap title={lesson.title} sub={how} onPress={() => open(lesson.route)} /></li>
        ))}
        <li className="border-b"><SetupRow icon={CircleHelp} testId="lessons-all" help="tour.setup.live.lessons" wrap title={setupCopy(locale).live.lessons} onPress={() => open("help")} /></li>
        {plan.menuTimes && <li className="border-b"><SetupRow icon={CalendarDays} testId="special-menu" help="tour.setup.live.special" wrap title={t("A menu for a day or a season", "قائمة ليوم أو موسم")}
          sub={t("Optional. Make one in Menu times.", "اختياري. أنشئها من «أوقات القائمة».")} onPress={() => open("catalog?view=times")} /></li>}
      </ul>
    </div>
  );
}
