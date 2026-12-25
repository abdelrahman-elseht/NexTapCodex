// Owns the one way to quiet counter mode's ring while the sign-in covers the page (signed-out-cover.tsx): the ring's own
// screen is under the cover and cannot be pressed.
import { Button } from "@/apps/shared/components/ui/button";
import { silence, useCounterRing } from "./store";

export default function RingStop({ locale }: { locale: "en" | "ar" }) {
  const { ringing } = useCounterRing();
  if (!ringing) return null;
  return (
    <div className="mx-auto grid max-w-md gap-2 p-4" role="alert">
      <p className="text-center text-sm font-medium">{locale === "en" ? "A new order is ringing." : "طلب جديد يرن."}</p>
      <Button type="button" size="touch-lg" variant="destructive" onClick={silence}>{locale === "en" ? "Stop the ring" : "إيقاف الرنين"}</Button>
    </div>
  );
}
