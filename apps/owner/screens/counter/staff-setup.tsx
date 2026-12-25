// Owns /owner/staff: the staff app's own address. Opened once on a staff phone while the owner is signed in there, it
// turns that phone into a staff phone (cashier mode, routes/owner-loyalty.ts POST counter-phones) for the business's
// in-store page and opens the staff sign-in, where each cashier or waiter signs in with their own PIN. The owner app is
// then out of reach on that phone until a manager's PIN is entered. When setup stops, the screen says the Worker's reason
// and, where the fix is in Loyalty stamps (no manager, the plan's one phone taken), links there.
import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { OwnerAccessError, ownerPost, ownerRequest, ownerRequestErrorCode } from "../../api";
import { ownerErrorText } from "../../error-text";
import { setCounterPhone } from "../../counter-mode";
import type { DiscoveryBusiness } from "../../types";
import { defaultFeatureTiers, FeatureLock } from "../../plan-features";
import { StaffPlaceList, type PlaceFilter } from "./staff-place-list";

/** Why setup stopped: the plan has no staff phones ("locked"), no owner session ("signIn"), else the Worker's error code
 * (manager_pin_required, one_phone_below_tier_4, ...), "offline", or "no_page" for an account with no business page. */
export function staffSetupFailure(error: unknown): string {
  if (error instanceof OwnerAccessError && error.status === 401) return "signIn";
  const code = ownerRequestErrorCode(error);
  return code === "feature_not_entitled" ? "locked" : code;
}

