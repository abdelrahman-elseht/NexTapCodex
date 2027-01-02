// Owns one saved number or link: its value, its own name, the account name a social card shows, the three places it
// shows, its place in the list and Remove. Excludes the list and saving (numbers-screen.tsx) and Add (add-screen.tsx).
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { TourButton } from "@/apps/owner/ui";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { plainBox } from "@/apps/owner/number-text";
import { MAX_CONTACT_NAME, MAX_CONTACT_VALUE, isLinkKind, isPaymentKind, kindName, type ContactEntry } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import { pick, type Locale } from "../copy";
import { MainButton, Screen, SwitchLine, useLeaveGuard } from "./parts";
import { isNumberKind, valueFor } from "./recognise";
import { MobileHint, SameAsPhone, sameNumber } from "./number-help";

const HINTS = {
  number: ["Type the whole number.", "اكتب الرقم كاملاً."],
  mobile: ["Wallets need an Egyptian mobile, 11 digits starting with 01.", "المحافظ تحتاج إلى رقم محمول مصري من 11 رقمًا يبدأ بـ 01."],
  email: ["Type the whole email address, like name@example.com.", "اكتب البريد كاملاً، مثل name@example.com."],
  link: ["Paste the whole link.", "الصق الرابط كاملاً."],
} as const;

type Words = { name?: string | undefined; handle?: string | undefined };

