// Pager devices screen parts for tables: the table count card, one phone's name and waiter section editor, and the
// note on tables that ring every phone or more than one waiter. Copy and form state only; rules come from
// workers/phase1-foundation/src/domain/pager-tables.ts and API calls from ../pager-devices.ts.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { maxTableCount, parseTableList, sectionSummary } from "@/workers/phase1-foundation/src/domain/pager-tables";
import type { PagerDevice } from "../pager-devices";
import { plainDigits, readWhole } from "../number-text";
import { arCount } from "@/apps/shared/plural";

type Locale = "en" | "ar";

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
  allTables: "All tables",
  someTables: "Only these tables",
  tablesPlaceholder: "e.g. 1-5, 8",
  tablesLine: (t: string) => `Tables ${t.replace(/,/g, ", ")}`,
  tablesInvalid: "Write table numbers and ranges, such as 1-5, 8.",
  tablesOutOfRange: (n: number | null) => n ? `Use tables from 1 to ${n}.` : `Use tables from 1 to ${maxTableCount}.`,
  edit: "Edit",
  cancel: "Cancel",
  split: "Each phone rings only for its tables. A table no phone has, or whose phones can't be reached, rings every phone.",
  uncovered: (t: string) => `No waiter has tables ${t}, so they ring every phone.`,
  shared: (t: string) => `Tables ${t} ring more than one waiter.`,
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
  allTables: "كل الطاولات",
  someTables: "طاولات محددة فقط",
  tablesPlaceholder: "مثلًا 1-5، 8",
  tablesLine: (t) => `الطاولات ${t.replace(/,/g, "، ")}`,
  tablesInvalid: "اكتب أرقام الطاولات والنطاقات، مثل 1-5، 8.",
  tablesOutOfRange: (n) => `استخدم طاولات من 1 إلى ${n ?? maxTableCount}.`,
  edit: "تعديل",
  cancel: "إلغاء",
  split: "كل هاتف يرن لطاولاته فقط. الطاولة التي ليست مع أي هاتف، أو التي لا يمكن الوصول لهواتفها، ترن على كل الهواتف.",
  uncovered: (t) => `لا يوجد نادل للطاولات ${t}، لذلك ترن على كل الهواتف.`,
  shared: (t) => `الطاولات ${t} ترن عند أكثر من نادل.`,
};
export const sectionCopy = (locale: Locale): Copy => (locale === "en" ? en : ar);

/** Short form of a list of table numbers for a sentence: 1-3, 7. */
function shortList(tables: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < tables.length; i++) {
    const start = tables[i]!;
    let end = start;
    while (tables[i + 1] === end + 1) end = tables[++i]!;
    parts.push(end === start ? String(start) : `${start}-${end}`);
  }
  return parts.join(", ");
}

export function TableCountForm({ locale, tableCount, busy, state, onSave }: {
  locale: Locale; tableCount: number | null; busy: boolean; state?: string; onSave: (value: number | null) => Promise<void>;
}) {
  const t = sectionCopy(locale);
  const [value, setValue] = useState(tableCount ? String(tableCount) : "");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setValue(tableCount ? String(tableCount) : ""); }, [tableCount]);
  const submit = () => {
    const count = readWhole(value);
    if (count === undefined || (count !== null && (count < 1 || count > maxTableCount))) { setError(t.countInvalid); return; }
    setError(null);
    void onSave(count);
  };
  return (
    <form className="grid gap-2" data-help="tour.pager.tables" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <label htmlFor="pager-table-count" className="text-sm font-medium">{t.tableCount}</label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="pager-table-count" data-help="pager.tables" className="w-28" inputMode="numeric" autoComplete="off" placeholder={t.noLimit} value={value}
          aria-invalid={error ? true : undefined} aria-describedby="pager-table-help" onChange={(event) => setValue(plainDigits(event.target.value))} />
        <Button type="submit" data-help="pager.tables-save" data-help-state={state} variant="outline" disabled={busy}>{busy ? t.saving : t.save}</Button>
      </div>
      <p id="pager-table-help" className={`text-sm ${error ? "text-destructive" : "text-muted-foreground"}`} role={error ? "alert" : undefined}>
        {error ?? t.tableHelp(tableCount)}
      </p>
    </form>
  );
}

