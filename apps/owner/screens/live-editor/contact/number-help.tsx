// Owns the two helps under a number box: what a mobile number looks like, and "Same as phone" for the WhatsApp number.
// Excludes the boxes themselves (add-screen.tsx, entry-screen.tsx).
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import type { ContactEntry } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import { pick, type Locale } from "../copy";
import { phoneDigits } from "./recognise";

/** One spelling for one number: +20 10… and 010… are the same phone. */
export const sameNumber = (a: string, b: string): boolean => (phoneDigits(a) || a.trim()) === (phoneDigits(b) || b.trim());

/** The page's phone number: the first mobile that holds one, spelled as a typed number is kept. */
export const phoneOf = (entries: readonly ContactEntry[]): string => {
  const value = entries.find((entry) => entry.kind === "mobile" && entry.value.trim())?.value.trim() ?? "";
  return phoneDigits(value) || value;
};

export function MobileHint({ locale, centred }: { locale: Locale; centred?: boolean }) {
  return (
    <span className={cn("text-sm text-muted-foreground", centred && "text-center")}>
      {pick(locale, "Egyptian mobile, for example 01012345678.", "رقم محمول مصري، مثل 01012345678.")}
    </span>
  );
}

export function SameAsPhone({ locale, phone, onPress }: { locale: Locale; phone: string; onPress: () => void }) {
  return (
    <Button type="button" variant="secondary" size="touch-lg" className="w-full gap-2 font-semibold" onClick={onPress}>
      {pick(locale, "Same as phone", "نفس رقم الهاتف")}<bdi dir="ltr" className="font-normal text-muted-foreground">{phone}</bdi>
    </Button>
  );
}
