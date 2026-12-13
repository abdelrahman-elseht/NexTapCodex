// Owns /owner/staff: the staff app's own address. Opened once on a staff phone while the owner is signed in there, it
// turns that phone into a staff phone (cashier mode, routes/owner-loyalty.ts POST counter-phones) for the business's
// in-store page and opens the staff sign-in, where each cashier or waiter signs in with their own PIN. The owner app is
// then out of reach on that phone until a manager's PIN is entered.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { ownerPost, ownerRequest } from "../../api";
import { setCounterPhone } from "../../counter-mode";
import type { DiscoveryBusiness } from "../../types";

export default function StaffSetup({ locale }: { locale: "en" | "ar" }) {
  const ar = locale === "ar";
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const { businesses } = await ownerRequest<{ businesses: DiscoveryBusiness[] }>("/owner/discovery");
        const business = businesses.find((b) => b.membershipKind === "owner") ?? businesses[0];
        const page = business?.pages.find((p) => p.operatesInStore) ?? business?.pages[0];
        if (!business || !page) throw new Error("no page");
        await ownerPost(business.businessId, page.pageId, "/loyalty/counter-phones", { label: ar ? "هاتف الموظفين" : "Staff phone" });
        setCounterPhone(true);
        window.location.replace("/owner/");
      } catch { if (live) setFailed(true); }
    })();
    return () => { live = false; };
  }, [ar]);
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 p-6 text-center" data-testid="staff-setup">
      {failed ? (
        <>
          <p className="text-sm">{ar ? "سجّل دخول المالك على هذا الهاتف أولًا، ثم افتح هذا الرابط مرة أخرى."
            : "Sign in as the owner on this phone first, then open this link again."}</p>
          <Button type="button" onClick={() => window.location.assign("/owner/")}>{ar ? "تسجيل الدخول" : "Sign in"}</Button>
        </>
      ) : <p className="text-sm text-muted-foreground">{ar ? "جارٍ تجهيز هاتف الموظفين…" : "Setting up the staff phone…"}</p>}
    </main>
  );
}
