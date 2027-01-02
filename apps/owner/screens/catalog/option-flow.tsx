// Owns the window for one item's choices: "What are you adding?", then a choice, extras or items from the menu, and the
// Edit of a group that is there. It works on its own copy and hands the finished group up with Done; the rules and the
// stored shape are option-model.ts. For an offer (`bundle`) it shows inside the window already open, a menu item starts
// "Included", and the third answer is a line for something that is not on the menu.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, CircleDot, ImageIcon, Pencil, PencilLine, Plus, Search, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Checkbox } from "@/apps/shared/components/ui/checkbox";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { plainBox } from "@/apps/owner/number-text";
import { TourButton } from "@/apps/owner/ui";
import { ownerErrorText } from "@/apps/owner/error-text";
import { usePlanFeatures } from "@/apps/owner/plan-features";
import { Segmented, SwitchRow } from "../live-editor/editors/controls";
import type { CatalogOption, CatalogProduct, Locale } from "./catalog-model";
import { CHOICES_MAX, draftContent, draftFromOption, emptyRow, fittedMax, groupProblems, hasProblems, newGroup, newRow, optionFromDraft, optionsProblem, orderLimit, PICK_MAX, rowFromItem, type ChoiceRow, type GroupDraft, type NewKind } from "./option-model";
import { nameOf, ProductThumb } from "./product-row";
import { matches } from "./product-list";
import { money } from "./offer-view";
import { addButton, BottomSheet, DiscardLine, DiscardQuestion, SheetFrame, Stepper, useFocusWrong } from "./sheet-parts";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

export type OptionFlowProps = {
  businessId: string; pageId: string; locale: Locale; pageLanguage: Locale | undefined; currency: string;
  /** The item these choices belong to. */
  itemId: string; itemName: string;
  products: CatalogProduct[];
  /** The item's groups as they are now. */
  options: CatalogOption[];
  /** The group being edited; left out, the window asks what is added. */
  groupId?: string | undefined;
  /** The item's groups after this change. */
  onChange: (options: CatalogOption[]) => void;
  onClose: () => void;
  /** Something is typed here that closing would lose. */
  onDirty?: ((dirty: boolean) => void) | undefined;
  /** These are an offer's choices. `onLine` opens the line for something not on the menu; left out, there is no room. */
  bundle?: { onLine?: (() => void) | undefined } | undefined;
  /** What an earlier visit left typed and not done, to open on. Read once. */
  held?: GroupHeld | undefined;
  /** Hears what is typed and not done, so that it can be kept through a reload; null when there is nothing to keep. */
  onHold?: ((held: GroupHeld | null) => void) | undefined;
  /** On the Products screen: the window has a "?" with its own tour. The setup and the offer card have none. */
  tour?: boolean;
};

type Step = "ask" | "group" | "items" | "pick";
export type GroupHeld = { draft: GroupDraft; step: Exclude<Step, "ask"> };

