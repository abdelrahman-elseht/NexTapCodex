// Owns the cart step, shown only with the ordering entitlement: the tax (14% unless changed or removed), whether on-site orders carry a
// service charge (12% when yes, asked on every page) and the delivery fee (not asked of a dine-in-only page). The values are the page's `orderCharges`.
// Excludes the rules and writing (cart.ts).
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { Labeled, INPUT_CLASS } from "../check-card";
import { asksDelivery, cartProblem, serviceNote, DEFAULT_TAX, type CartForm, type TaxChoice } from "../cart";
import type { OrderMode } from "../api";
import type { OnboardingCopy } from "../copy";
import { plainDigits } from "@/apps/owner/number-text";

type Props = { t: OnboardingCopy; form: CartForm; modes: readonly OrderMode[]; onChange: (form: CartForm) => void };

function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return <Button type="button" size="touch" variant={on ? "default" : "outline"} aria-pressed={on} onClick={onPress}>{label}</Button>;
}

export function CartStep({ t, form, modes, onChange }: Props) {
  const c = t.cart;
  const problem = cartProblem(form, modes);
  const tax = (choice: TaxChoice) => onChange({ ...form, tax: choice });
  return (
    <div className="grid gap-5">
      <h1 className="text-xl font-semibold leading-snug">{c.title}</h1>
      <section className="grid gap-2" aria-label={c.tax.title}>
        <h2 className="text-[15px] font-semibold">{c.tax.title}</h2>
        <p className="text-sm text-muted-foreground">{c.tax.ask}</p>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={c.tax.title}>
          <Choice label={c.tax.keep(DEFAULT_TAX)} on={form.tax === "keep"} onPress={() => tax("keep")} />
          <Choice label={c.tax.edit} on={form.tax === "edit"} onPress={() => tax("edit")} />
          <Choice label={c.tax.none} on={form.tax === "none"} onPress={() => tax("none")} />
        </div>
        {form.tax === "edit" && (
          <Labeled label={c.tax.percent}><Input dir="ltr" inputMode="decimal" value={form.taxPercent} aria-invalid={problem === "tax"} className={INPUT_CLASS} onChange={(event) => onChange({ ...form, taxPercent: plainDigits(event.target.value) })} /></Labeled>
        )}
      </section>
      <section className="grid gap-2" aria-label={c.service.title}>
        <h2 className="text-[15px] font-semibold">{c.service.title}</h2>
        <p className="text-sm text-muted-foreground">{c.service.ask}</p>
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={c.service.title}>
          <Choice label={c.service.yes} on={form.service} onPress={() => onChange({ ...form, service: true })} />
          <Choice label={c.service.no} on={!form.service} onPress={() => onChange({ ...form, service: false })} />
        </div>
        {form.service && (
          <Labeled label={c.service.percent}><Input dir="ltr" inputMode="decimal" value={form.servicePercent} aria-invalid={problem === "service"} className={INPUT_CLASS} onChange={(event) => onChange({ ...form, servicePercent: plainDigits(event.target.value) })} /></Labeled>
        )}
        {serviceNote(modes) && <p className="text-xs text-muted-foreground">{c.service.note}</p>}
      </section>
      {asksDelivery(modes) && (
        <section className="grid gap-2" aria-label={c.delivery.title}>
          <h2 className="text-[15px] font-semibold">{c.delivery.title}</h2>
          <Labeled label={c.delivery.fee} note={c.delivery.hint}><Input dir="ltr" inputMode="decimal" value={form.deliveryFee} aria-invalid={problem === "delivery"} className={INPUT_CLASS} onChange={(event) => onChange({ ...form, deliveryFee: plainDigits(event.target.value) })} /></Labeled>
        </section>
      )}
      {problem && <p role="alert" className="text-sm text-red-700">{c.bad}</p>}
    </div>
  );
}
