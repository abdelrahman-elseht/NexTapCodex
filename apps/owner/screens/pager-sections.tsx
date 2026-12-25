// Pager devices screen parts for phones and tables: one phone's row, the view a pressed phone opens (name, the tables it
// rings for, Save, Remove), the number of tables, and the sentences that say which phone rings. Copy and form state only;
// rules come from workers/phase1-foundation/src/domain/pager-tables.ts and pager-push.ts, API calls from ../pager-devices.ts.
import { useEffect, useState, type Ref } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { formatTableList, maxTableCount, parseTableList, sectionSummary, storedTables } from "@/workers/phase1-foundation/src/domain/pager-tables";
import type { PagerDevice } from "../pager-devices";
import { plainDigits, readWhole } from "../number-text";
import { arCount } from "@/apps/shared/plural";

type Locale = "en" | "ar";

/** Above this many tables a button each is too long a list, so the numbers are typed. */
export const maxTableButtons = 60;

const en = {
  tables: "Tables",
  tableCount: "Number of tables",
  tableHelp: (n: number | null) => n ? `Guests can order for tables 1 to ${n}.` : "No limit yet: guests can type any table number.",
  noLimit: "No limit",
  save: "Save",
  saving: "Saving…",
  savedCount: (n: number | null, clipped: number) => `${n ? `Tables set to ${n}.` : "Table limit removed."}${clipped ? ` ${clipped === 1 ? "One phone's tables were" : `${clipped} phones' tables were`} trimmed to fit.` : ""}`,
  countInvalid: `Enter a whole number from 1 to ${maxTableCount}, or leave it empty.`,
  name: "Name",
  namePlaceholder: "e.g. Ahmed",
  phone: (i: number) => `Phone ${i}`,
  ringsFor: "Tables it rings for",
  allTables: "All tables",
  someTables: "Only these tables",
  tablesPlaceholder: "e.g. 1-5, 8",
  tablesLine: (list: string, one: boolean) => `${one ? "Table" : "Tables"} ${list}`,
  to: (a: number, b: number) => `${a} to ${b}`,
  and: " and ",
  comma: ", ",
  tablesInvalid: "Write table numbers and ranges, such as 1-5, 8.",
  tablesOutOfRange: (n: number | null) => n ? `Use tables from 1 to ${n}.` : `Use tables from 1 to ${maxTableCount}.`,
  thisPhone: "This phone",
  quiet: "Does not ring on your plan",
  added: "Added",
  remove: "Remove phone",
  back: "Back",
  onePlan: (name: string) => `Only one phone rings on your plan: ${name}.`,
  onlyPhone: (name: string) => `${name} rings for every order.`,
  everyPhone: "Every connected phone rings for every order.",
  split: "Each phone rings only for its tables. A table no phone has, or whose phones can't be reached, rings every phone.",
  remote: "Delivery and pickup orders ring every phone.",
  uncovered: (list: string, one: boolean) => one ? `No waiter has table ${list}, so it rings every phone.` : `No waiter has tables ${list}, so they ring every phone.`,
  shared: (list: string, one: boolean) => one ? `Table ${list} rings more than one phone.` : `Tables ${list} ring more than one phone.`,
};
type Copy = typeof en;
const ar: Copy = {
  tables: "الطاولات",
  tableCount: "عدد الطاولات",
  tableHelp: (n) => n ? `يمكن للعملاء الطلب للطاولات من 1 إلى ${n}.` : "لا يوجد حد بعد: يمكن للعميل كتابة أي رقم طاولة.",
  noLimit: "بلا حد",
  save: "حفظ",
  saving: "جار الحفظ…",
  savedCount: (n, clipped) => `${n ? `تم ضبط عدد الطاولات على ${n}.` : "تمت إزالة حد الطاولات."}${clipped ? ` تم تقليص طاولات ${arCount(clipped, ["هاتف واحد", "هاتفين", "هواتف", "هاتفًا"])} لتناسب العدد.` : ""}`,
  countInvalid: `اكتب رقمًا صحيحًا من 1 إلى ${maxTableCount}، أو اتركه فارغًا.`,
  name: "الاسم",
  namePlaceholder: "مثلًا أحمد",
  phone: (i) => `هاتف ${i}`,
  ringsFor: "الطاولات التي يرن لها",
  allTables: "كل الطاولات",
  someTables: "طاولات محددة فقط",
  tablesPlaceholder: "مثلًا 1-5، 8",
  tablesLine: (list, one) => `${one ? "الطاولة" : "الطاولات"} ${list}`,
  to: (a, b) => `${a} إلى ${b}`,
  and: " و",
  comma: "، ",
  tablesInvalid: "اكتب أرقام الطاولات والنطاقات، مثل 1-5، 8.",
  tablesOutOfRange: (n) => `استخدم طاولات من 1 إلى ${n ?? maxTableCount}.`,
  thisPhone: "هذا الهاتف",
  quiet: "لا يرن في باقتك",
  added: "أضيف في",
  remove: "إزالة الهاتف",
  back: "رجوع",
  onePlan: (name) => `هاتف واحد فقط يرن في باقتك: ${name}.`,
  onlyPhone: (name) => `${name} يرن لكل الطلبات.`,
  everyPhone: "كل هاتف مرتبط يرن لكل الطلبات.",
  split: "كل هاتف يرن لطاولاته فقط. الطاولة التي ليست مع أي هاتف، أو التي لا يمكن الوصول لهواتفها، ترن على كل الهواتف.",
  remote: "طلبات التوصيل والاستلام ترن على كل الهواتف.",
  uncovered: (list, one) => `لا يوجد نادل ${one ? "للطاولة" : "للطاولات"} ${list}، لذلك ترن على كل الهواتف.`,
  shared: (list, one) => `${one ? "الطاولة" : "الطاولات"} ${list} ترن على أكثر من هاتف.`,
};
export const sectionCopy = (locale: Locale): Copy => (locale === "en" ? en : ar);