export function OptionFlow({ businessId, pageId, locale, pageLanguage, currency, itemId, itemName, products, options, groupId, onChange, onClose, onDirty, bundle, held, onHold, tour }: OptionFlowProps) {
  const language = pageLanguage ?? locale;
  const editing = options.find((option) => option.id === groupId);
  const [draft, setDraft] = useState<GroupDraft | null>(() => held?.draft ?? (editing ? draftFromOption(editing) : null));
  // What closing without Done would go back to; a new group that was held is all unsaved.
  const [start, setStart] = useState(() => editing ? draftContent(draftFromOption(editing)) : "");
  const [step, setStep] = useState<Step>(held?.step ?? (editing ? "group" : "ask"));
  const [tried, setTried] = useState(false);
  // Counts the presses that were refused, so the first box marked wrong takes the cursor.
  const [refusals, setRefusals] = useState(0);
  const boxes = useFocusWrong(refusals);
  const [leaving, setLeaving] = useState(false);
  const [refused, setRefused] = useState("");
  const items = products.filter((product) => product.id !== itemId);
  const plan = usePlanFeatures(businessId);
  /** The plan's limit this change would grow past, said before the save (the server refuses it too). Offers have none. */
  function planProblem(next: readonly CatalogOption[]): string | null {
    if (bundle) return null;
    const { choiceLimit, answerLimit } = plan ?? {};
    if (choiceLimit !== undefined && next.length > choiceLimit && next.length > options.length) return ownerErrorText("plan_choice_limit", "", locale);
    const grown = (option: CatalogOption) => answerLimit !== undefined && option.values.length > answerLimit
      && option.values.length > (options.find((before) => before.id === option.id)?.values.length ?? 0);
    return next.some(grown) ? ownerErrorText("plan_answer_limit", "", locale) : null;
  }
  const noRoom = !bundle && !editing && plan?.choiceLimit !== undefined && options.length >= plan.choiceLimit;

  // A new group of menu items is nothing until one is ticked, so its filled-in names do not count as typed work.
  const dirty = draft !== null && draftContent(draft) !== start;
  useEffect(() => { onDirty?.(dirty); }, [dirty]);
  useEffect(() => () => onDirty?.(false), []);
  useEffect(() => { onHold?.(draft && dirty && step !== "ask" ? { draft, step } : null); }, [draft, step]);

  const set = (patch: Partial<GroupDraft>) => { setRefused(""); setDraft((now) => now && { ...now, ...patch }); };
  const setRow = (key: string, patch: Partial<ChoiceRow>) => { setRefused(""); setDraft((now) => now && { ...now, rows: now.rows.map((row) => row.key === key ? { ...row, ...patch, touched: true } : row) }); };
  const close = () => { if (dirty) setLeaving(true); else onClose(); };

  function begin(kind: NewKind) {
    const next = newGroup(kind);
    setDraft(next); setStart(draftContent(next)); setTried(false); setStep(kind === "items" ? "items" : "group");
  }

  function done(current: GroupDraft) {
    const problems = groupProblems(current, locale, pageLanguage);
    if (hasProblems(problems)) { setTried(true); setRefusals((count) => count + 1); return; }
    if (editing && draftContent(current) === start) { onClose(); return; }
    const option = optionFromDraft(current, language);
    const next = editing ? options.map((entry) => entry.id === editing.id ? option : entry) : [...options, option];
    const why = planProblem(next) ?? optionsProblem(next, options, locale);
    if (why) { setRefused(why); return; }
    onChange(next);
    onClose();
  }

  const problems = draft && tried ? groupProblems(draft, locale, pageLanguage) : null;
  const preview = draft && draft.rows.some((row) => !emptyRow(row))
    ? [...options.filter((option) => option.id !== draft.id), optionFromDraft(draft, language)] : options;
  const warning = orderLimit(preview, locale);
  const overPlan = planProblem(preview);
  const notes = <>
    {(refused || overPlan || warning.blocked || warning.warning) && <p role="status" data-help="catalog.option.limit" className={cn("text-sm", refused || overPlan || warning.blocked ? "text-destructive" : "text-muted-foreground")}>{refused || overPlan || warning.blocked || warning.warning}</p>}
    {problems && hasProblems(problems) && <p id="option-problem" role="alert" className="text-sm text-destructive">{problems.name ?? problems.rows ?? Object.values(problems.row)[0]}</p>}
  </>;

  const inline = Boolean(bundle);
  const help = tour && <TourButton sub="catalog-options" />;
  const steps = <>
    {step === "ask" ? <SheetFrame locale={locale} inline={inline} title={text(locale, "What are you adding?", "ماذا تريد أن تضيف؟")} onClose={close} help="catalog.option.ask" tour={help}>
      {noRoom && <p role="status" className="text-sm text-destructive">{ownerErrorText("plan_choice_limit", "", locale)}</p>}
      <AskButton locale={locale} help="catalog.option.choice" onClick={() => begin("choice")} icon={<CircleDot className="size-6" />}
        title={text(locale, "A choice they must make", "اختيار لا بد منه")} words={bundle ? text(locale, "Like a pastry with the coffee. They pick one.", "مثل مخبوز مع القهوة. يختار واحدًا.") : text(locale, "Like size. They pick one before ordering.", "مثل الحجم. يختار واحدًا قبل الطلب.")} />
      <AskButton locale={locale} help="catalog.option.extras" onClick={() => begin("extras")} icon={<Check className="size-6" />}
        title={text(locale, "Extras", "إضافات")} words={text(locale, "Like an extra shot. They can skip.", "مثل جرعة إضافية. يمكنه تخطيها.")} />
      {bundle ? bundle.onLine && <AskButton locale={locale} help="offers.add-line" onClick={bundle.onLine} icon={<PencilLine className="size-6" />}
        title={text(locale, "Something not on your menu", "شيء ليس في قائمتك")} words={text(locale, "Like a free biscuit. A line on the card.", "مثل بسكويت مجاني. سطر على البطاقة.")} />
      : items.length > 0 && <AskButton locale={locale} help="catalog.option.items" onClick={() => begin("items")} icon={<ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={items.find((item) => item.imageAssetId) ?? items[0]!} className="size-12" />}
        title={text(locale, "Items from your menu", "منتجات من قائمتك")} words={text(locale, "Like a croissant. They can skip.", "مثل الكرواسون. يمكنه تخطيها.")} />}
    </SheetFrame>
    : draft && (step === "items" || step === "pick") ? <ItemPicker first={language} badName={Boolean(problems?.name)}
        businessId={businessId} pageId={pageId} locale={locale} currency={currency} items={items} draft={draft} alone={step === "items"} itemName={itemName} bundle={inline}
        onDraft={(next) => { setRefused(""); setDraft(next); }} onClose={step === "pick" ? () => setStep("group") : close}
        onDone={(next) => { if (step === "pick") { setDraft(next); setStep("group"); } else done(next); }}
        notes={notes} tour={help} />
    : draft && <SheetFrame locale={locale} inline={inline} title={(locale === "ar" ? draft.ar || draft.en : draft.en || draft.ar) || text(locale, "New choice", "اختيار جديد")} onClose={close} help="catalog.option.group" tour={help}
        footer={<>{notes}<Button type="button" size="touch-lg" data-help="catalog.option.done" className="w-full text-base font-semibold" onClick={() => done(draft)}>{text(locale, "Done", "تم")}</Button></>}>
      <NameBoxes locale={locale} first={language} draft={draft} bad={Boolean(problems?.name)} onChange={set} />
      <div data-help="tour.option.required" className="grid gap-1.5">
        <span className="text-sm font-medium">{text(locale, "Must the customer pick?", "هل يجب على العميل الاختيار؟")}</span>
        <Segmented label={text(locale, "Must the customer pick?", "هل يجب على العميل الاختيار؟")} value={draft.required ? "yes" : "no"} onChange={(value) => set({ required: value === "yes" })}
          options={[{ value: "no", label: text(locale, "No, they can skip", "لا، يمكنه التخطي") }, { value: "yes", label: text(locale, "Yes", "نعم") }]} />
      </div>
      <div data-help="tour.option.many" className="grid gap-1.5">
        <span className="text-sm font-medium">{text(locale, "How many can they pick?", "كم يمكنه أن يختار؟")}</span>
        <Segmented label={text(locale, "How many can they pick?", "كم يمكنه أن يختار؟")} value={draft.multi ? "many" : "one"} onChange={(value) => set({ multi: value === "many", max: Math.max(2, draft.max) })}
          options={[{ value: "one", label: text(locale, "Only one", "واحد فقط") }, { value: "many", label: text(locale, "More than one", "أكثر من واحد") }]} />
      </div>
      {draft.multi && <Stepper locale={locale} label={text(locale, "Up to", "حتى")} value={fittedMax(draft.max, Math.max(draft.rows.filter((row) => !emptyRow(row)).length, draft.max))} min={1} max={PICK_MAX} onChange={(max) => set({ max })} />}
      <ChoiceRows businessId={businessId} pageId={pageId} locale={locale} first={language} currency={currency} products={products} draft={draft} problems={problems?.row ?? {}} unnamed={problems?.unnamed ?? []} onRow={setRow} bundle={inline}
        onRemove={(key) => set({ rows: draft.rows.filter((row) => row.key !== key) })} onAdd={() => set({ rows: [...draft.rows, newRow()] })} />
      {draft.rows.length < CHOICES_MAX && <div data-help="tour.option.add" className={cn("grid gap-2", items.length > 0 && "grid-cols-2")}>
        <Button type="button" variant="outline" data-help="catalog.option.type" className={addButton} onClick={() => set({ rows: [...draft.rows, newRow()] })}><Plus aria-hidden="true" />{text(locale, "Type a choice", "اكتب اختيارًا")}</Button>
        {items.length > 0 && <Button type="button" variant="outline" data-help="catalog.option.from-menu" className={addButton} onClick={() => setStep("pick")}><Plus aria-hidden="true" />{text(locale, "From your menu", "من قائمتك")}</Button>}
      </div>}
      {editing && <Button type="button" variant="ghost" size="touch" data-help="catalog.option.remove" className="justify-self-start text-destructive hover:text-destructive"
        onClick={() => { onChange(options.filter((option) => option.id !== editing.id)); onClose(); }}>{text(locale, "Remove this group", "احذف هذه المجموعة")}</Button>}
    </SheetFrame>}
  </>;
  if (!inline) return <BottomSheet locale={locale} onClose={close}>
    <div ref={boxes} className="contents">{steps}</div>
    <DiscardQuestion locale={locale} open={leaving} onKeep={() => setLeaving(false)} onDiscard={onClose} />
  </BottomSheet>;
  // Inside an open window: Escape goes back from here, not out of the window.
  return <div ref={boxes} className="flex min-h-0 flex-1 flex-col" onKeyDown={(event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    if (leaving) setLeaving(false); else close();
  }}>
    {steps}
    {leaving && <DiscardLine locale={locale} onKeep={() => setLeaving(false)} onDiscard={onClose} />}
  </div>;
}

