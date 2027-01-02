// Owns "Add": one box that takes a number or a link and says what it is, the icons in groups for picking instead, and
// for a number what it is used for (calls, WhatsApp, wallets), so it is typed once. Excludes reading the text
// (recognise.ts), the saved entry's own screen (entry-screen.tsx) and saving (the list screen saves what `onAdd` gets).
import { useRef, useState } from "react";
import { Check, ClipboardPaste } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { plainBox } from "@/apps/owner/number-text";
import { CONTACT_GROUPS, MAX_CONTACT_ENTRIES, MAX_CONTACT_NAME, MAX_CONTACT_VALUE, contactHref, isLinkKind, isPaymentKind, kindName, newContactEntry, type ContactEntry, type ContactKind } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import { pick, type Locale } from "../copy";
import { KindIcon, MainButton, Screen, SwitchLine, useLeaveGuard } from "./parts";
import { isAllZeros, isEgyptMobile, isNumberKind, recognise, valueFor, type Problem, type Recognised } from "./recognise";
import { MobileHint, SameAsPhone, phoneOf, sameNumber } from "./number-help";

type Use = "calls" | "whatsapp" | "vodafone-cash" | "orange-cash" | "instapay";
const USES: Use[] = ["calls", "whatsapp", "vodafone-cash", "orange-cash", "instapay"];

const PROBLEMS: Record<Problem, [string, string]> = {
  number: ["Type the whole number.", "اكتب الرقم كاملاً."],
  mobile: ["Wallets need an Egyptian mobile, 11 digits starting with 01.", "المحافظ تحتاج إلى رقم محمول مصري من 11 رقمًا يبدأ بـ 01."],
  email: ["Type the whole email address, like name@example.com.", "اكتب البريد كاملاً، مثل name@example.com."],
  link: ["Paste the whole link.", "الصق الرابط كاملاً."],
};

/** The same number or link twice as the same kind is not added again. */
const already = (list: ContactEntry[], next: ContactEntry) => list.some((entry) => entry.kind === next.kind && entry.value.trim() !== "" && (contactHref(entry) || entry.value) === (contactHref(next) || next.value));

