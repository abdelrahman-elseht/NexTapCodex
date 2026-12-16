// Owns /owner/staff: the staff app's own address. Opened once on a staff phone while the owner is signed in there, it
// turns that phone into a staff phone (cashier mode, routes/owner-loyalty.ts POST counter-phones) for the business's
// in-store page and opens the staff sign-in, where each cashier or waiter signs in with their own PIN. The owner app is
// then out of reach on that phone until a manager's PIN is entered.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { OwnerAccessError, ownerPost, ownerRequest } from "../../api";
import { setCounterPhone } from "../../counter-mode";
import type { DiscoveryBusiness } from "../../types";
import { defaultFeatureTiers, FeatureLock } from "../../plan-features";

/** Why setup stopped: the plan has no staff phones (the Worker's feature_not_entitled), or anything else (no owner session). */
export function staffSetupFailure(error: unknown): "locked" | "signIn" {
  return error instanceof OwnerAccessError && error.code === "feature_not_entitled" ? "locked" : "signIn";
}

export type StaffPhonePlace = { businessId: string; pageId: string; name: string };
/** Where a staff phone can be set up: each business the person owns (else each they can reach), at its in-store page.
 * With more than one, the person picks (e2e Dec 15: the first business was taken without asking). */
export function staffPhonePlaces(businesses: DiscoveryBusiness[]): StaffPhonePlace[] {
  const owned = businesses.filter((b) => b.membershipKind === "owner");
  return (owned.length ? owned : businesses).flatMap((business) => {
    const page = business.pages.find((p) => p.operatesInStore) ?? business.pages[0];
    return page ? [{ businessId: business.businessId, pageId: page.pageId, name: business.name || page.title }] : [];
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
  // signIn: no owner session on this phone; locked: the plan has no staff phone (tier 3 and up since Dec 16; below it this said to sign in)
  const [failed, setFailed] = useState<null | "signIn" | "locked">(null);
  const [places, setPlaces] = useState<StaffPhonePlace[] | null>(null);
  const [busy, setBusy] = useState(false);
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
      setFailed(staffSetupFailure(error));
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
        if (!found.length) throw new Error("no page");
        if (!live) return;
        setPlaces(found);
        if (found.length === 1) setChosen(found[0]!);
      } catch (error) {
        if (live) setFailed(staffSetupFailure(error));
      }
    })();
    return () => { live = false; };
    // runs once per language
  }, [ar]);
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 p-6 text-center" data-testid="staff-setup">
      {failed === "locked" ? <FeatureLock feature="cashierRing" tier={defaultFeatureTiers.cashierRing} locale={locale} /> : failed ? (
        <>
          <p className="text-sm">{ar ? "سجّل دخول المالك على هذا الهاتف أولًا، ثم افتح هذا الرابط مرة أخرى."
            : "Sign in as the owner on this phone first, then open this link again."}</p>
          <Button type="button" onClick={() => window.location.assign("/owner/")}>{ar ? "تسجيل الدخول" : "Sign in"}</Button>
        </>
      ) : chosen ? (
        <StaffPhoneConfirm place={chosen} ar={ar} busy={busy} onConfirm={() => void setUp(chosen)}
          onBack={places && places.length > 1 ? () => setChosen(null) : undefined} />
      ) : places ? (
        <>
          <p className="text-sm">{ar ? "لأي نشاط هذا الهاتف؟" : "Which business is this staff phone for?"}</p>
          {places.map((place) => (
            <Button key={place.businessId} type="button" variant="outline" disabled={busy} onClick={() => setChosen(place)}>{place.name}</Button>
          ))}
        </>
      ) : <p className="text-sm text-muted-foreground">{ar ? "جارٍ تجهيز هاتف الموظفين…" : "Setting up the staff phone…"}</p>}
    </main>
  );
}