/** One phone's name and section line, with an inline editor opened by Edit. canEdit false (no cashier ring in the plan,
 *  or the plan not read yet) hides Edit; sections false (no staff extras: waiter sections are tier 4) edits the name only,
 *  and a section saved on tier 4 is not shown, since the one phone rings for every table. */
export function DeviceSection({ locale, device, index, tableCount, busy, onSave, canEdit = true, sections = true }: {
  locale: Locale; device: PagerDevice; index: number; tableCount: number | null; busy: boolean; canEdit?: boolean; sections?: boolean;
  onSave: (value: { label: string | null; tables?: string | null }) => Promise<boolean>;
}) {
  const t = sectionCopy(locale);
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(device.label ?? "");
  const [some, setSome] = useState(device.tables !== null);
  const [tables, setTables] = useState(device.tables?.replace(/,/g, ", ") ?? "");
  const [error, setError] = useState<string | null>(null);
  const open = () => { setLabel(device.label ?? ""); setSome(device.tables !== null); setTables(device.tables?.replace(/,/g, ", ") ?? ""); setError(null); setEditing(true); };
  const save = async () => {
    if (sections && some) {
      const parsed = parseTableList(tables, tableCount);
      if (!parsed.ok) { setError(parsed.error === "out_of_range" ? t.tablesOutOfRange(tableCount) : t.tablesInvalid); return; }
    }
    setError(null);
    if (await onSave(sections ? { label: label.trim() || null, tables: some ? tables : null } : { label: label.trim() || null })) setEditing(false);
  };
  const name = device.label ?? t.phone(index + 1);
  if (!editing) {
    return (
      <div className="grid min-w-0 gap-0.5">
        <span className="font-medium">{name}</span>
        <span className="text-sm text-muted-foreground">{sections && device.tables ? t.tablesLine(device.tables) : t.allTables}</span>
        {canEdit && <Button type="button" variant="link" className="h-auto justify-self-start p-0" disabled={busy} onClick={open}
          aria-label={`${t.edit}: ${name}`}>{t.edit}</Button>}
      </div>
    );
  }
  const idBase = `pager-device-${device.id}`;
  return (
    <form className="grid w-full gap-3" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="grid gap-1">
        <label htmlFor={`${idBase}-name`} className="text-sm font-medium">{t.name}</label>
        <Input id={`${idBase}-name`} maxLength={40} placeholder={t.namePlaceholder} value={label} onChange={(event) => setLabel(event.target.value)} />
      </div>
      {sections && <fieldset className="grid gap-2">
        <legend className="sr-only">{t.tables}</legend>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="radio" name={`${idBase}-scope`} className="size-4" checked={!some} onChange={() => setSome(false)} />{t.allTables}
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="radio" name={`${idBase}-scope`} className="size-4" checked={some} onChange={() => setSome(true)} />{t.someTables}
        </label>
        {some && (
          <Input aria-label={t.someTables} inputMode="text" autoComplete="off" placeholder={t.tablesPlaceholder} value={tables}
            aria-invalid={error ? true : undefined} onChange={(event) => setTables(event.target.value)} />
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </fieldset>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>{busy ? t.saving : t.save}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(false)}>{t.cancel}</Button>
      </div>
    </form>
  );
}

/** What the sections mean right now: shown only once a phone has its own tables. */
export function SectionNote({ locale, devices, tableCount }: { locale: Locale; devices: PagerDevice[]; tableCount: number | null }) {
  const t = sectionCopy(locale);
  const summary = sectionSummary(devices.map((device) => device.tables), tableCount);
  if (!summary.split) return null;
  return (
    <div className="grid gap-1 text-sm text-muted-foreground">
      <p>{t.split}</p>
      {summary.uncovered.length > 0 && <p>{t.uncovered(shortList(summary.uncovered))}</p>}
      {summary.shared.length > 0 && <p>{t.shared(shortList(summary.shared))}</p>}
    </div>
  );
}