/** How a menu item in a group is priced. An offer usually includes it, so that is said first. */
function linkOptions(locale: Locale, bundle: boolean) {
  const menu = { value: "menu" as const, label: text(locale, "Menu price", "سعر القائمة") };
  const free = { value: "free" as const, label: bundle ? text(locale, "Included", "ضمن السعر") : text(locale, "Free", "مجانًا") };
  const other = { value: "other" as const, label: text(locale, "Other price", "سعر آخر") };
  return bundle ? [free, menu, other] : [menu, free, other];
}

function AskButton({ locale, icon, title, words, help, onClick }: { locale: Locale; icon: ReactNode; title: string; words: string; help: string; onClick: () => void }) {
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;
  return <button type="button" data-help={help} onClick={onClick} className="flex min-h-20 items-center gap-3 rounded-xl border p-3 text-start outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.98]">
    <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">{icon}</span>
    <span className="grid min-w-0 flex-1 gap-0.5"><span className="font-semibold">{title}</span><span className="text-sm text-muted-foreground">{words}</span></span>
    <Next aria-hidden="true" className="size-4 shrink-0" />
  </button>;
}

/** The group's name in both languages, the page's first. */
function NameBoxes({ locale, title, first, draft, bad, focus, onChange }: { locale: Locale; title?: string; first: Locale; draft: GroupDraft; bad: boolean; focus?: boolean; onChange: (patch: Partial<GroupDraft>) => void }) {
  const label = title ?? text(locale, "Group name", "اسم المجموعة");
  return <div data-help="tour.option.name" className="grid gap-1.5">
    <span className="text-sm font-medium">{label}</span>
    {([first, first === "en" ? "ar" : "en"] as const).map((lang) => <Input key={lang} autoFocus={focus && lang === first} dir={lang === "ar" ? "rtl" : "ltr"} data-help={`catalog.option.name.${lang}`} maxLength={200} value={draft[lang]}
      aria-label={lang === "en" ? text(locale, `${label} in English`, `${label} بالإنجليزية`) : text(locale, `${label} in Arabic`, `${label} بالعربية`)}
      placeholder={lang === "en" ? "In English, like Size" : "بالعربية، مثل الحجم"} aria-invalid={bad && lang === first} aria-describedby={bad && lang === first ? "option-problem" : undefined} className="h-11" onChange={(event) => onChange({ [lang]: event.target.value })} />)}
  </div>;
}

