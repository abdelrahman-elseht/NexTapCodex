// Owns the payment options editor: payment method chips and the Vodafone Cash number.
// Method chips add or remove the matching payments entry; the number is validated by validation.ts before Done.
// The payment disclaimer field is gone: the owner removed it from the public page, so the stored paymentDetailsNote is left untouched but not shown.
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "../copy";
import type { ProfileImage, ProfileModel } from "../profile-model";
import { Chips, Field } from "./controls";
import type { EditorProps } from "./types";
import { plainDigits } from "@/apps/owner/number-text";

const METHODS = [
  { value: "instapay", label: "InstaPay", file: "/profile-assets/site/assets/icon-instapay.svg", alt: "InstaPay" },
  { value: "vodafone", label: "Vodafone Cash", file: "/profile-assets/site/assets/icon-vodafone.svg", alt: "Vodafone Cash" },
] as const;

type MethodValue = (typeof METHODS)[number]["value"];

function isSelected(payments: ProfileImage[], method: (typeof METHODS)[number]): boolean {
  return payments.some((payment) => payment.alt.toLowerCase() === method.alt.toLowerCase());
}

export function PaymentsEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const selected = METHODS.filter((method) => isSelected(model.payments, method)).map((method) => method.value);
  const toggle = (value: MethodValue, on: boolean) => {
    const method = METHODS.find((entry) => entry.value === value)!;
    const others = model.payments.filter((payment) => payment.alt.toLowerCase() !== method.alt.toLowerCase());
    const payments = on ? [...others, { src: method.file, alt: method.alt }] : others;
    const next: ProfileModel = { ...model, payments };
    if (!on && value === "vodafone") delete next.vodafoneCash;
    onChange(next);
  };
  const vodafoneOn = selected.includes("vodafone");
  return (
    <div data-help="editor.fields" className="grid gap-5">
      <Chips<MethodValue>
        label={pick(locale, "Payment methods", "طرق الدفع")}
        selected={selected}
        options={METHODS.map((method) => ({ value: method.value, label: method.label }))}
        onToggle={toggle}
      />
      {vodafoneOn && (
        <Field
          id="payments-vodafone"
          label={pick(locale, "Vodafone Cash number", "رقم فودافون كاش")}
          hint={pick(locale, "11 digits, for example 01012345678.", "11 رقماً، مثل 01012345678.")}
        >
          <Input
            id="payments-vodafone"
            type="tel"
            inputMode="numeric"
            dir="ltr"
            maxLength={11}
            autoComplete="off"
            className="h-11 text-base"
            value={model.vodafoneCash?.number ?? ""}
            onChange={(event) => {
              const digits = plainDigits(event.target.value).replace(/\D/g, "").slice(0, 11);
              onChange({ ...model, vodafoneCash: { number: digits } });
            }}
          />
        </Field>
      )}
    </div>
  );
}