export function AddScreen({ locale, entries, payments, onBack, onAdd, title, numberFirst, tour }: {
  locale: Locale;
  /** The header's words; "Add" when left out. */
  title?: string;
  entries: ContactEntry[];
  /** Opened from "How customers pay": only ways to pay. */
  payments: boolean;
  /** The new setup's order: the box first, the icons behind a button, the name box open, and no use ticked for a further number. */
  numberFirst?: boolean;
  /** Its "?", on Your page only. */
  tour?: React.ReactNode;
  onBack: () => void;
  onAdd: (added: ContactEntry[]) => void;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<ContactKind | null>(null);
  const [uses, setUses] = useState<Use[] | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [flags, setFlags] = useState<{ buttons: boolean; contact: boolean; footer: boolean } | null>(null);
  const [left, setLeft] = useState(false);
  const [icons, setIcons] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const guard = useLeaveGuard(locale, () => Boolean(text.trim()));
  const canPaste = typeof navigator !== "undefined" && Boolean(navigator.clipboard?.readText);

  const read: Recognised | { problem: Problem } | null = !text.trim() ? null : picked ? valueFor(picked, text) : recognise(text);
  const found = read && !("problem" in read) ? read : null;
  const problem = read && "problem" in read ? read.problem : null;
  // all zeros is no number: said as soon as it is a number's length, since the dead "Add" button gives no reason
  const zeros = (!picked || isNumberKind(picked)) && isAllZeros(text);
  const refused = !found && text.trim() !== "" && (left || (zeros && text.replace(/\D/g, "").length >= 8));
  // A phone or wallet number is used for one or more things; an email or a link is just itself.
  const numbered = found && (found.kind === "mobile" || found.kind === "landline" || found.kind === "whatsapp" || found.kind === "vodafone-cash" || found.kind === "orange-cash" || (found.kind === "instapay" && /^\+?\d+$/.test(found.value))) ? found : null;
  const mobile = numbered ? isEgyptMobile(numbered.value) : false;
  const offered = !numbered ? [] : USES.filter((use) => (payments ? ["vodafone-cash", "orange-cash", "instapay"].includes(use) : true) && (mobile || use === "calls" || use === "whatsapp"));
  const usual: Use[] = !numbered ? [] : picked && picked !== "mobile" && picked !== "landline" ? [picked as Use]
    : payments ? [found!.value.startsWith("012") ? "orange-cash" : "vodafone-cash"]
      : numberFirst && phoneOf(entries) ? [] : mobile ? ["calls", "whatsapp"] : ["calls"];
  const chosen = (uses ?? usual).filter((use) => offered.includes(use));

  function built(): ContactEntry[] {
    if (!found) return [];
    const make = (kind: ContactKind): ContactEntry => ({
      ...newContactEntry(kind, found.value.slice(0, MAX_CONTACT_VALUE)),
      ...(found.handle && isLinkKind(kind) ? { handle: found.handle.slice(0, 60) } : {}),
      ...(name?.trim() ? { name: name.trim() } : {}),
      ...(flags && !isPaymentKind(kind) ? flags : {}),
    });
    if (!numbered) return [make(found.kind)];
    return chosen.map((use) => make(use === "calls" ? (found.value.startsWith("01") || found.value.startsWith("+") ? "mobile" : "landline") : use));
  }
  const phone = picked === "whatsapp" && !entries.some((entry) => entry.kind === "whatsapp" && sameNumber(entry.value, phoneOf(entries))) ? phoneOf(entries) : "";
  const made = built();
  const fresh = made.filter((entry) => !already(entries, entry));
  const full = entries.length + fresh.length > MAX_CONTACT_ENTRIES;

  async function paste() {
    try {
      const value = (await navigator.clipboard.readText()).trim();
      if (value) { setText(value.slice(0, MAX_CONTACT_VALUE)); setUses(null); }
    } catch { /* the phone said no: the box is still there to paste into */ }
    box.current?.focus();
  }

  const pickKind = (kind: ContactKind) => { setPicked(kind); setUses(null); box.current?.focus(); };
  const useWords: Record<Use, [string, ContactKind]> = {
    calls: [t("Calls", "المكالمات"), mobile ? "mobile" : "landline"], whatsapp: [kindName("whatsapp", locale), "whatsapp"],
    "vodafone-cash": [kindName("vodafone-cash", locale), "vodafone-cash"], "orange-cash": [kindName("orange-cash", locale), "orange-cash"], instapay: [kindName("instapay", locale), "instapay"],
  };
  const caption = numbered ? (mobile ? t("Mobile number", "رقم المحمول") : t("Phone number", "رقم هاتف")) : picked ? kindName(picked, locale) : "";
  const groups = CONTACT_GROUPS.filter((group) => !payments || group.id === "payment");
  const placeholder = !picked ? t("Type or paste a number or a link", "اكتب أو الصق رقمًا أو رابطًا")
    : isNumberKind(picked) ? t("Type the number", "اكتب الرقم") : picked === "email" ? "name@example.com"
      : picked === "bank" ? t("Account number or IBAN", "رقم الحساب أو IBAN") : t("Paste the link or type your account name", "الصق الرابط أو اكتب اسم حسابك");

  return (
    <Screen locale={locale} title={title ?? t("Add", "إضافة")} testId="contact-add" help="contact.add" tour={tour} onBack={() => guard.leave(onBack)}
      footer={
        <MainButton>
          {full && <p role="alert" className="text-center text-sm text-destructive">{t("The list is full. Remove one first.", "القائمة ممتلئة. احذف واحدًا أولاً.")}</p>}
          {numberFirst && numbered && !chosen.length && <p role="status" className="text-center text-sm text-muted-foreground">{t("Tick what this number is for.", "حدّد استخدام هذا الرقم.")}</p>}
          {made.length > 0 && !fresh.length && <p role="alert" className="text-center text-sm text-muted-foreground">{t("You already added this.", "أضفته من قبل.")}</p>}
          <Button type="button" size="touch-lg" className="w-full text-base font-semibold" data-help="editor.done" disabled={!fresh.length || full} onClick={() => onAdd(fresh)}>{t("Add", "إضافة")}</Button>
        </MainButton>
      }>
      <div className="grid gap-2" data-help="editor.fields">
        <Input ref={box} data-help="tour.add.box" autoFocus dir="auto" autoComplete="off" autoCapitalize="none" enterKeyHint="done" aria-label={placeholder} placeholder={placeholder}
          inputMode={picked && isNumberKind(picked) ? "tel" : "text"} maxLength={MAX_CONTACT_VALUE} className="h-16 rounded-2xl text-center text-lg font-semibold placeholder:text-base placeholder:font-normal"
          value={text} aria-invalid={Boolean(refused && (problem || zeros))} onChange={(event) => { setText(plainBox(event.currentTarget)); setUses(null); setLeft(false); }}
          onBlur={() => setLeft(true)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setLeft(true); } }} />
        {caption && found && <p className="text-center text-sm text-muted-foreground">{caption}</p>}
        {picked === "mobile" && !found && <MobileHint locale={locale} centred />}
        {!text && phone && <SameAsPhone locale={locale} phone={phone} onPress={() => { setText(phone); setUses(null); }} />}
        {refused && (
          <p role="alert" className="text-center text-sm text-destructive">{zeros ? t("Check this number.", "راجع هذا الرقم.") : problem ? t(...PROBLEMS[problem]) : t("Type a whole number or link, or pick an icon below.", "اكتب رقمًا أو رابطًا كاملاً، أو اختر أيقونة بالأسفل.")}</p>
        )}
        {!text && canPaste && (
          <Button type="button" variant="secondary" size="touch-lg" className="w-full font-semibold" data-help="tour.add.paste" onClick={() => void paste()}>
            <ClipboardPaste aria-hidden="true" />{t("Paste", "لصق")}
          </Button>
        )}
      </div>

      {numbered && offered.length > 0 && (
        <fieldset data-help="tour.add.uses" className="grid gap-2">
          <legend className="mb-2 font-semibold">{t("Use it for", "استخدمه في")}</legend>
          {offered.map((use) => {
            const on = chosen.includes(use);
            return (
              <button key={use} type="button" role="checkbox" aria-checked={on} onClick={() => setUses(on ? chosen.filter((one) => one !== use) : [...chosen, use])}
                className={cn("flex min-h-14 items-center gap-3 rounded-xl border px-4 text-start font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50", on && "border-foreground")}>
                <KindIcon kind={useWords[use][1]} />
                <span className="flex-1">{useWords[use][0]}</span>
                <span aria-hidden="true" className={cn("grid size-6 place-content-center rounded-md border", on && "border-primary bg-primary text-primary-foreground")}>{on && <Check className="size-4" />}</span>
              </button>
            );
          })}
        </fieldset>
      )}

      {found && !numbered && (
        <div className="grid gap-2">
          <div data-help="tour.add.found" className="flex items-center gap-3 rounded-xl border p-3">
            <span className="grid size-12 shrink-0 place-content-center rounded-xl bg-muted"><KindIcon kind={found.kind} /></span>
            <span className="grid min-w-0"><span className="font-semibold">{kindName(found.kind, locale)}</span><span dir="auto" className="truncate text-sm text-muted-foreground rtl:text-right">{found.handle ?? found.value.replace(/^https?:\/\/(?:www\.)?/i, "")}</span></span>
          </div>
          <p className="text-center text-sm text-muted-foreground">
            {isPaymentKind(found.kind) ? t("It shows under Payment options on your page.", "يظهر في «طرق الدفع» بصفحتك.") : t("It shows on your page buttons and in the saved contact.", "يظهر في أزرار صفحتك وفي جهة الاتصال المحفوظة.")}
          </p>
        </div>
      )}

      {found && name === null && !(numberFirst && numbered) && (
        <Button type="button" variant="link" className="min-h-11 justify-self-center font-medium underline" data-help={numbered || isPaymentKind(found.kind) ? "tour.add.name" : "tour.add.change"} onClick={() => { setName(""); if (!numbered && !isPaymentKind(found.kind)) setFlags({ buttons: true, contact: true, footer: false }); }}>
          {numbered || isPaymentKind(found.kind) ? t("Give it a name", "أضف اسمًا") : t("Change where it shows or its name", "غيّر أين يظهر أو اسمه")}
        </Button>
      )}
      {found && (name !== null || (numberFirst && numbered)) && (
        <label data-help="tour.add.name" className="grid gap-1.5">
          <span className="text-sm text-muted-foreground">{t("Name (optional)", "الاسم (اختياري)")}</span>
          <Input autoFocus={!numberFirst} dir="auto" maxLength={MAX_CONTACT_NAME} className="h-12 text-base" placeholder={t("Delivery, Branch 2", "التوصيل، فرع ٢")} value={name ?? ""} onChange={(event) => setName(event.currentTarget.value)} />
        </label>
      )}
      {found && flags && !numbered && (
        <div data-help="tour.add.places" className="divide-y border-y">
          <SwitchLine label={t("Buttons on your page", "أزرار صفحتك")} checked={flags.buttons} onChange={(buttons) => setFlags({ ...flags, buttons })} />
          <SwitchLine label={t("Saved contact", "جهة الاتصال المحفوظة")} checked={flags.contact} onChange={(contact) => setFlags({ ...flags, contact })} />
          <SwitchLine label={t("Bottom of your page", "أسفل صفحتك")} checked={flags.footer} onChange={(footer) => setFlags({ ...flags, footer })} />
        </div>
      )}

      {numberFirst && !icons && !picked && !text.trim() && (
        <Button type="button" variant="link" className="min-h-11 justify-self-center font-medium underline" onClick={() => setIcons(true)}>{t("Or pick from the icons", "أو اختر من الأيقونات")}</Button>
      )}
      {(!found || picked) && !numbered && (!numberFirst || icons || picked || Boolean(text.trim())) && (
        <div className="grid gap-3">
          <h2 className="font-semibold">{t("Or pick from the icons", "أو اختر من الأيقونات")}</h2>
          {groups.map((group, index) => (
            <section key={group.id} data-help={index === 0 ? "tour.add.icons" : undefined} className="grid gap-2" aria-label={pick(locale, group.en, group.ar)}>
              <h3 className="text-sm font-medium text-muted-foreground">{pick(locale, group.en, group.ar)}</h3>
              <div className="grid grid-cols-4 gap-2">
                {group.kinds.map((kind) => (
                  <button key={kind} type="button" aria-pressed={picked === kind} onClick={() => pickKind(kind)}
                    className={cn("grid min-h-[4.5rem] content-center justify-items-center gap-1 rounded-xl px-1 text-center text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      picked === kind ? "bg-primary text-primary-foreground" : "bg-muted")}>
                    <KindIcon kind={kind} />
                    <span className="leading-tight">{kindName(kind, locale)}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {guard.question}
    </Screen>
  );
}