/** A list of table numbers as people say it: "1 to 4", "2 and 5 to 8". */
export function sayTables(tables: readonly number[], locale: Locale): string {
  const t = sectionCopy(locale);
  const parts: string[] = [];
  for (let i = 0; i < tables.length; i++) {
    const start = tables[i]!;
    let end = start;
    while (tables[i + 1] === end + 1) end = tables[++i]!;
    if (end - start >= 2) parts.push(t.to(start, end));
    else { parts.push(String(start)); if (end !== start) parts.push(String(end)); }
  }
  const last = parts.pop();
  return parts.length ? `${parts.join(t.comma)}${t.and}${last}` : last ?? "";
}

export const phoneName = (device: PagerDevice, index: number, locale: Locale) => device.label ?? sectionCopy(locale).phone(index + 1);

/** What a phone rings for; with no waiter sections in the plan a saved section is not used, so it is not shown. */
export function tablesText(value: string | null, sections: boolean, locale: Locale): string {
  const t = sectionCopy(locale);
  const tables = sections ? storedTables(value) : null;
  return tables?.length ? t.tablesLine(sayTables(tables, locale), tables.length === 1) : t.allTables;
}

export function PhoneRow({ locale, device, index, sections, quiet, onOpen }: {
  locale: Locale; device: PagerDevice; index: number; sections: boolean; quiet: boolean; onOpen: () => void;
}) {
  const t = sectionCopy(locale);
  return (
    <li className="border-b">
      <button type="button" id={`phone-row-${device.id}`} onClick={onOpen} data-phone={device.id}
        className="flex min-h-16 w-full items-center justify-between gap-3 rounded-md py-3 text-start transition-transform active:scale-[0.99]">
        <span className="grid min-w-0 gap-0.5">
          <span className="truncate font-medium"><bdi>{phoneName(device, index, locale)}</bdi></span>
          <span className="text-sm text-muted-foreground">
            {[quiet ? t.quiet : tablesText(device.tables, sections, locale), ...(device.thisDevice ? [t.thisPhone] : [])].join(" · ")}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground rtl:rotate-180" />
      </button>
    </li>
  );
}

/** One table button or "All tables": chosen is dark with white text. */
function Choice({ chosen, onPick, className, children }: { chosen: boolean; onPick: () => void; className?: string; children: React.ReactNode }) {
  return (
    <Button type="button" variant={chosen ? "default" : "secondary"} aria-pressed={chosen} onClick={onPick}
      className={cn("h-12 text-base tabular-nums", className)}>{children}</Button>
  );
}