type RowsProps = {
  businessId: string; pageId: string; locale: Locale; first: Locale; currency: string; products: CatalogProduct[]; draft: GroupDraft; problems: Record<string, string>; unnamed: string[];
  onRow: (key: string, patch: Partial<ChoiceRow>) => void; onRemove: (key: string) => void; onAdd: () => void; bundle: boolean;
};

function ChoiceRows({ businessId, pageId, locale, first, currency, products, draft, problems, unnamed, onRow, onRemove, onAdd, bundle }: RowsProps) {
  // The row just added takes the cursor, so choices are typed one after another with Enter.
  const before = useRef(new Set(draft.rows.map((row) => row.key)));
  const added = draft.rows.find((row) => !before.current.has(row.key) && !row.productId)?.key;
  const order = [first, first === "en" ? "ar" : "en"] as const;
  return <ul data-help="catalog.option.rows" className="grid">
    {draft.rows.map((row, index) => {
      const item = row.productId ? products.find((product) => product.id === row.productId) : undefined;
      const name = (item && nameOf(item, locale)) || row[first] || row.en || row.ar;
      const called = name || text(locale, `choice ${index + 1}`, `الاختيار ${index + 1}`);
      const remove = <Button type="button" variant="ghost" size="touch-icon" aria-label={text(locale, `Remove ${called}`, `احذف ${called}`)} onClick={() => onRemove(row.key)}><X aria-hidden="true" /></Button>;
      const priceBox = <label className="relative block">
        <span aria-hidden="true" className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">+</span>
        <Input inputMode="decimal" autoComplete="off" value={row.price} placeholder="0" aria-label={row.productId ? text(locale, `Other price of ${called} (${currency})`, `السعر الآخر لـ${called} (${currency})`) : text(locale, `Extra price of ${called} (${currency})`, `السعر الإضافي لـ${called} (${currency})`)}
          aria-invalid={Boolean(problems[row.key]) && !unnamed.includes(row.key)} className="h-11 w-24 ps-5 text-center tabular-nums" onChange={(event) => onRow(row.key, { price: plainBox(event.target) })} />
      </label>;
      const soldOut = <label data-help="catalog.option.sold-out" className="flex min-h-11 items-center gap-2 text-sm"><Checkbox checked={row.soldOut} onCheckedChange={(checked) => onRow(row.key, { soldOut: Boolean(checked) })} />{text(locale, "Sold out", "نفد")}</label>;
      return <li key={row.key} data-help="catalog.option.row" className="grid gap-2 border-b py-2">
        {row.productId ? <>
          <div className="flex items-center gap-3">
            {item && <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={item} className="size-11" />}
            <span className="grid min-w-0 flex-1"><span className="break-words text-sm font-medium">{name}</span>
              <span className="text-xs text-muted-foreground">{!item ? text(locale, "This item is not on your menu any more.", "هذا المنتج لم يعد في قائمتك.")
                : item.priceMinor === null ? text(locale, "From your menu", "من قائمتك") : text(locale, `From your menu, ${money(item.priceMinor)} ${currency}`, `من قائمتك، ${money(item.priceMinor)} ${currency}`)}</span></span>
            {remove}
          </div>
          <Segmented label={text(locale, `Price of ${called}`, `سعر ${called}`)} value={row.link} onChange={(link) => onRow(row.key, { link })}
            options={linkOptions(locale, bundle)} />
          <div className="flex flex-wrap items-center justify-between gap-2">{row.link === "other" ? priceBox : <span />}{soldOut}</div>
        </> : <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-1 gap-y-2">
          {order.map((lang, at) => <Input key={lang} dir={lang === "ar" ? "rtl" : "ltr"} autoFocus={at === 0 && row.key === added} maxLength={200} value={row[lang]} data-help={`catalog.option.row.${lang}`}
            aria-label={lang === "en" ? text(locale, `Choice ${index + 1} in English`, `الاختيار ${index + 1} بالإنجليزية`) : text(locale, `Choice ${index + 1} in Arabic`, `الاختيار ${index + 1} بالعربية`)}
            placeholder={lang === "en" ? "In English" : "بالعربية"} aria-invalid={unnamed.includes(row.key) && at === 0} aria-describedby={unnamed.includes(row.key) && at === 0 ? `choice-problem-${row.key}` : undefined} className={cn("h-11 min-w-0", at === 0 ? "col-start-1 row-start-1" : "col-start-1 row-start-2")}
            onChange={(event) => onRow(row.key, { [lang]: event.target.value })}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (index === draft.rows.length - 1 && draft.rows.length < CHOICES_MAX) onAdd(); } }} />)}
          <div className="col-start-2 row-start-1">{priceBox}</div>
          <div className="col-start-3 row-start-1">{remove}</div>
          <div className="col-span-2 col-start-2 row-start-2">{soldOut}</div>
        </div>}
        {problems[row.key] && <p id={`choice-problem-${row.key}`} className="text-sm text-destructive">{problems[row.key]}</p>}
      </li>;
    })}
  </ul>;
}

