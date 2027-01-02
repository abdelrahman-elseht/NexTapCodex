// Owns "Phone and links" and "How customers pay": the list of one or the other, "Add", one entry, and saving each change
// by itself with Undo. Both write the same list (domain/profile-contacts.ts withContactEntries).
// Excludes the add box (add-screen.tsx), one entry's fields (entry-screen.tsx) and publishing (the bar handed in).
import { useState, type ReactNode } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { TourButton } from "@/apps/owner/ui";
import { contactEntries, hasContactList, isPaymentKind, withContactEntries, type ContactEntry } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import { pick, type Locale } from "../copy";
import { countWords } from "../home/part-values";
import type { ProfileModel } from "../profile-model";
import { AddScreen } from "./add-screen";
import { phoneOf } from "./number-help";
import { EntryScreen } from "./entry-screen";
import { EntryRow, MainButton, Screen, entryLine } from "./parts";
import { useContactSave, type Update } from "./use-contact-save";

export type BarProps = { onUndo?: (() => void) | undefined; savedText?: string | undefined; extra?: ReactNode; problemOnly?: boolean };
export type ContactScreenProps = {
  locale: Locale;
  model: ProfileModel;
  update: Update;
  onSaved: () => void;
  onBack: () => void;
  /** The bar's Publish button is there, so it is the one main button and "Add" is the quieter one. */
  publishShown: boolean;
  bar: (saved: BarProps) => ReactNode;
};

type Open = { page: "list" } | { page: "add" } | { page: "entry"; id: string };

// what counts as a number of your own: "Change your phone or WhatsApp number" has nothing to open without one
const NUMBERS: ReadonlySet<string> = new Set(["mobile", "landline", "whatsapp", "sms"]);
const METHODS = /^\s*(instapay|إنستاباي|vodafone cash|فودافون كاش)\s*$/i;

// the Help marker of each list's Add button
const ADD_MARK = { contact: { help: "part.social-links" }, payments: { help: "editor.add" } };