/** The view a pressed phone opens. canEdit false (no cashier ring in the plan, or the plan not read yet) shows it and keeps
 *  only Remove; sections false (no waiter sections: tier 4) edits the name only, and the saved section is left alone. */
export function PhoneView({ locale, pageName, device, index, tableCount, added, note, error, busy, onSave, onBack, onRemove, canEdit = true, sections = true, headingRef }: {
  locale: Locale; pageName: string; device: PagerDevice; index: number; tableCount: number | null; added: string; note?: string | null;
  error?: string | null; busy: boolean; canEdit?: boolean; sections?: boolean; headingRef?: Ref<HTMLHeadingElement>;
  onSave: (value: { label: string | null; tables?: string | null }) => void; onBack: () => void; onRemove: () => void;
}) {
  const t = sectionCopy(locale);
  const saved = storedTables(device.tables);
  const [label, setLabel] = useState(device.label ?? "");
  const [chosen, setChosen] = useState<number[]>(saved ?? []);
  // With no number of tables, or very many, the numbers are typed instead of tapped.
  const typed = !tableCount || tableCount > maxTableButtons;
  const [some, setSome] = useState(device.tables !== null);
  const [text, setText] = useState(device.tables?.replace(/,/g, ", ") ?? "");
  const [invalid, setInvalid] = useState<string | null>(null);
  const tables = typed ? (some ? text : null) : chosen.length ? formatTableList(chosen) : null;
  const before = typed ? (device.tables === null ? null : device.tables.replace(/,/g, ", ")) : saved?.length ? formatTableList(saved) : null;
  const dirty = label.trim() !== (device.label ?? "") || (sections && tables !== before);
  const save = () => {
    if (sections && typed && some) {
      const parsed = parseTableList(text, tableCount);
      if (!parsed.ok) { setInvalid(parsed.error === "out_of_range" ? t.tablesOutOfRange(tableCount) : t.tablesInvalid); return; }
    }
    setInvalid(null);
    onSave(sections ? { label: label.trim() || null, tables } : { label: label.trim() || null });
  };
  const toggle = (n: number) => setChosen((list) => list.includes(n) ? list.filter((one) => one !== n) : [...list, n].sort((a, b) => a - b));
  const id = `pager-device-${device.id}`;
  return (
    // data-busy: an unsaved change here makes the window about orders that rang no phone wait (unrung/busy.ts).
    <div className="grid gap-5" data-testid="phone-view" data-busy={dirty && canEdit ? "" : undefined}>
      <Button type="button" variant="ghost" size="touch" className="-ms-2 justify-self-start" onClick={onBack}>
        <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />{pageName}
      </Button>
      <div className="grid gap-1">
        <h1 ref={headingRef} tabIndex={-1} className="text-xl font-semibold tracking-tight break-words"><bdi>{phoneName(device, index, locale)}</bdi></h1>
        <p className="text-sm text-muted-foreground">{[`${t.added} ${added}`, ...(device.thisDevice ? [t.thisPhone] : [])].join(" · ")}</p>
        {note && <p className="text-sm">{note}</p>}
      </div>
      {canEdit ? (
        <form className="grid gap-5" onSubmit={(event) => { event.preventDefault(); save(); }}>
          <div className="grid gap-2">
            <label htmlFor={`${id}-name`} className="text-sm font-medium">{t.name}</label>
            <Input id={`${id}-name`} className="h-12 text-base" maxLength={40} placeholder={t.namePlaceholder} value={label} onChange={(event) => setLabel(event.target.value)} />
          </div>
          {sections && (
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-medium">{t.ringsFor}</legend>
              {typed ? <>
                <div className="grid grid-cols-2 gap-2">
                  <Choice chosen={!some} onPick={() => setSome(false)} className="h-auto min-h-12 text-sm whitespace-normal">{t.allTables}</Choice>
                  <Choice chosen={some} onPick={() => setSome(true)} className="h-auto min-h-12 text-sm whitespace-normal">{t.someTables}</Choice>
                </div>
                {some && <Input aria-label={t.someTables} className="h-12 text-base" autoComplete="off" placeholder={t.tablesPlaceholder} value={text}
                  aria-invalid={invalid ? true : undefined} onChange={(event) => setText(event.target.value)} />}
              </> : <>
                <Choice chosen={!chosen.length} onPick={() => setChosen([])}>{t.allTables}</Choice>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {Array.from({ length: tableCount }, (_, i) => i + 1).map((n) => <Choice key={n} chosen={chosen.includes(n)} onPick={() => toggle(n)}>{n}</Choice>)}
                </div>
              </>}
              {invalid && <p role="alert" className="text-sm text-destructive">{invalid}</p>}
            </fieldset>
          )}
          <Button type="submit" size="touch-lg" className="w-full text-base" disabled={busy}>{busy ? t.saving : t.save}</Button>
        </form>
      ) : <p className="text-sm">{tablesText(device.tables, sections, locale)}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="button" variant="ghost" size="touch" className="justify-self-start px-0 text-destructive hover:text-destructive" disabled={busy} onClick={onRemove}>{t.remove}</Button>
    </div>
  );
}

export function TableCountForm({ locale, tableCount, busy, state, onSave }: {
  locale: Locale; tableCount: number | null; busy: boolean; state?: string; onSave: (value: number | null) => Promise<void>;
}) {
  const t = sectionCopy(locale);
  const [value, setValue] = useState(tableCount ? String(tableCount) : "");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setValue(tableCount ? String(tableCount) : ""); }, [tableCount]);
  // as a number, so "08" for 8 is no change and unreadable text is one
  const changed = readWhole(value) !== tableCount;
  const submit = () => {
    const count = readWhole(value);
    if (count === undefined || (count !== null && (count < 1 || count > maxTableCount))) { setError(t.countInvalid); return; }
    setError(null);
    void onSave(count);
  };
  return (
    <form className="grid gap-2" data-help="tour.pager.tables" data-busy={changed ? "" : undefined} onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <label htmlFor="pager-table-count" className="text-sm font-medium">{t.tableCount}</label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="pager-table-count" data-help="pager.tables" className="h-11 w-28 text-base" inputMode="numeric" autoComplete="off" placeholder={t.noLimit} value={value}
          aria-invalid={error ? true : undefined} aria-describedby="pager-table-help" onChange={(event) => setValue(plainDigits(event.target.value))} />
        <Button type="submit" size="touch" data-help="pager.tables-save" data-help-state={state} variant={changed ? "default" : "secondary"} disabled={busy}>{busy ? t.saving : t.save}</Button>
      </div>
      <p id="pager-table-help" className={`text-sm ${error ? "text-destructive" : "text-muted-foreground"}`} role={error ? "alert" : undefined}>
        {error ?? t.tableHelp(tableCount)}
      </p>
    </form>
  );
}

