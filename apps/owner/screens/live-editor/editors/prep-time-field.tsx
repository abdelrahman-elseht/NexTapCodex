// Owns the item's "Ready in ... minutes" field, shared by the Products screen (catalog/product-card.tsx) and the live editor's item
// editor (catalog-products-editor.tsx): the digits the owner types, what is shown for a time already stored, and what is saved.
// Excludes where the time is stored and how it is read (domain/prep-time.ts) and the catalog save (catalog-api.ts).
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import type { CatalogDetails } from "@/apps/owner/screens/catalog/catalog-model";
import { plainDigits } from "@/apps/owner/number-text";
import { PREP_MINUTES_MAX, hasPrepRoom, prepMinutesOf, prepWordsOf, withPrepMinutes } from "@/workers/phase1-foundation/src/domain/prep-time";
import { pick, type Locale } from "../copy";

/** What the box holds after a keystroke or paste (Arabic digits as plain ones), or null to keep what it had: only a whole
 * number of minutes up to 999 goes in. */
export function typedPrep(input: string): string | null {
  const digits = plainDigits(input).trim();
  return /^\d*$/.test(digits) && Number(digits) <= PREP_MINUTES_MAX && digits.length <= String(PREP_MINUTES_MAX).length ? digits : null;
}

/** A typed time that cannot be saved: a zero. */
export const prepProblem = (typed: string | null, locale: Locale): string | null => typed && Number(typed) === 0
  ? pick(locale, "Enter the time in minutes, from 1 to 999, or leave it empty.", "اكتب الوقت بالدقائق من 1 إلى 999، أو اتركه فارغًا.") : null;

/** The item's details with the typed time. `typed` is null while the owner has not touched the box: the stored fact stays as it was written. */
export const withTypedPrep = (details: CatalogDetails, typed: string | null): CatalogDetails =>
  typed === null ? details : withPrepMinutes(details, Number(typed) || null) ?? {};

/** `typed` is what the owner typed and `details` does not hold yet; null shows the stored time. */
export function PrepTimeField({ id, locale, details, typed, onType }: {
  id: string; locale: Locale; details: CatalogDetails | undefined; typed: string | null; onType: (digits: string) => void;
}) {
  const room = hasPrepRoom(details);
  const value = typed ?? String(prepMinutesOf(details) ?? "");
  const words = typed === null ? prepWordsOf(details, locale) : null;
  const problem = prepProblem(typed, locale);
  return (
    <div className="grid gap-1.5" data-testid="prep-time-field">
      <label htmlFor={id} className="text-sm font-medium">{pick(locale, "Ready in (optional)", "جاهز خلال (اختياري)")}</label>
      <div className="flex items-center gap-2">
        <Input id={id} inputMode="numeric" autoComplete="off" disabled={!room} value={value}
          aria-invalid={Boolean(problem)} aria-describedby={`${id}-help`}
          onChange={(event) => { const next = typedPrep(event.target.value); if (next !== null) onType(next); }}
          className="h-11 w-24 text-base tabular-nums" />
        <span className="text-sm text-muted-foreground">{pick(locale, "minutes", "دقيقة")}</span>
      </div>
      <div id={`${id}-help`} className="grid gap-1.5 text-xs text-muted-foreground">
        {!room ? <p>{pick(locale, "This item already has 6 facts, the most it can have. Remove one (Products, under Product details) to add a time.", "الصنف فيه ٦ معلومات بالفعل، وده أقصى عدد. احذف واحدة (من المنتجات، تحت تفاصيل المنتج) علشان تضيف وقت.")}</p>
          : <p>{value
            ? pick(locale, "Guests see this in the item's window, and as the countdown after you confirm their order (your extra minutes are added).", "العميل بيشوف الوقت ده في نافذة الصنف، وكعدّاد بعد ما تأكد الطلب (وبتتضاف دقائقك الإضافية).")
            : pick(locale, "Empty: an order with no timed item uses the café's default time (set in Pager devices). A time typed here shows in the item's window and as the countdown after Confirm.", "لو فاضي: الطلب اللي مفيهوش صنف له وقت ياخد الوقت الثابت للكافيه (من أجهزة الاستدعاء). الوقت اللي تكتبه هنا يظهر للعميل في نافذة الصنف، وكعدّاد بعد التأكيد.")}</p>}
        {Number(value) > 180 && <p>{pick(locale, "A countdown runs up to 240 minutes, extra minutes included. Above that guests get none.", "العدّاد لحد ٢٤٠ دقيقة بالدقائق الإضافية. أكتر من كده مفيش عدّاد.")}</p>}
      </div>
      {words && <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <p>{pick(locale, `Guests now read “${words}”. Type a number to replace it.`, `العميل بيقرا دلوقتي «${words}». اكتب رقم بداله.`)}</p>
        <Button type="button" variant="outline" size="touch" onClick={() => onType("")}>{pick(locale, "Remove it", "احذفه")}</Button>
      </div>}
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    </div>
  );
}