/** What stopped the setup and what to do about it. `place` is the branch being set up, for the link to its Loyalty stamps. */
export function StaffSetupProblem({ reason, place, locale }: { reason: string; place: StaffPhonePlace | null; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  if (reason === "locked") return <FeatureLock feature="cashierRing" tier={defaultFeatureTiers.cashierRing} locale={locale} />;
  const fixInLoyalty: Record<string, [string, string]> = {
    manager_pin_required: ["Add a manager first: only a manager's PIN can take a phone out of cashier mode. The owner adds one in Loyalty stamps, under “Cashiers and PINs”. Then open this link again.",
      "أضف مديرًا أولًا: رقم المدير السري فقط يُخرج الهاتف من وضع الكاشير. يضيفه المالك في «أختام الولاء» ضمن «الكاشير والأرقام السرية»، ثم افتح هذا الرابط مرة أخرى."],
    one_phone_below_tier_4: ["Your plan has one cashier phone, and another phone is already set up. Turn that one off in Loyalty stamps, then open this link again. More phones come with tier 4.",
      "باقتك فيها هاتف كاشير واحد، وهناك هاتف آخر مُعدّ بالفعل. أوقفه من «أختام الولاء»، ثم افتح هذا الرابط مرة أخرى. هواتف أكثر متوفرة في الباقة ٤."],
    too_many_counter_phones: ["Up to 20 phones can be in cashier mode. Turn one off in Loyalty stamps, then open this link again.",
      "الحد الأقصى ٢٠ هاتفًا في وضع الكاشير. أوقف أحدها من «أختام الولاء»، ثم افتح هذا الرابط مرة أخرى."],
  };
  const fix = fixInLoyalty[reason];
  const signIn = reason === "signIn" || reason === "no_page";
  const words = fix ? fix[ar ? 1 : 0]
    : reason === "signIn" ? (ar ? "سجّل دخول المالك على هذا الهاتف أولًا، ثم افتح هذا الرابط مرة أخرى." : "Sign in as the owner on this phone first, then open this link again.")
    : reason === "no_page" ? (ar ? "لا يوجد في هذا الحساب نشاط لإعداد هاتف موظفين له. سجّل الدخول بحساب المالك." : "This account has no business to set a staff phone up for. Sign in with the owner's account.")
    : ownerErrorText(reason, "", locale);
  const next = fix && place ? { label: reason === "manager_pin_required" ? (ar ? "إضافة مدير" : "Add a manager") : (ar ? "فتح أختام الولاء" : "Open Loyalty stamps"),
      to: `/owner/businesses/${encodeURIComponent(place.businessId)}/pages/${encodeURIComponent(place.pageId)}/loyalty` }
    : signIn ? { label: ar ? "تسجيل الدخول" : "Sign in", to: "/owner/" }
    : { label: ar ? "المحاولة مرة أخرى" : "Try again", to: "/owner/staff" };
  return (
    <>
      <p role="alert" className="text-sm">{words}</p>
      <a className={buttonVariants()} href={next.to}>{next.label}</a>
    </>
  );
}

/** `businessType`: the type saved on the page the phone would be set up for. */
export type StaffPhonePlace = { businessId: string; pageId: string; name: string; businessType?: string | null };
/** Where a staff phone can be set up: each business the person owns (else each they can reach), at its in-store page.
 * With more than one, the person picks (e2e Dec 15: the first business was taken without asking). */
export function staffPhonePlaces(businesses: DiscoveryBusiness[]): StaffPhonePlace[] {
  const owned = businesses.filter((b) => b.membershipKind === "owner");
  return (owned.length ? owned : businesses).flatMap((business) => {
    const page = business.pages.find((p) => p.operatesInStore) ?? business.pages[0];
    return page ? [{ businessId: business.businessId, pageId: page.pageId, name: business.name || page.title,
      ...(page.businessTypePresetId ? { businessType: page.businessTypePresetId } : {}) }] : [];
  });
}

/** The question before a phone becomes a staff phone; setting it up happens only on its button (job 7). */
export function StaffPhoneConfirm({ place, ar, busy, onConfirm, onBack }: { place: StaffPhonePlace; ar: boolean; busy: boolean; onConfirm: () => void; onBack?: (() => void) | undefined }) {
  return (
    <>
      <p className="text-sm font-medium">{ar ? `هل تجعل هذا الهاتف هاتف موظفين لـ ${place.name}؟` : `Make this phone a staff phone for ${place.name}?`}</p>
      <p className="text-sm text-muted-foreground">{ar ? "سيعرض الطلبات ويرن معها، ويضيف أختام الولاء في الباقة ٤. يمكنك إزالته لاحقًا من الولاء."
        : "It will show orders and ring for them, and give loyalty stamps on tier 4. You can remove it later in Loyalty."}</p>
      <Button type="button" disabled={busy} onClick={onConfirm} data-testid="staff-setup-confirm">{ar ? "اجعله هاتف موظفين" : "Make it a staff phone"}</Button>
      {onBack ? <Button type="button" variant="outline" disabled={busy} onClick={onBack}>{ar ? "رجوع" : "Back"}</Button> : null}
    </>
  );
}

export default function StaffSetup({ locale }: { locale: "en" | "ar" }) {
  const ar = locale === "ar";
  // why setup stopped (staffSetupFailure), and for which branch
  const [failed, setFailed] = useState<null | { reason: string; place: StaffPhonePlace | null }>(null);
  const [places, setPlaces] = useState<StaffPhonePlace[] | null>(null);
  const [busy, setBusy] = useState(false);
  // What was searched or chosen in the list, kept while a name is being confirmed.
  const [filter, setFilter] = useState<PlaceFilter>({ query: "", type: "all" });
  // The business the person picked; nothing is set up until they confirm it (job 7: one tap, or just opening the link with
  // one business, made the phone a staff phone at once).
  const [chosen, setChosen] = useState<StaffPhonePlace | null>(null);
  const setUp = async (place: StaffPhonePlace) => {
    setBusy(true);
    try {
      await ownerPost(place.businessId, place.pageId, "/loyalty/counter-phones", { label: ar ? "هاتف الموظفين" : "Staff phone" });
      setCounterPhone(true);
      window.location.replace("/owner/");
    } catch (error) {
      setFailed({ reason: staffSetupFailure(error), place });
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const { businesses } = await ownerRequest<{ businesses: DiscoveryBusiness[] }>("/owner/discovery");
        const found = staffPhonePlaces(businesses);
        if (!live) return;
        if (!found.length) return setFailed({ reason: "no_page", place: null });
        setPlaces(found);
        if (found.length === 1) setChosen(found[0]!);
      } catch (error) {
        if (live) setFailed({ reason: staffSetupFailure(error), place: null });
      }
    })();
    return () => { live = false; };
    // runs once per language
  }, [ar]);
  return (
    <main className={`mx-auto grid min-h-dvh max-w-sm gap-4 p-6 text-center ${!failed && !chosen && places ? "content-start pt-10" : "content-center"}`} data-testid="staff-setup">
      {failed ? <StaffSetupProblem reason={failed.reason} place={failed.place} locale={locale} /> : chosen ? (
        <StaffPhoneConfirm place={chosen} ar={ar} busy={busy} onConfirm={() => void setUp(chosen)}
          onBack={places && places.length > 1 ? () => setChosen(null) : undefined} />
      ) : places ? (
        <StaffPlaceList places={places} locale={locale} filter={filter} onFilter={setFilter} disabled={busy} onPick={setChosen} />
      ) : <p className="text-sm text-muted-foreground">{ar ? "جارٍ تجهيز هاتف الموظفين…" : "Setting up the staff phone…"}</p>}
    </main>
  );
}
