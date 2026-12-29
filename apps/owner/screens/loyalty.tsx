// Owns the owner's "Loyalty stamps" screen: its three tabs (Customers, Stamp card, Staff), the pages opened from a line
// (kept in the browser's history, so Back closes them), the "Saved" bar, the locked-cashier box above the tabs, loading, and
// which part a plan gets (tier 3: only staff and cashier mode, with the "Choose what to keep" card when over the plan). The tabs are in ./loyalty-parts/;
// requests go to routes/owner-loyalty.ts and rules live in the Worker. Spec: docs/specs/ui-refactor/LOYALTY_SCREEN.md.
import { useEffect, useState, type KeyboardEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CircleHelp } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { ownerGet } from "../api";
import { KeepWithinPlan } from "../keep-within-plan";
import { FeatureGateView, lockedTier, usePlanFeatures, type PlanFeatureState } from "../plan-features";
import type { ContextProps } from "../types";
import { PageHeader, ShowPage, textLink } from "../ui";
import type { Program } from "./counter/counter-api";
import { SavedBar, type LoyaltyView, type Saved } from "./loyalty-parts/bits";
import { Customers } from "./loyalty-parts/customers";
import type { Summary } from "./loyalty-parts/last-days";
import { say } from "./loyalty-parts/errors";
import { UNPICKED } from "./loyalty-parts/free-item";
import { Staff } from "./loyalty-parts/staff";
import { LockedStaff, type Cashier, type Phone } from "./loyalty-parts/staff-shared";
import { StampCard } from "./loyalty-parts/stamp-card";
import { programOf, useProgramSave } from "./loyalty-parts/use-program-save";

export { gapLimits, gapShown, pinOk, wholeIn, type GapUnit } from "./loyalty-parts/rules";

/** timezone: the café's, sent only while someone is locked. */
type Settings = { program: Program; cashiers: Cashier[]; phones: Phone[]; timezone?: string };
type Tab = "customers" | "card" | "staff";
const TAB_OF: Record<LoyaltyView, Tab> = { move: "customers", delete: "customers", free: "card", pick: "card", start: "card", wait: "card", minimum: "card", words: "card", group: "card", limits: "card", person: "staff", add: "staff", phone: "staff" };

/** Which part of this screen a plan gets: tier 4 the whole screen with staff extras; tier 3 only the cashier part (one
 *  cashier, one manager, cashier mode, no tables; owner, Dec 16); below it the loyalty lock. A plan still loading
 *  (undefined) or not read (null) gets the whole screen's gate, as before: the Worker still refuses what the tier lacks. */
export function loyaltyScreen(plan: PlanFeatureState | null | undefined): { cashierOnly: boolean; extras: boolean } {
  const cashierOnly = plan !== undefined && lockedTier(plan, "loyalty") !== null && lockedTier(plan, "cashierRing") === null;
  return { cashierOnly, extras: !cashierOnly && lockedTier(plan, "staffExtras") === null };
}

export default function LoyaltySettings(props: ContextProps) {
  const plan = usePlanFeatures(props.businessId);
  const screen = loyaltyScreen(plan);
  if (screen.cashierOnly) return <LoyaltyEditor key={props.pageId} {...props} {...screen} />;
  return <FeatureGateView plan={plan} feature="loyalty" locale={props.locale} page="owner-loyalty"
    title={props.locale === "ar" ? "أختام الولاء" : "Loyalty stamps"}><LoyaltyEditor key={props.pageId} {...props} {...screen} /></FeatureGateView>;
}