export function EntryScreen({ locale, entry, phone, orders, second, canMoveUp, canMoveDown, onBack, onSave, onMove, onRemove, footer }: {
  locale: Locale;
  entry: ContactEntry;
  /** The page's phone number, for the WhatsApp shortcut; "" when there is none. */
  phone: string;
  /** Guests' orders go to this WhatsApp number. */
  orders: boolean;
  /** The page's other language, when it has both. */
  second: "en" | "ar" | null;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onBack: () => void;
  onSave: (entry: ContactEntry) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
  /** The Publish bar, shown while nothing typed here waits for Save. */
  footer: React.ReactNode;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [value, setValue] = useState(entry.value);
  const [name, setName] = useState(entry.name ?? "");
  const [handle, setHandle] = useState(entry.handle ?? "");
  const [other, setOther] = useState<Words>(second ? entry.i18n?.[second] ?? {} : {});
  const [flags, setFlags] = useState({ buttons: entry.buttons, contact: entry.contact, footer: entry.footer });
  const payment = isPaymentKind(entry.kind);
  const social = isLinkKind(entry.kind);

  // A location may be left with no link: the button then has nowhere to go, as it always could.
  const read = value === entry.value || (!value.trim() && entry.kind === "location") ? null : valueFor(entry.kind, value);
  const problem = read && "problem" in read ? read.problem : null;
  const next = (): ContactEntry => {
    const made: ContactEntry = { ...entry, ...flags, value: read && !("problem" in read) ? read.value : value.trim() };
    if (name.trim()) made.name = name.trim(); else delete made.name;
    if (handle.trim()) made.handle = handle.trim(); else delete made.handle;
    if (second) {
      const words = Object.fromEntries(Object.entries(other).filter(([, text]) => text?.trim())) as Words;
      const i18n = { ...entry.i18n };
      if (Object.keys(words).length) i18n[second] = words; else delete i18n[second];
      if (Object.keys(i18n).length) made.i18n = i18n; else delete made.i18n;
    }
    return made;
  };
  const dirty = JSON.stringify(next()) !== JSON.stringify(entry);
  const guard = useLeaveGuard(locale, () => dirty);
  const box = "h-12 text-base";
  const action = "h-12 font-semibold";
  const inOther = second === "ar" ? t("in Arabic", "بالعربية") : t("in English", "بالإنجليزية");

  return (
    <Screen locale={locale} title={kindName(entry.kind, locale)} testId="contact-entry" help="contact.entry" tour={<TourButton sub="page-contact-entry" />} onBack={() => guard.leave(onBack)}
      footer={dirty ? (
        <MainButton>
          {problem && <p role="alert" className="text-center text-sm text-destructive">{t(HINTS[problem][0], HINTS[problem][1])}</p>}
          <Button type="button" size="touch-lg" className="w-full text-base font-semibold" data-help="editor.done" disabled={Boolean(problem) || (!value.trim() && entry.kind !== "location")} onClick={() => onSave(next())}>{t("Save", "حفظ")}</Button>
        </MainButton>
      ) : footer}>
      <div className="grid gap-4" data-help="editor.fields">
        <label data-help="tour.entry.value" className="grid gap-1.5">
          <span className="text-sm text-muted-foreground">{isNumberKind(entry.kind) ? t("Number", "الرقم") : entry.kind === "email" ? t("Email", "البريد") : entry.kind === "bank" ? t("Account number or IBAN", "رقم الحساب أو IBAN") : t("Link", "الرابط")}</span>
          <Input dir="ltr" autoComplete="off" autoCapitalize="none" inputMode={isNumberKind(entry.kind) ? "tel" : "text"} maxLength={MAX_CONTACT_VALUE} className={box}
            value={value} aria-invalid={Boolean(problem)} onChange={(event) => setValue(plainBox(event.currentTarget))} />
          {entry.kind === "mobile" && <MobileHint locale={locale} />}
          {orders && <span className="text-sm text-muted-foreground">{t("Orders go to this number.", "الطلبات تصل على هذا الرقم.")}</span>}
        </label>
        {entry.kind === "whatsapp" && phone && !sameNumber(value, phone) && <SameAsPhone locale={locale} phone={phone} onPress={() => setValue(phone)} />}
        <label data-help="tour.entry.name" className="grid gap-1.5">
          <span className="text-sm text-muted-foreground">{t("Name (optional)", "الاسم (اختياري)")}</span>
          <Input dir="auto" maxLength={MAX_CONTACT_NAME} className={box} placeholder={t("Delivery, Branch 2", "التوصيل، فرع ٢")} value={name} onChange={(event) => setName(event.currentTarget.value)} />
        </label>
        {second && (name.trim() || other.name) && (
          <label className="grid gap-1.5">
            <span className="text-sm text-muted-foreground">{t("Name", "الاسم")} {inOther}</span>
            <Input dir={second === "ar" ? "rtl" : "ltr"} maxLength={MAX_CONTACT_NAME} className={box} value={other.name ?? ""} onChange={(event) => setOther({ ...other, name: event.currentTarget.value })} />
          </label>
        )}
        {social && (
          <label data-help="tour.entry.handle" className="grid gap-1.5">
            <span className="text-sm text-muted-foreground">{t("Account name on the card (optional)", "اسم الحساب على البطاقة (اختياري)")}</span>
            <Input dir="auto" autoComplete="off" maxLength={60} className={box} placeholder="@yourpage" value={handle} onChange={(event) => setHandle(event.currentTarget.value)} />
          </label>
        )}
      </div>
      {!payment && (
        <div data-help="tour.entry.places" className="divide-y border-y">
          <SwitchLine label={t("Buttons on your page", "أزرار صفحتك")} checked={flags.buttons} onChange={(buttons) => setFlags({ ...flags, buttons })}
            note={social && !flags.buttons ? t("It shows in the Social links part of your page.", "يظهر في جزء «روابط التواصل» بصفحتك.") : undefined} />
          <SwitchLine label={t("Saved contact", "جهة الاتصال المحفوظة")} checked={flags.contact} onChange={(contact) => setFlags({ ...flags, contact })} />
          <SwitchLine label={t("Bottom of your page", "أسفل صفحتك")} checked={flags.footer} onChange={(on) => setFlags({ ...flags, footer: on })} />
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <Button type="button" variant="secondary" data-help="tour.entry.move" className={action} disabled={!canMoveUp || dirty} onClick={() => onMove(-1)}>{t("Move up", "نقل لأعلى")}</Button>
        <Button type="button" variant="secondary" className={action} disabled={!canMoveDown || dirty} onClick={() => onMove(1)}>{t("Move down", "نقل لأسفل")}</Button>
        <Button type="button" variant="secondary" data-help="tour.entry.remove" className={cn(action, "text-destructive")} onClick={onRemove}>{t("Remove", "حذف")}</Button>
      </div>
      {guard.question}
    </Screen>
  );
}
