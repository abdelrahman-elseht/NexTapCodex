// The "stamps" screen of the new setup (piece N of docs/specs/ui-refactor/ONBOARDING.md): "Reward your regulars?". The
// stamp card as a guest sees it, the stamps needed, the free item from the menu, the words under the number box at
// checkout, and the rules on their own pages (the Loyalty screen's). "Turn stamps on" writes the Loyalty program, the
// same request that screen makes; until then what is changed stays in this browser. Excludes the rules (stamps-model.ts)
// and the guest's boxes (checkout-picture.tsx).
import { useEffect, useState } from "react";
import { Minus, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { cn } from "@/apps/shared/utils";
import { ownerGet, ownerPut } from "../../../api";
import type { Program } from "../../counter/counter-api";
import { Line, StampRow, type RuleView } from "../../loyalty-parts/bits";
import { say as refusal } from "../../loyalty-parts/errors";
import { seen, UNPICKED, type FreeWords } from "../../loyalty-parts/free-item";
import { PickItem } from "../../loyalty-parts/free-pages";
import { RulePage } from "../../loyalty-parts/rule-pages";
import { gapWords, limits, limitWords, minimumWords, lineWords } from "../../loyalty-parts/rules";
import { offerWords } from "../../loyalty-parts/stamp-card";
import { currencyLabel, pageCurrency } from "../../live-editor/editors/currency";
import { useSetup, useStepFrame } from "../step";
import { CheckoutPicture, detailsMarkup } from "./checkout-picture";
import { SetupRow } from "./setup-row";
import { SetupSheet } from "./setup-sheet";
import { cardOf, freeChoices, lineUnder, pickedName, readPatch, writePatch } from "./stamps-model";
import { useMenu } from "./use-menu";

export default function Screen() {
  const { locale, businessId, pageId, model, skip } = useSetup();
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const menuState = useMenu();
  const catalog = menuState.menu;
  const [saved, setSaved] = useState<Program | null>(null);
  const [problem, setProblem] = useState("");
  const [tries, setTries] = useState(0);
  const [patch, setPatch] = useState<Partial<Program>>(() => readPatch(businessId, pageId));
  const [sheet, setSheet] = useState<"rules" | "free" | null>(null);
  const [rule, setRule] = useState<RuleView | null>(null);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState("");

  useEffect(() => {
    let live = true;
    setProblem("");
    void ownerGet<{ program: Program }>(businessId, pageId, "/loyalty/settings").then(
      ({ program }) => { if (live) setSaved(program); },
      (caught) => { if (live) setProblem(refusal(caught, ar, "program")); },
    );
    return () => { live = false; };
  }, [businessId, pageId, ar, tries]);

  const choices = catalog ? freeChoices(catalog) : [];
  const card = saved && catalog ? cardOf(saved, choices, patch) : null;
  const changed = Object.keys(patch).length > 0;

  function keepPatch(next: Partial<Program>) {
    setPatch(next);
    writePatch(businessId, pageId, next);
  }
  const change = (next: Partial<Program>) => { setHint(""); keepPatch({ ...patch, ...next }); };

  async function write(program: Program): Promise<boolean> {
    setBusy(true);
    setHint("");
    try {
      await ownerPut(businessId, pageId, "/loyalty/settings", program);
      setSaved(program);
      keepPatch({});
      return true;
    } catch (caught) {
      setHint(refusal(caught, ar, "program"));
      return false;
    } finally { setBusy(false); }
  }

  useStepFrame({
    primary: saved?.enabled ? t("Continue", "متابعة") : t("Turn stamps on", "شغّل الأختام"),
    disabled: !card,
    busy,
    hint: hint || problem || menuState.problem,
    onPrimary: async () => {
      if (!card) return false;
      return saved!.enabled && !changed ? true : write({ ...card, enabled: true });
    },
    skip: t("No stamp card", "بدون بطاقة أختام"),
    onSkip: () => {
      if (!saved?.enabled) { keepPatch({}); skip(); return; }
      void write({ ...saved, enabled: false }).then((done) => { if (done) skip(); });
    },
  });

  if (!card) {
    return (
      <div className="grid gap-3">
        <h1 className="text-2xl font-semibold">{t("Reward your regulars?", "تكافئ عملاءك الدائمين؟")}</h1>
        {problem || menuState.problem
          ? <Button type="button" variant="secondary" size="touch" onClick={() => { menuState.retry(); setTries((now) => now + 1); }}>{t("Try again", "حاول مرة أخرى")}</Button>
          : <LoadingState />}
      </div>
    );
  }

  const [from, to] = limits.stampsNeeded;
  const step = (by: number) => change({ stampsNeeded: Math.min(to, Math.max(from, card.stampsNeeded + by)) });
  const same = (words: FreeWords) => words.rewardEn === card.rewardEn && words.rewardAr === card.rewardAr;
  const other = !choices.some((choice) => same(choice.words));
  const chip = (on: boolean) => cn("min-h-11 rounded-full px-3 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50", on ? "bg-foreground text-background" : "bg-muted");
  const line = lineUnder(card, locale);
  const rules: Array<[RuleView, string, string]> = [
    ["wait", t("Time between two stamps", "الوقت بين ختمين"), gapWords(card.cooldownMinutes, ar)],
    ["minimum", t("Smallest order for a stamp", "أقل طلب يأخذ ختمًا"), minimumWords(card.minOrderMinor ?? 0, ar)],
    ["words", t("Words under the phone box", "الكلام تحت خانة الرقم"), lineWords(card, ar)],
    ["group", t("Friends ordering together", "طلب الأصحاب معًا"), (card.groupStamps ?? "owner") === "owner" ? t("One stamp, for who sends it", "ختم واحد لمن يرسل الطلب") : t("A stamp for each friend", "ختم لكل صاحب")],
    ["limits", t("Cashier limits", "حدود الكاشير"), limitWords(card, ar)],
  ];
  const pickerMenu = catalog ? { categories: catalog.categories, products: seen(catalog.products, catalog.categories), currency: currencyLabel(pageCurrency(model), locale) } : null;
  const named = other && pickerMenu ? pickedName(card, pickerMenu, locale) : null;
  const gap = card.cooldownMinutes ? t(`${gapWords(card.cooldownMinutes, false)} between stamps`, `${gapWords(card.cooldownMinutes, true)} بين ختمين`) : t("No wait between stamps", "بلا انتظار بين ختمين");

  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{t("Reward your regulars?", "تكافئ عملاءك الدائمين؟")}</h1>
        <p className="text-sm text-muted-foreground">{t("A guest adds their WhatsApp number. Each order is a stamp.", "يكتب العميل رقم واتساب، وكل طلب يضيف ختمًا.")}</p>
      </div>

      <div className="grid justify-items-center gap-3 rounded-2xl bg-muted p-4" data-stamps-card>
        <div className="w-full"><StampRow filled={Math.min(3, card.stampsNeeded - 1)} needed={card.stampsNeeded} center /></div>
        <p className="text-center text-lg font-bold"><bdi>{offerWords(card.stampsNeeded, card, ar)}</bdi></p>
      </div>

      <div data-help="tour.setup.stamps.needed" className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border-2 px-3">
        <span className="font-semibold">{t("Stamps needed", "عدد الأختام")}</span>
        <span className="flex items-center gap-2">
          <Button type="button" variant="secondary" size="touch-icon" aria-label={t("One stamp less", "ختم أقل")} disabled={card.stampsNeeded <= from} onClick={() => step(-1)}><Minus aria-hidden="true" /></Button>
          <output className="w-8 text-center text-xl font-bold tabular-nums">{card.stampsNeeded}</output>
          <Button type="button" variant="secondary" size="touch-icon" aria-label={t("One stamp more", "ختم إضافي")} disabled={card.stampsNeeded >= to} onClick={() => step(1)}><Plus aria-hidden="true" /></Button>
        </span>
      </div>

      <div className="grid gap-1.5">
        <p className="text-sm font-semibold">{t("What is free?", "ما المجاني؟")}</p>
        <div role="radiogroup" data-help="tour.setup.stamps.free" aria-label={t("What is free?", "ما المجاني؟")} className="flex flex-wrap gap-1.5">
          {choices.map((choice) => (
            <button key={choice.id} type="button" role="radio" aria-checked={same(choice.words)} onClick={() => change(choice.words)} className={chip(same(choice.words))}><bdi>{choice.label[locale]}</bdi></button>
          ))}
          <button type="button" role="radio" aria-checked={other} onClick={() => setSheet("free")} className={cn(chip(other), "inline-flex max-w-full items-center gap-1.5 text-start")}>
            <bdi className="min-w-0 break-words">{named ?? t("Something else", "شيء آخر")}</bdi>
            {named && <Pencil aria-hidden="true" className="size-4 shrink-0" />}
          </button>
        </div>
      </div>

      <div className="grid gap-1.5">
        <p className="text-sm font-semibold">{t("Under the phone box at checkout", "تحت خانة الرقم عند الطلب")}</p>
        <CheckoutPicture target="cart-details" markup={detailsMarkup(line, locale)} ratio={0.5} label={line || t("No line", "بدون سطر")}
          fallback={<p className="rounded-2xl border p-3 text-sm">{line || t("No line", "بدون سطر")}</p>} />
      </div>

      <SetupRow icon={SlidersHorizontal} testId="rules" help="tour.setup.stamps.rules" title={t("Rules", "القواعد")} sub={gap} onPress={() => { setRule(null); setSheet("rules"); }} />

      <SetupSheet open={sheet === "rules"} locale={locale} title={t("Stamp card rules", "قواعد بطاقة الأختام")} onClose={() => setSheet(null)}>
        {rule
          ? <RulePage view={rule} businessId={businessId} pageId={pageId} locale={locale} program={card} state="idle" menu={pickerMenu} retry={menuState.retry}
              save={change} back={() => setRule(null)} openView={() => undefined} pick={() => undefined} />
          : (
            <div className="grid">
              {rules.map(([view, name, value]) => <Line key={view} name={name} value={<bdi>{value}</bdi>} onClick={() => setRule(view)} />)}
              <Button type="button" size="touch-lg" className="mt-3 w-full text-base font-semibold" onClick={() => setSheet(null)}>{t("Done", "تم")}</Button>
            </div>
          )}
      </SetupSheet>

      <SetupSheet open={sheet === "free"} locale={locale} title={t("What is free?", "ما المجاني؟")} onClose={() => setSheet(null)}>
        <PickItem bare businessId={businessId} pageId={pageId} locale={locale} state="idle" menu={pickerMenu} retry={menuState.retry}
          // one of the two chips is from the menu, so the picker opens on the menu, not on "Only for stamps"
          program={other ? card : { ...card, rewardEn: UNPICKED }}
          onPick={(words) => { change(words); setSheet(null); }} />
      </SetupSheet>
    </div>
  );
}
