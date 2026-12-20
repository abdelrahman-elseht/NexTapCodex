// Owns the quick-actions step, in the shape of the demo pages (one Call, one WhatsApp): the phone number and the WhatsApp number (the page's Call and
// WhatsApp buttons, and what every WhatsApp "Book now" uses) are red until the owner confirms them; the rest are InstaPay links, Vodafone Cash, the
// social and other links (rows added with "+ أضف"), the Wi-Fi name and password (only with a plan that has visitor Wi-Fi), and the address.
// Excludes where each way is stored (quick-actions.ts, wifi.ts) and saving (the screen).
import { useState } from "react";
import { X } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import type { OnboardingCopy } from "../copy";
import { FieldRow } from "../field-row";
import { statusOf } from "../fields";
import { isInstapayAddress, isVodafoneNumber, type QuickExtras } from "../quick-actions";
import type { FieldStatuses, TextFieldKey } from "../types";
import { wifiProblem, type WifiForm } from "../wifi";

type ListKey = "instapay" | "links";
const EMPTY_LOOK = "border-2 border-dashed border-yellow-600 bg-yellow-50";

function Rows({ label, values, always, inputMode, placeholder, remove, onChange, invalid, invalidText }: {
  label: string; values: string[]; always: boolean; inputMode: "tel" | "url"; placeholder?: string; remove: string; onChange: (values: string[]) => void;
  /** A row that has text this says is wrong shows `invalidText` under it (in red) instead of being quietly dropped. */
  invalid?: (value: string) => boolean; invalidText?: string;
}) {
  const shown = always && values.length === 0 ? [""] : values;
  const set = (index: number, value: string) => onChange(shown.map((item, position) => (position === index ? value : item)));
  return (
    <>
      {shown.map((value, index) => {
        const bad = Boolean(invalid && value.trim() && invalid(value));
        return (
          <div key={index} className="grid gap-1" data-row>
            <div className="flex gap-2">
              <Input aria-label={label} dir="auto" inputMode={inputMode} value={value} placeholder={placeholder} autoComplete="off" aria-invalid={bad}
                className={`h-12 min-w-0 flex-1 rounded-[10px] px-3 text-base ${bad ? "border-2 border-red-600 bg-red-50" : value.trim() ? "border border-input bg-background" : EMPTY_LOOK}`} onChange={(event) => set(index, event.target.value)} />
              {(!always || shown.length > 1 || value) && (
                <button type="button" aria-label={remove} onClick={() => onChange(shown.filter((_, position) => position !== index))} className="flex size-12 shrink-0 items-center justify-center rounded-[10px] border text-muted-foreground">
                  <X aria-hidden="true" className="size-4" />
                </button>
              )}
            </div>
            {bad && invalidText && <p role="status" className="text-xs text-red-800">{invalidText}</p>}
          </div>
        );
      })}
    </>
  );
}

const AddButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="flex min-h-11 w-full items-center justify-center rounded-[10px] border-2 border-dashed border-yellow-600 bg-yellow-50 px-3 text-sm font-semibold">{label}</button>
);

/** The Wi-Fi name and password: saved on leaving a box, and only when they pass the page's rules (no password is an open network). */
function WifiFields({ t, wifi, onWifi }: { t: OnboardingCopy; wifi: WifiForm; onWifi: (form: WifiForm) => void }) {
  const q = t.quick;
  const [form, setForm] = useState(wifi);
  const [checked, setChecked] = useState(false);
  const problem = wifiProblem(form);
  const save = () => { setChecked(true); if (!wifiProblem(form)) onWifi(form); };
  const look = (bad: boolean, value: string) => (bad ? "border-2 border-red-600 bg-red-50" : value.trim() ? "border border-input bg-background" : EMPTY_LOOK);
  return (
    <>
      <div className="grid gap-1.5">
        <label htmlFor="ob-wifi-name" className="text-sm font-semibold">{q.fields.wifiName}</label>
        <Input id="ob-wifi-name" dir="auto" autoComplete="off" maxLength={32} value={form.ssid} aria-invalid={checked && problem === "name"}
          className={`h-12 rounded-[10px] px-3 text-base ${look(checked && problem === "name", form.ssid)}`} onChange={(event) => setForm({ ...form, ssid: event.target.value })} onBlur={save} />
        {checked && problem === "name" && <p role="status" className="text-xs text-red-800">{q.wifiBadName}</p>}
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="ob-wifi-password" className="text-sm font-semibold">{q.fields.wifiPassword}</label>
        <Input id="ob-wifi-password" dir="ltr" autoComplete="off" maxLength={63} value={form.password} aria-invalid={checked && problem === "password"}
          className={`h-12 rounded-[10px] px-3 text-base ${checked && problem === "password" ? "border-2 border-red-600 bg-red-50" : "border border-input bg-background"}`}
          onChange={(event) => setForm({ ...form, password: event.target.value })} onBlur={save} />
        <p role={checked && problem === "password" ? "status" : undefined} className={`text-xs ${checked && problem === "password" ? "text-red-800" : "text-muted-foreground"}`}>{checked && problem === "password" ? q.wifiBadPassword : q.wifiOpen}</p>
      </div>
    </>
  );
}