/** Which phone rings: below tier 4 one phone, on tier 4 all of them, or each for its tables once one has its own. */
export function RingNote({ locale, devices, tableCount, oneOnly }: { locale: Locale; devices: PagerDevice[]; tableCount: number | null; oneOnly: boolean }) {
  const t = sectionCopy(locale);
  if (!devices.length) return null;
  const summary = sectionSummary(devices.map((device) => device.tables), tableCount);
  const name = (device: PagerDevice) => phoneName(device, devices.indexOf(device), locale);
  if (oneOnly) {
    const ringing = devices.find((device) => !device.quiet) ?? devices[0]!;
    return <p className="text-sm text-muted-foreground" data-testid="ring-note">{devices.length > 1 ? t.onePlan(name(ringing)) : t.onlyPhone(name(ringing))}</p>;
  }
  if (!summary.split) return <p className="text-sm text-muted-foreground" data-testid="ring-note">{devices.length > 1 ? t.everyPhone : t.onlyPhone(name(devices[0]!))}</p>;
  return (
    <div className="grid gap-1 text-sm text-muted-foreground" data-testid="ring-note">
      <p>{t.split}</p>
      <p>{t.remote}</p>
      {summary.uncovered.length > 0 && <p>{t.uncovered(sayTables(summary.uncovered, locale), summary.uncovered.length === 1)}</p>}
      {summary.shared.length > 0 && <p>{t.shared(sayTables(summary.shared, locale), summary.shared.length === 1)}</p>}
    </div>
  );
}