export function NumbersScreen({ payments, startAdding, locale, model, update, onSaved, onBack, publishShown, bar, onPayments }: ContactScreenProps & {
  /** "How customers pay" rather than "Phone and links". */
  payments: boolean;
  startAdding?: boolean | undefined;
  onPayments: () => void;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [open, setOpen] = useState<Open>(startAdding ? { page: "add" } : { page: "list" });
  const saving = useContactSave({ model, update, onSaved, locale });
  const entries = contactEntries(model);
  const mine = (entry: ContactEntry) => isPaymentKind(entry.kind) === payments;
  const shown = entries.filter(mine);
  const ways = entries.filter((entry) => isPaymentKind(entry.kind));
  // what customers see under Payment options: an entry with nothing to pay to is left off
  const shownWays = hasContactList(model) ? ways.filter((entry) => entry.value.trim()).length + model.payments.filter((image) => !METHODS.test(image.alt)).length : model.payments.length;
  const orders = entries.find((entry) => entry.kind === "whatsapp")?.id;
  const second = model.languageSwitch ? (model.language === "ar" ? "en" : "ar") : null;
  // Methods an older page wrote in its own words: they stay on the page until removed here.
  const others = payments ? model.payments.filter((image) => !METHODS.test(image.alt)) : [];

  const change = (edit: (list: ContactEntry[]) => ContactEntry[], text?: string) =>
    saving.save((now) => withContactEntries(now, edit(contactEntries(now))), text);

  if (open.page === "add") {
    return (
      <AddScreen tour={<TourButton sub="page-contact-add" />} locale={locale} entries={entries} payments={payments} onBack={() => setOpen({ page: "list" })}
        onAdd={(added) => {
          setOpen({ page: "list" });
          const elsewhere = added.some((entry) => isPaymentKind(entry.kind) !== payments);
          void change((list) => [...list, ...added], !elsewhere ? t("Added.", "تمت الإضافة.")
            : payments ? t("Added. Phone numbers are under Phone and links.", "تمت الإضافة. الأرقام في «الأرقام والروابط».")
              : t("Added. Ways to pay are under How customers pay.", "تمت الإضافة. طرق الدفع في «كيف يدفع العملاء»."));
        }} />
    );
  }

  const entry = open.page === "entry" ? entries.find((one) => one.id === open.id) : undefined;
  if (entry) {
    const group = entries.filter((one) => isPaymentKind(one.kind) === isPaymentKind(entry.kind));
    const at = group.findIndex((one) => one.id === entry.id);
    return (
      <EntryScreen key={`${entry.id}-${JSON.stringify(entry)}`} locale={locale} entry={entry} phone={phoneOf(entries)} orders={entry.id === orders} second={second}
        canMoveUp={at > 0} canMoveDown={at < group.length - 1} onBack={() => setOpen({ page: "list" })} footer={bar(saving.barProps)}
        onSave={(next) => { setOpen({ page: "list" }); void change((list) => list.map((one) => (one.id === next.id ? next : one))); }}
        onMove={(step) => void change((list) => {
          const same = list.filter((one) => isPaymentKind(one.kind) === isPaymentKind(entry.kind));
          const from = same.findIndex((one) => one.id === entry.id);
          const to = same[from + step];
          if (from < 0 || !to) return list;
          return list.map((one) => (one.id === entry.id ? to : one.id === to.id ? same[from]! : one));
        }, t("Moved.", "تم النقل."))}
        onRemove={() => { setOpen({ page: "list" }); void change((list) => list.filter((one) => one.id !== entry.id), t("Removed.", "تم الحذف.")); }} />
    );
  }

  // Adding opens a new save: an earlier answer is not about it.
  const add = (quiet: boolean) => (
    <Button type="button" size="touch-lg" variant={quiet ? "secondary" : "default"} className="w-full text-base font-semibold" data-help={ADD_MARK[payments ? "payments" : "contact"].help} onClick={() => { saving.forget(); setOpen({ page: "add" }); }}>
      <Plus aria-hidden="true" />{t("Add", "إضافة")}
    </Button>
  );
  const rowLine = (one: ContactEntry) => (one.value.trim() ? entryLine(one)
    : one.kind === "location" ? model.location || t("Add a map link", "أضف رابط الخريطة") : t("Add the number or link", "أضف الرقم أو الرابط"));

  return (
    <Screen locale={locale} title={payments ? t("How customers pay", "كيف يدفع العملاء") : t("Phone and links", "الأرقام والروابط")} testId={payments ? "page-payments" : "page-contact"}
      onBack={onBack} tour={payments ? <TourButton sub="page-payments" /> : <TourButton sub="page-contact" />}
      footer={
        <>
          {!publishShown && <MainButton>{add(false)}</MainButton>}
          {bar({ ...saving.barProps, ...(publishShown ? { extra: add(true) } : {}) })}
        </>
      }>
      {!payments && <p className="text-muted-foreground">{t("Add it once, then choose where it shows.", "أضفه مرة واحدة، ثم اختر أين يظهر.")}</p>}
      {shown.length === 0 && others.length === 0 && (
        <div data-help="tour.contact.empty"><p data-help={payments ? undefined : "contact.none"} className="rounded-xl bg-muted px-3 py-3 text-center text-sm text-muted-foreground">
          {payments ? t("No ways to pay yet. Customers see none on your page.", "لا توجد طرق دفع بعد. لا يرى العملاء أيًا منها.") : t("No numbers or links yet.", "لا توجد أرقام أو روابط بعد.")}
        </p></div>
      )}
      {/* The number lesson says how to add one when only links are left (an empty list says so above). */}
      {!payments && shown.length > 0 && !shown.some((one) => NUMBERS.has(one.kind)) && <span className="sr-only m-0" data-help="contact.none" />}
      <ul className="grid grid-cols-1 divide-y border-y" data-help="part.contact-actions">
        {shown.map((one) => (
          <EntryRow key={one.id} locale={locale} entry={one} line={rowLine(one)} onPress={() => { saving.forget(); setOpen({ page: "entry", id: one.id }); }} />
        ))}
        {others.map((image) => (
          <li key={image.alt} className="flex min-h-14 items-center justify-between gap-3 py-2">
            <bdi className="font-semibold">{image.alt}</bdi>
            <Button type="button" variant="ghost" className="min-h-11 text-destructive"
              onClick={() => void saving.save((now) => ({ ...now, payments: now.payments.filter((payment) => payment.alt !== image.alt) }), t("Removed.", "تم الحذف."))}>{t("Remove", "حذف")}</Button>
          </li>
        ))}
      </ul>
      {!payments && (
        <button type="button" data-help="tour.contact.payments" onClick={onPayments} className="flex min-h-14 items-center gap-3 text-start font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="flex-1">{t("How customers pay", "كيف يدفع العملاء")}</span>
          <span className="text-sm text-muted-foreground">{countWords(shownWays, locale,
            { none: ["None yet", "لا يوجد بعد"], one: ["1 way", "طريقة واحدة"], two: "طريقتان", few: "طرق", many: ["ways", "طريقة"] })}</span>
          <ChevronRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
        </button>
      )}
      {saving.undone && <p role="status" className="text-center text-sm text-muted-foreground">{t("Undone.", "تم التراجع.")}</p>}
    </Screen>
  );
}
