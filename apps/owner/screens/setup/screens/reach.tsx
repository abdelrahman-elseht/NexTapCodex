// The "reach" screen of the new setup (piece C of docs/specs/ui-refactor/ONBOARDING.md): "How do people reach you?". The
// real buttons of the page, the main number (numbers read from photos are confirmed by the main button), where to find
// the café (reach-place.tsx), the social links and ways to pay as cards, and "Add a number or link". Excludes the rules
// (reach-contacts.ts); adding and changing one entry are the page editor's own screens, opened in a sheet.
import { useState } from "react";
import { Pencil, Phone, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { cn } from "@/apps/shared/utils";
import { plainBox } from "@/apps/owner/number-text";
import { AddScreen } from "@/apps/owner/screens/live-editor/contact/add-screen";
import { EntryScreen } from "@/apps/owner/screens/live-editor/contact/entry-screen";
import { phoneOf } from "@/apps/owner/screens/live-editor/contact/number-help";
import { entryLine, entryTitle, KindIcon } from "@/apps/owner/screens/live-editor/contact/parts";
import { phoneDigits } from "@/apps/owner/screens/live-editor/contact/recognise";
import { pick } from "@/apps/owner/screens/live-editor/copy";
import { PagePicture } from "@/apps/owner/screens/live-editor/picture/page-picture";
import type { PictureCut } from "@/apps/owner/screens/live-editor/picture/picture-html";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { contactEntries, isPaymentKind, withContactEntries, type ContactEntry } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import { wifiProblem, writeWifi } from "../../onboarding/wifi";
import { useSetup, useStepFrame } from "../step";
import { addEntries, groupsOf, mainBoxes, numberIn, numberWords, spaced, statusesAfter, writeMain, type MainBox, type MainKey, entryProblem, numberToCheck } from "./reach-contacts";
import { branchMissing, started, unfinishedChanges, useHeld } from "./reach-held";
import { branchesProblem, NEW_BRANCH, ReachPlace, wifiWords, type PlaceRow } from "./reach-place";

/** The page's row of buttons alone: on the page they overlap the photo above, so here they are moved down into their band. */
const BUTTONS_CUT: PictureCut = {
  target: "section.quick",
  head: false,
  adjust: (doc) => {
    // the cut keeps a top bar that carries icon drawings (the language switch), so it is hidden here
    doc.querySelector<HTMLElement>(".site-head")?.style.setProperty("display", "none");
    const band = doc.querySelector<HTMLElement>("section.quick");
    const row = band?.querySelector<HTMLElement>(".qa-row");
    if (!band || !row) return;
    band.style.marginTop = "0";
    row.style.top = "0";
    if (!row.classList.contains("qa-flow")) { band.style.height = "94px"; row.style.top = "8px"; }
  },
};

type Opened = { page: "add" } | { page: "entry"; id: string } | null;

export default function Screen() {
  const { locale, businessId, pageId, model, update, fields, setFields, confirm } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [sheet, setSheet] = useState<Opened>(null);
  // what is typed and cannot go on the page yet; the row that holds some opens again
  const [held, setHeld] = useHeld(businessId, pageId);
  const { typed, branch, wifi } = held;
  const [row, setRow] = useState<PlaceRow>(() => (started(branch) || unfinishedChanges(model, held.changed).length ? "branches" : wifi ? "wifi" : null));
  const [hint, setHint] = useState("");

  const entries = contactEntries(model);
  const boxes = mainBoxes(model);
  const groups = groupsOf(model);

  function change(edit: (current: ProfileModel) => ProfileModel) {
    let saved: ProfileModel = model;
    update((current) => { saved = edit(current); return saved; });
    setFields((now) => statusesAfter(now, saved));
  }

  /** Saves a box's typed number; false when what is typed is not one. */
  function commit(box: MainBox, text: string): boolean {
    const read = numberIn(box.key, text);
    if ("problem" in read) return false;
    if (read.value !== (phoneDigits(box.value) || box.value)) change((current) => writeMain(current, box.key, read.value));
    setHeld((now) => { const next = { ...now.typed }; delete next[box.key]; return { ...now, typed: next }; });
    return true;
  }

  useStepFrame({
    ...(model.contact.phone || model.contact.whatsapp ? { primary: t("These are right", "الأرقام صحيحة") } : {}),
    hint,
    keep: () => {
      for (const box of boxes) { const text = typed[box.key]; if (text !== undefined) commit(box, text); }
      // switching apps with the cursor still in the Wi-Fi boxes is not "no password": it may be being copied
      const inWifi = typeof document !== "undefined" && Boolean(document.activeElement?.closest("[data-wifi]"));
      if (wifi && !wifiProblem(wifi) && (wifi.password || !inWifi)) change((current) => writeWifi(current, wifi));
      // a complete new branch is added; an incomplete one stays held, off the page
      if (branch && !branchMissing(model, branch, locale)) {
        change((current) => (current.branches.some((one) => one.name === branch.name && one.address === branch.address) ? current : { ...current, branches: [...current.branches, branch] }));
        setHeld((now) => ({ ...now, branch: null }));
      }
    },
    onPrimary: () => {
      for (const box of boxes) {
        const text = typed[box.key];
        if (text !== undefined && !commit(box, text)) { setHint(numberWords(text, locale)); return false; }
      }
      // a saved number that cannot be one is not confirmed either (a retyped one was checked just above)
      const badNumber = Object.keys(typed).length ? null : numberToCheck(model, {}, locale);
      if (badNumber) { setHint(badNumber); return false; }
      const wifiWrong = wifi && wifiProblem(wifi);
      if (wifiWrong) { setRow("wifi"); setHint(wifiWords(wifiWrong, locale)); return false; }
      if (wifi) change((current) => writeWifi(current, wifi));
      if (started(branch)) {
        const missing = branchMissing(model, branch, locale);
        if (missing) { setRow("branches"); setHint(missing); return false; }
        change((current) => ({ ...current, branches: [...current.branches, branch] }));
        setHeld((now) => ({ ...now, branch: NEW_BRANCH }));
      }
      const unfinished = unfinishedChanges(model, held.changed)[0]?.[1];
      const wrong = unfinished ? branchMissing(model, unfinished, locale) : branchesProblem(model, locale);
      if (wrong) { setRow("branches"); setHint(wrong); return false; }
      confirm(["phone", "whatsapp", "address"]);
      return true;
    },
  });

  const boxName: Record<MainKey, string> = { both: t("Calls and WhatsApp", "المكالمات وواتساب"), calls: t("Calls", "المكالمات"), whatsapp: t("WhatsApp", "واتساب") };
  const unsure = (key: MainKey) => (key !== "whatsapp" && fields.phone === "unsure") || (key !== "calls" && fields.whatsapp === "unsure");
  const open = (entry: ContactEntry) => setSheet({ page: "entry", id: entry.id });
  const places = groups.numbers.filter((entry) => entry.kind === "location" || entry.kind === "google-reviews");
  const numbers = groups.numbers.filter((entry) => !places.includes(entry));

  const line = (entry: ContactEntry) => (
    <button key={entry.id} type="button" data-entry={entry.kind} onClick={() => open(entry)} className="flex min-h-14 w-full items-center gap-3 border-b py-1.5 text-start last:border-b-0">
      <span className="grid size-11 shrink-0 place-content-center rounded-xl bg-muted"><KindIcon kind={entry.kind} /></span>
      <span className="grid min-w-0 flex-1">
        <span className="truncate font-semibold"><bdi>{entryTitle(entry, locale)}</bdi></span>
        <span dir="auto" className="truncate text-sm text-muted-foreground rtl:text-right">{spaced(entryLine(entry)) || t("Add the number or link", "أضف الرقم أو الرابط")}</span>
        {entryProblem(entry, locale) && <span role="alert" className="text-sm text-destructive">{entryProblem(entry, locale)}</span>}
      </span>
      <Pencil aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
  const cards = (title: string, list: ContactEntry[], columns: string) => list.length > 0 && (
    <section className="grid gap-1.5" aria-label={title}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className={cn("grid gap-2", columns)}>
        {list.map((entry) => (
          <button key={entry.id} type="button" data-entry={entry.kind} onClick={() => open(entry)} className="grid min-w-0 content-start gap-0.5 rounded-xl bg-muted p-3 text-start transition-transform active:scale-95 motion-reduce:transition-none">
            <span className="flex items-center justify-between gap-2"><KindIcon kind={entry.kind} /><Pencil aria-hidden="true" className="size-3.5 text-muted-foreground" /></span>
            <span className="truncate text-sm font-semibold"><bdi>{entryTitle(entry, locale)}</bdi></span>
            <span dir="auto" className="truncate text-xs text-muted-foreground rtl:text-right">{spaced(entryLine(entry)) || t("Add the number", "أضف الرقم")}</span>
          </button>
        ))}
      </div>
    </section>
  );

  const entry = sheet?.page === "entry" ? entries.find((one) => one.id === sheet.id) : undefined;
  const sameGroup = entry ? entries.filter((one) => isPaymentKind(one.kind) === isPaymentKind(entry.kind)) : [];
  const at = entry ? sameGroup.findIndex((one) => one.id === entry.id) : -1;
  const writeList = (edit: (list: ContactEntry[]) => ContactEntry[]) => change((current) => withContactEntries(current, edit(contactEntries(current))));

  return (
    <div className="grid gap-3">
      <h1 className="text-2xl font-semibold">{t("How do people reach you?", "كيف يصل إليك العملاء؟")}</h1>
      <PagePicture businessId={businessId} pageId={pageId} locale={locale} model={model} cut={BUTTONS_CUT} testId="setup-reach-picture" help="list.picture"
        title={t("The buttons on your page", "الأزرار في صفحتك")} maxHeight="none" />

      <div className="grid gap-2">
        {boxes.map((box) => (
          <MainNumber key={box.key} name={`${boxName[box.key]}${unsure(box.key) ? t(" · check each digit", " · راجع كل رقم") : ""}`} label={boxName[box.key]} saved={box.value}
            typed={typed[box.key]} placeholder={t("Type your number", "اكتب رقمك")}
            // a saved number the photos gave can be wrong too, so it is checked the same way
            problem={"problem" in numberIn(box.key, typed[box.key] ?? box.value) ? numberWords(typed[box.key] ?? box.value, locale) : ""}
            onType={(text) => { setHint(""); setHeld((now) => ({ ...now, typed: { ...now.typed, [box.key]: text } })); }} onLeave={(text) => commit(box, text)} />
        ))}
        {numbers.length > 0 && <div>{numbers.map(line)}</div>}
      </div>

      <section className="grid" aria-label={t("Find you", "للوصول إليك")}>
        <h2 className="text-sm font-semibold">{t("Find you", "للوصول إليك")}</h2>
        <ReachPlace open={row} setOpen={(next) => { setHint(""); setRow(next); }} held={held} setHeld={(edit) => { setHint(""); setHeld(edit); }} />
        {places.map(line)}
      </section>

      {cards(t("Follow you", "للمتابعة"), groups.follow, "grid-cols-2 min-[360px]:grid-cols-3")}
      {cards(t("Pay you", "للدفع"), groups.pay, "grid-cols-2")}

      <Button type="button" variant="secondary" size="touch" data-add className="h-[52px] rounded-xl text-base font-semibold" onClick={() => setSheet({ page: "add" })}>
        <Plus aria-hidden="true" />{t("Add a number or link", "أضف رقمًا أو رابطًا")}
      </Button>

      <Sheet open={Boolean(sheet)} disablePointerDismissal onOpenChange={(next) => { if (!next) setSheet(null); }}>
        <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto h-[90svh] w-full max-w-xl gap-0 overflow-hidden rounded-t-2xl p-0 data-[side=bottom]:h-[90svh]">
          <SheetTitle className="sr-only">{sheet?.page === "add" ? t("Add a number or link", "أضف رقمًا أو رابطًا") : t("Change a number or link", "تعديل رقم أو رابط")}</SheetTitle>
          {sheet?.page === "add" && (
            <AddScreen locale={locale} title={t("Add a number or link", "أضف رقمًا أو رابطًا")} entries={entries} payments={false} numberFirst onBack={() => setSheet(null)}
              onAdd={(added) => { setSheet(null); change((current) => addEntries(current, added)); }} />
          )}
          {entry && (
            <EntryScreen key={entry.id} locale={locale} entry={entry} phone={phoneOf(entries)} orders={entry.id === entries.find((one) => one.kind === "whatsapp")?.id}
              second={model.languageSwitch ? (model.language === "ar" ? "en" : "ar") : null} canMoveUp={at > 0} canMoveDown={at >= 0 && at < sameGroup.length - 1}
              footer={null} onBack={() => setSheet(null)}
              onSave={(next) => { setSheet(null); writeList((list) => list.map((one) => (one.id === next.id ? next : one))); }}
              onRemove={() => { setSheet(null); writeList((list) => list.filter((one) => one.id !== entry.id)); }}
              onMove={(step) => writeList((list) => {
                const same = list.filter((one) => isPaymentKind(one.kind) === isPaymentKind(entry.kind));
                const from = same.findIndex((one) => one.id === entry.id);
                const to = same[from + step];
                if (from < 0 || !to) return list;
                return list.map((one) => (one.id === entry.id ? to : one.id === to.id ? same[from]! : one));
              })} />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** A main number in its box: typed in place, shown in groups of digits, saved when the box is left. */
function MainNumber({ name, label, saved, typed, placeholder, problem, onType, onLeave }: {
  name: string; label: string; saved: string; typed: string | undefined; placeholder: string; problem: string;
  onType: (text: string) => void; onLeave: (text: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="grid gap-1">
      <label className="flex min-h-[4.25rem] items-center gap-3 rounded-xl border border-foreground px-3 py-1.5 focus-within:ring-3 focus-within:ring-ring/50">
        <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-xl bg-muted"><Phone className="size-5" /></span>
        <span className="grid min-w-0 flex-1">
          <span className="text-xs text-muted-foreground">{name}</span>
          <input dir="ltr" type="tel" autoComplete="off" aria-label={label} aria-invalid={Boolean(problem && !editing)} placeholder={placeholder} data-main
            className="w-full min-w-0 bg-transparent text-xl font-bold tabular-nums outline-none placeholder:text-base placeholder:font-normal rtl:text-right"
            value={typed ?? spaced(saved)}
            onFocus={() => setEditing(true)} onChange={(event) => onType(plainBox(event.currentTarget))}
            onBlur={() => { setEditing(false); if (typed !== undefined) onLeave(typed); }}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} />
        </span>
        <Pencil aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </label>
      {problem && !editing && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    </div>
  );
}