/** cashierOnly: tier 3 (cashiers and cashier mode only); extras: tier 4 staff extras (waiter tables, more staff and phones). */
function LoyaltyEditor({ businessId, pageId, locale, cashierOnly, extras }: ContextProps & { cashierOnly: boolean; extras: boolean }) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const location = useLocation();
  const navigate = useNavigate();
  const opened = location.state as { loyalty?: LoyaltyView; person?: string } | null;
  const view = opened?.loyalty ?? null;
  const person = opened?.person ?? null;
  const [settings, setSettings] = useState<Settings | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Another screen can open a tab here (the phones list sends the owner to Staff for the cashier phones).
  const [chosen, setChosen] = useState<Tab | null>((location.state as { tab?: Tab } | null)?.tab ?? null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [help, setHelp] = useState(false);

  const loadSummary = () => (cashierOnly ? Promise.resolve() : ownerGet<Summary>(businessId, pageId, "/loyalty/summary?days=14").then(setSummary));
  const load = async () => {
    setError(null);
    try {
      const [loaded] = await Promise.all([ownerGet<Settings>(businessId, pageId, "/loyalty/settings"), loadSummary()]);
      setSettings({ ...loaded, program: programOf(loaded) });
      // Customers while stamps are on, the switch while they are off; the switch itself never moves the owner to another tab.
      setChosen((now) => now ?? (loaded.program.enabled ? "customers" : "card"));
    } catch (caught) { setError(say(caught, ar, "top")); }
  };
  useEffect(() => { void load(); }, [businessId, pageId]);
  // A page opened from a line starts at its top.
  useEffect(() => { window.scrollTo?.(0, 0); }, [view, person]);

  const openView = (next: LoyaltyView, who?: string) => { setSaved(null); navigate({ pathname: location.pathname, search: location.search }, { state: { loyalty: next, person: who } }); };
  const back = () => navigate(-1);
  // For a page that has nothing to show, such as the move page after a reload.
  const drop = () => navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
  const title = cashierOnly ? tr("Cashier phone", "هاتف الكاشير") : tr("Loyalty stamps", "أختام الولاء");
  const keep = (program: Program) => setSettings((now) => (now ? { ...now, program } : now));
  // "Turn stamps on" from the Customers tab: the free item is picked first when none ever was.
  const { save } = useProgramSave({ businessId, pageId, locale, tell: setSaved, onSaved: keep });
  if (!settings) {
    return <div data-testid="owner-main" data-page="owner-loyalty"><PageHeader title={title} description="" />{error
      ? <div className="grid justify-items-start gap-2"><p role="alert">{error}</p><Button type="button" variant="outline" size="touch" onClick={() => void load()}>{tr("Try again", "حاول مرة أخرى")}</Button></div>
      : <p className="text-sm text-muted-foreground">{tr("Loading…", "جارٍ التحميل…")}</p>}</div>;
  }
  const staff = <Staff businessId={businessId} pageId={pageId} locale={locale} settings={settings} extras={extras} reload={load}
    view={view} person={person} openView={openView} back={back} drop={drop} tell={setSaved} />;
  const locked = !view && <LockedStaff businessId={businessId} pageId={pageId} locale={locale} cashiers={settings.cashiers} timezone={settings.timezone} reload={load} tell={setSaved} />;
  const bar = saved && <SavedBar saved={saved} busy={false} close={tr("Close", "إغلاق")} onClose={() => setSaved(null)} />;
  if (cashierOnly) {
    return (
      <div data-testid="owner-main" data-page="owner-loyalty" data-help="loyalty.screen" className={cn("mx-auto grid w-full max-w-lg content-start gap-4", saved && "pb-28")}>
        {!view && <PageHeader title={title} help={{ topic: "cashiers", locale }}
          description={tr("One counter phone where your cashier signs in with a PIN and gets the order alerts, apart from your own account. Loyalty stamps come with tier 4.",
            "هاتف واحد على الكاونتر يسجّل فيه الكاشير برقم سري ويستلم تنبيهات الطلبات، بعيدًا عن حسابك. أختام الولاء متوفرة في الباقة ٤.")} />}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {!extras && !view && <KeepWithinPlan businessId={businessId} pageId={pageId} locale={locale} onDone={() => void load()} />}
        {locked}
        {staff}
        {bar}
      </div>
    );
  }

  const tabs: Array<{ id: Tab; label: string; help: "loyalty.tab-customers" | "loyalty.tab-card" | "loyalty.tab-staff" }> = [
    { id: "customers", label: tr("Customers", "العملاء"), help: "loyalty.tab-customers" },
    { id: "card", label: tr("Stamp card", "البطاقة"), help: "loyalty.tab-card" },
    { id: "staff", label: tr("Staff", "الموظفين"), help: "loyalty.tab-staff" },
  ];
  // An open page says which tab it belongs to (the history can bring one back).
  const tab: Tab = view ? TAB_OF[view] : chosen ?? "customers";
  const pick = (next: Tab) => { setChosen(next); if (next !== tab) setSaved(null); };
  const onTabKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const forward = (event.key === "ArrowRight") !== ar;
    const next = tabs[(tabs.findIndex((one) => one.id === tab) + (forward ? 1 : tabs.length - 1)) % tabs.length]!.id;
    pick(next);
    document.getElementById(`loyalty-tab-${next}`)?.focus();
  };
  const turnOn = () => { if (settings.program.rewardEn === UNPICKED) openView("start"); else void save({ enabled: true }); };
  const panel = (id: Tab) => ({ role: "tabpanel", id: `loyalty-panel-${id}`, "aria-labelledby": `loyalty-tab-${id}`, hidden: tab !== id });
  return (
    <div data-testid="owner-main" data-page="owner-loyalty" data-help="loyalty.screen" className={cn("mx-auto grid w-full max-w-lg content-start gap-4", saved && "pb-28")}>
      {!view && <>
        <div className="grid gap-1">
          <div className="flex items-center gap-2">
            <h1 className="min-w-0 flex-1 text-2xl font-semibold tracking-tight">{title}</h1>
            <Button type="button" variant="secondary" size="touch-icon" data-help="tour.how" aria-expanded={help} aria-label={tr("Help", "المساعدة")} onClick={() => setHelp(!help)}>
              <CircleHelp aria-hidden="true" className="size-5" />
            </Button>
          </div>
          {help && <div className="flex flex-wrap gap-x-4">
            <Link to="../help?for=cashiers" relative="path" className={textLink}>{tr("How to do this", "كيف أفعل هذا")}</Link>
            <ShowPage />
          </div>}
        </div>
        {locked}
        <div role="tablist" aria-label={title} onKeyDown={onTabKeys} className="grid grid-cols-3 gap-2">
          {tabs.map(({ id, label, help: mark }) => (
            <button key={id} type="button" role="tab" id={`loyalty-tab-${id}`} aria-selected={tab === id} aria-controls={`loyalty-panel-${id}`}
              tabIndex={tab === id ? 0 : -1} data-help={mark} onClick={() => pick(id)}
              className={cn("min-h-12 rounded-lg px-1 text-sm font-medium transition-transform active:scale-[0.98]",
                tab === id ? "bg-primary text-primary-foreground" : "bg-muted text-foreground")}>{label}</button>
          ))}
        </div>
      </>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {/* Kept mounted, so a number typed on one tab is still there on the way back. */}
      <div {...panel("customers")}>
        <Customers businessId={businessId} pageId={pageId} locale={locale} program={settings.program} summary={summary} view={view}
          openView={openView} back={back} drop={drop} tell={setSaved} onCardsChanged={() => void loadSummary().catch(() => {})} turnOn={turnOn} />
      </div>
      <div {...panel("card")}>
        {tab === "card" && <StampCard businessId={businessId} pageId={pageId} locale={locale} program={settings.program} cards={summary?.cards ?? null}
          view={view} openView={openView} back={back} tell={setSaved} onSaved={keep} staffed={settings.cashiers.some((one) => one.active)} onStaff={() => pick("staff")} />}
      </div>
      <div {...panel("staff")}>{staff}</div>
      {bar}
    </div>
  );
}