type Props = {
  t: OnboardingCopy; values: Record<TextFieldKey, string>; fields: FieldStatuses; aiFilled: ReadonlySet<TextFieldKey>; extras: QuickExtras;
  /** The Wi-Fi as saved, or null when the plan has no visitor Wi-Fi (the section is then left out). */
  wifi: WifiForm | null; onWifi: (form: WifiForm) => void;
  onExtras: (extras: QuickExtras) => void; onEdit: (key: TextFieldKey, value: string) => void; onConfirm: (key: TextFieldKey) => void;
};

export function QuickStep({ t, values, fields, aiFilled, extras, wifi, onWifi, onExtras, onEdit, onConfirm }: Props) {
  const q = t.quick;
  const field = (key: TextFieldKey, label: string, inputMode?: "tel", index?: number) => (
    <FieldRow id={`ob-${key}`} label={label} value={values[key]} status={statusOf(fields, key)} tags={t.page.tags} fromPhotos={aiFilled.has(key)} index={aiFilled.has(key) ? index : undefined}
      confirmLabel={t.confirmField} {...(inputMode ? { inputMode } : {})} {...(key === "address" ? { placeholder: q.addressPlaceholder } : {})} onChange={(value) => onEdit(key, value)} onConfirm={() => onConfirm(key)} />
  );
  const list = (key: ListKey, label: string, add: string, options: { always?: boolean; inputMode: "tel" | "url"; placeholder?: string; invalid?: (value: string) => boolean; invalidText?: string }) => {
    const items = extras[key];
    const show = items.length > 0 || options.always;
    return (
      <div className="grid gap-2" data-list={key}>
        {show && <Rows label={label} values={items} always={Boolean(options.always)} inputMode={options.inputMode} {...(options.placeholder ? { placeholder: options.placeholder } : {})} remove={t.remove}
          {...(options.invalid ? { invalid: options.invalid } : {})} {...(options.invalidText ? { invalidText: options.invalidText } : {})}
          onChange={(next) => onExtras({ ...extras, [key]: next })} />}
        {(!options.always || items.length > 0) && <AddButton label={add} onClick={() => onExtras({ ...extras, [key]: [...items, ""] })} />}
      </div>
    );
  };
  const vodafoneBad = extras.vodafone.trim() !== "" && !isVodafoneNumber(extras.vodafone.trim());
  return (
    <div className="grid gap-5">
      <h1 className="text-xl font-semibold leading-snug">{q.title}</h1>
      <section className="grid gap-3" aria-label={q.sections.calls}>
        <h2 className="text-[15px] font-semibold">{q.sections.calls}</h2>
        {field("phone", q.fields.mobile, "tel", 0)}
      </section>
      <section className="grid gap-3" aria-label={q.sections.whatsapp}>
        <h2 className="text-[15px] font-semibold">{q.sections.whatsapp}</h2>
        {field("whatsapp", q.fields.whatsapp, "tel", 1)}
      </section>
      <section className="grid gap-3" aria-label={q.sections.pay}>
        <h2 className="text-[15px] font-semibold">{q.sections.pay}</h2>
        <div className="grid gap-1.5"><span className="text-sm font-semibold">{q.fields.instapay}</span>{list("instapay", q.fields.instapay, q.more.instapay, { always: true, inputMode: "url", placeholder: q.linkPlaceholder, invalid: (value) => !isInstapayAddress(value), invalidText: q.instapayBad })}</div>
        <div className="grid gap-1.5">
          <label htmlFor="ob-vodafone" className="text-sm font-semibold">{q.fields.vodafone}</label>
          <Input id="ob-vodafone" dir="auto" inputMode="tel" value={extras.vodafone} aria-invalid={vodafoneBad} onChange={(event) => onExtras({ ...extras, vodafone: event.target.value })}
            className={`h-12 rounded-[10px] px-3 text-base ${vodafoneBad ? "border-2 border-red-600 bg-red-50" : extras.vodafone.trim() ? "border border-input bg-background" : EMPTY_LOOK}`} />
          {vodafoneBad && <p role="status" className="text-xs text-red-800">{q.vodafoneBad}</p>}
        </div>
      </section>
      <section className="grid gap-3" aria-label={q.sections.web}>
        <h2 className="text-[15px] font-semibold">{q.sections.web}</h2>
        <div className="grid gap-1.5"><span className="text-sm font-semibold">{q.fields.link}</span>{list("links", q.fields.link, q.more.link, { always: true, inputMode: "url", placeholder: q.linkPlaceholder })}</div>
      </section>
      {wifi && (
        <section className="grid gap-3" aria-label={q.sections.wifi}>
          <h2 className="text-[15px] font-semibold">{q.sections.wifi}</h2>
          <WifiFields t={t} wifi={wifi} onWifi={onWifi} />
        </section>
      )}
      <section className="grid gap-3" aria-label={q.sections.where}>
        <h2 className="text-[15px] font-semibold">{q.sections.where}</h2>
        {field("address", q.fields.address, undefined, 2)}
      </section>
    </div>
  );
}