type PickerProps = {
  businessId: string; pageId: string; locale: Locale; currency: string; items: CatalogProduct[]; draft: GroupDraft;
  /** A new group made of menu items: it also asks whether one must be picked, how many, and the group's name. */
  alone: boolean; itemName: string; notes: ReactNode; tour: ReactNode; bundle: boolean; first: Locale; badName: boolean;
  onDraft: (draft: GroupDraft) => void; onDone: (draft: GroupDraft) => void; onClose: () => void;
};

function ItemPicker({ businessId, pageId, locale, currency, items, draft, alone, itemName, notes, tour, bundle, first, badName, onDraft, onDone, onClose }: PickerProps) {
  const [query, setQuery] = useState("");
  // The group's name stays in sight above the button (the list is long): a line with its value, opened to change it.
  const [naming, setNaming] = useState(false);
  // Picking into a group that exists shows only what it does not hold yet.
  const [held] = useState(() => new Set(alone ? [] : draft.rows.map((row) => row.productId).filter(Boolean)));
  const rows = new Map(draft.rows.filter((row) => row.productId).map((row) => [row.productId!, row]));
  const shown = items.filter((item) => !held.has(item.id) && matches(item, query));
  const picked = draft.rows.filter((row) => row.productId && !held.has(row.productId)).length;
  const toggle = (item: CatalogProduct, on: boolean) => onDraft({ ...draft, rows: on
    ? [...draft.rows.filter((row) => !emptyRow(row)), { ...rowFromItem(item), ...(bundle ? { link: "free" as const } : {}) }].slice(0, CHOICES_MAX)
    : draft.rows.filter((row) => row.productId !== item.id) });
  const setRow = (key: string, patch: Partial<ChoiceRow>) => onDraft({ ...draft, rows: draft.rows.map((row) => row.key === key ? { ...row, ...patch, touched: true } : row) });
  // "Must pick one" with one allowed is a single required choice; anything else stays "up to", so it can be unpicked.
  const finish = () => onDone(alone ? { ...draft, multi: !(draft.required && fittedMax(draft.max, picked) === 1) } : draft);

  const other = first === "en" ? "ar" : "en";
  const nameShown = naming || badName || !draft[first].trim();

  return <SheetFrame locale={locale} inline={bundle} title={text(locale, "Items from your menu", "منتجات من قائمتك")} onClose={onClose} help="catalog.option.picker" tour={tour}
    footer={<>{notes}{alone && picked > 0 && (nameShown
      ? <NameBoxes locale={locale} title={text(locale, "Title guests see", "العنوان الذي يراه العملاء")} first={first} draft={draft} bad={badName} focus={naming}
        onChange={(patch) => { setNaming(true); onDraft({ ...draft, ...patch }); }} />
      : <button type="button" data-help="catalog.option.name.show" onClick={() => setNaming(true)} className="flex min-h-12 w-full items-center gap-3 rounded-lg border px-3 py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.99]">
        <span className="grid min-w-0 flex-1">
          <span className="text-xs text-muted-foreground">{text(locale, "Title guests see", "العنوان الذي يراه العملاء")}</span>
          <span className="break-words text-sm font-medium"><bdi>{draft[first]}</bdi></span>
          {draft[other].trim() && <span className="break-words text-sm text-muted-foreground"><bdi>{draft[other]}</bdi></span>}
        </span>
        <Pencil aria-hidden="true" className="size-4 shrink-0" />
      </button>)}<Button type="button" size="touch-lg" data-help="catalog.option.items.add" className="h-auto min-h-12 w-full whitespace-normal text-base font-semibold" disabled={!picked} onClick={finish}>
      {!alone ? text(locale, "Add to the group", "أضف إلى المجموعة") : bundle ? text(locale, "Add to this offer", "أضف إلى هذا العرض")
        : text(locale, `Add to ${itemName || "this item"}`, `أضف إلى ${itemName || "هذا الصنف"}`)}</Button></>}>
    <label data-help="tour.option.search" className="relative block">
      <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={text(locale, "Search your menu", "ابحث في قائمتك")} placeholder={text(locale, "Search your menu", "ابحث في قائمتك")} className="h-11 ps-10" />
    </label>
    <ul className="grid">
      {shown.map((item) => {
        const row = rows.get(item.id);
        return <li key={item.id} className="grid gap-2 border-b py-2">
          <label data-help="catalog.option.item" data-help-item={item.id} className="flex min-h-14 items-center gap-3">
            <Checkbox checked={Boolean(row)} onCheckedChange={(checked) => toggle(item, Boolean(checked))} />
            {item.imageAssetId ? <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={item} className="size-12" />
              : <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-muted"><ImageIcon aria-hidden="true" className="size-5 text-muted-foreground" /></span>}
            <span className="grid min-w-0 flex-1"><span className="break-words text-sm font-medium">{nameOf(item, locale)}</span>
              {item.priceMinor !== null && <span className="text-xs text-muted-foreground">{money(item.priceMinor)} {currency}</span>}</span>
          </label>
          {row && <>
            <Segmented label={text(locale, `Price of ${nameOf(item, locale)}`, `سعر ${nameOf(item, locale)}`)} value={row.link} onChange={(link) => setRow(row.key, { link })}
              options={linkOptions(locale, bundle)} />
            {row.link === "other" && <Input inputMode="decimal" autoComplete="off" value={row.price} placeholder={text(locale, `Price (${currency})`, `السعر (${currency})`)} aria-label={text(locale, `Other price of ${nameOf(item, locale)} (${currency})`, `السعر الآخر لـ${nameOf(item, locale)} (${currency})`)}
              className="h-11 w-32 tabular-nums" onChange={(event) => setRow(row.key, { price: plainBox(event.target) })} />}
          </>}
        </li>;
      })}
    </ul>
    {!shown.length && <p className="text-sm text-muted-foreground">{query.trim() ? text(locale, "No product matches this search.", "لا يوجد منتج يطابق البحث.") : text(locale, "Every item is in this group already.", "كل المنتجات في هذه المجموعة بالفعل.")}</p>}
    {alone && picked > 0 && <>
      <div data-help="tour.option.must"><SwitchRow label={text(locale, "Customer must pick one", "لا بد أن يختار العميل واحدًا")} checked={draft.required} onCheckedChange={(required) => onDraft({ ...draft, required })} /></div>
      {picked > 1 && <Stepper locale={locale} label={text(locale, "Up to", "حتى")} value={fittedMax(draft.max, picked)} min={1} max={Math.min(picked, PICK_MAX)} onChange={(max) => onDraft({ ...draft, max })} />}
    </>}
  </SheetFrame>;
}
