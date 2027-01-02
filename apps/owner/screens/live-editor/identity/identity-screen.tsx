// Owns "Name, logo and cover" (docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md): the real top of the page with the rows that
// change it opening in place. Every change saves by itself, says "Saved" and can be undone; the picture follows while the
// owner types or picks. Excludes drawing the picture (top-picture.tsx), saving (../use-profile-draft.ts) and the bar with
// Publish (../home/publish-bar.tsx, handed in as `bar`).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, ImagePlus, Star } from "lucide-react";
import { plainBox } from "@/apps/owner/number-text";
import { TourButton } from "@/apps/owner/ui";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { pick } from "../copy";
import { Segmented } from "../editors/controls";
import { PhotoPicker, type EditorContext } from "../editors/photo-picker";
import type { ProfileModel } from "../profile-model";
import { typedRating } from "./typed-rating";
import { useCloseWarning } from "../leave-ask";
import { useSaveOnPageLeave } from "../use-save-on-page-leave";
import { PAGE_PARTS } from "../picture/page-parts";
import { PagePicture, type PicturePartSpec } from "../picture/page-picture";
import { TOP_CUT } from "../picture/picture-html";
import { LanguageSwitch, languagesShown, pageIn } from "../translations/language-view";
import { translatedText, withTranslation, type PageLanguage } from "../translations/translation-fields";

type PicturePart = "cover" | "logo" | "name" | "location" | "rating";
type TextRow = "name" | "location" | "rating";
type Row = PicturePart | "status";
type Photo = "cover" | "logo";

const FIELD = { name: "businessName", location: "location", rating: "rating" } as const;
const STATUS_PRESETS = { en: ["Open today", "Open now", "Closed today"], ar: ["مفتوح اليوم", "مفتوح الآن", "مغلق اليوم"] };
// Written out in full: Help lessons point at these rows, and its test looks for each marker by name.
const MARKS: Record<Row, { help: string }> = {
  cover: { help: "identity.cover" }, logo: { help: "identity.logo" }, name: { help: "identity.name" }, location: { help: "identity.location" },
  rating: { help: "identity.rating" }, status: { help: "identity.status" },
};
const isText = (row: Row | null): row is TextRow => row === "name" || row === "location" || row === "rating";

/** The words written once per language, as fields of the page. */
const WORDS = {
  name: { id: "businessName", spot: [], field: "businessName", label: ["Name", "الاسم"] as [string, string] },
  location: { id: "location", spot: [], field: "location", label: ["Location", "الموقع"] as [string, string] },
  status: { id: "openStatus", spot: [], field: "openStatus", label: ["Open status", "حالة الفتح"] as [string, string] },
};

export type IdentityScreenProps = {
  ctx: EditorContext;
  model: ProfileModel;
  /** Saves the whole profile; true when the server took it. */
  onCommit: (next: ProfileModel) => Promise<boolean>;
  onBack: () => void;
  /** The row open on arrival. */
  start?: PicturePart | undefined;
  /** The bar under the screen; `onUndo` is there while the last change here can be taken back. */
  bar: (saved: { onUndo?: (() => void) | undefined }) => ReactNode;
  /** A change on screen that the server did not take, so saving the same words again must still send them. */
  unsaved?: (() => boolean) | undefined;
};

export function IdentityScreen({ ctx, model, onCommit, onBack, start, bar, unsaved }: IdentityScreenProps) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [open, setOpen] = useState<Row | null>(start ?? null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Row | null>(null);
  const [last, setLast] = useState<{ row: Row; before: Partial<ProfileModel> } | null>(null);
  const [undone, setUndone] = useState(false);
  const [thumbs, setThumbs] = useState<Record<Photo, { url: string; sending: boolean }>>({ cover: { url: "", sending: false }, logo: { url: "", sending: false } });
  // A photo's upload finishes long after it was picked: it must change the page as it is by then, not as it was.
  const modelRef = useRef(model);
  modelRef.current = model;
  const heading = useRef<HTMLHeadingElement>(null);
  const languages = languagesShown(model);
  const [picked, setPicked] = useState<PageLanguage | null>(null);
  const language = picked && languages.includes(picked) ? picked : languages[0]!;
  /** Writing the language the page is not written in: the name, location and status have their own words there. */
  const foreign = language !== model.language;
  /** A row with a box to type in. The status words of the second language are typed; the page's own are picked. */
  const boxed = (row: Row | null): row is TextRow | "status" => isText(row) || (foreign && row === "status");
  const current = (page: ProfileModel, row: TextRow | "status"): string => {
    if (row === "rating") return String(page.rating ?? "");
    if (foreign) return translatedText(page, WORDS[row], language);
    return String((row === "status" ? page.openStatus : page[FIELD[row]]) ?? "");
  };
  /** The page with one box's words written where this language keeps them. */
  const written = (page: ProfileModel, row: TextRow | "status", value: string): ProfileModel => {
    if (row !== "rating" && foreign) return withTranslation(page, WORDS[row], language, value);
    return { ...page, [row === "status" ? "openStatus" : FIELD[row]]: value };
  };

  function save(row: Row, patch: Partial<ProfileModel>) {
    const current = modelRef.current;
    const keys = Object.keys(patch) as Array<keyof ProfileModel>;
    const changes = keys.some((key) => JSON.stringify(current[key]) !== JSON.stringify(patch[key]));
    if (!changes && !unsaved?.()) return;
    const before = Object.fromEntries(keys.map((key) => [key, current[key]])) as Partial<ProfileModel>;
    const next = { ...current, ...patch };
    modelRef.current = next;
    setSaved(null); setLast(null); setUndone(false);
    void onCommit(next).then((ok) => { if (ok) { setSaved(row); if (changes) setLast({ row, before }); } });
  }

  function undo() {
    if (!last) return;
    const next = { ...modelRef.current, ...last.before };
    modelRef.current = next;
    setLast(null); setSaved(null);
    void onCommit(next).then((ok) => { if (ok) setUndone(true); });
  }

  /** Saves what is in the open text box; false when it cannot be saved as typed. */
  function saveTyped(): boolean {
    if (!boxed(open)) return true;
    const value = open === "rating" ? typedRating(typed) : typed.trim();
    if (value === null) { setError(t("Type a number from 1 to 5, such as 4.8.", "اكتب رقمًا من 1 إلى 5، مثل 4.8.")); return false; }
    // The second language may stay empty: guests then read the page's own name.
    if (open === "name" && !value && !foreign) { setError(t("Enter the business name.", "أدخل اسم النشاط.")); return false; }
    setError("");
    if (open !== "rating" && foreign) {
      if (value !== current(modelRef.current, open) || unsaved?.()) save(open, { i18n: written(modelRef.current, open, value).i18n });
      return true;
    }
    save(open, { [open === "status" ? "openStatus" : FIELD[open]]: value });
    return true;
  }
  // The phone's own Back leaves without the box losing focus first.
  const leaving = useRef(saveTyped);
  leaving.current = saveTyped;
  useEffect(() => () => { leaving.current(); }, []);
  useSaveOnPageLeave(() => { if (boxed(open) && typed.trim() !== current(modelRef.current, open)) saveTyped(); });
  useEffect(() => { heading.current?.focus(); }, []);
  // Still in the box, so saved nowhere yet.
  useCloseWarning(() => boxed(open) && typed.trim() !== current(modelRef.current, open));

  function show(row: Row | null) {
    setError("");
    setTyped(boxed(row) ? current(modelRef.current, row) : "");
    setOpen(row);
  }
  function switchTo(next: PageLanguage) {
    if (!saveTyped()) return;
    setError("");
    setOpen(null);
    setPicked(next);
  }
  /** A row or a part of the picture pressed: its row opens, or closes when it was open. */
  function press(row: Row) {
    if (row === open) return show(null);
    saveTyped();
    show(row);
  }

  // What the picture shows: the saved page plus what is being typed, when it could be saved.
  const typedValue = open === "rating" ? typedRating(typed) : typed;
  const typing = boxed(open);
  const page = boxed(open) && typedValue !== null && (open !== "name" || foreign || typedValue.trim()) ? written(model, open, typedValue) : model;
  const drawn = languages.length > 1 ? pageIn(page, language) : page;
  const hasHours = Boolean(model.openingWeek?.intervals?.length || model.openingExceptions?.length);
  const presets = STATUS_PRESETS[model.language === "ar" ? "ar" : "en"];
  const statuses = model.openStatus && !presets.includes(model.openStatus) ? [...presets, model.openStatus] : presets;
  const pending = ([["logo", ".site-hero-logo"], ["cover", ".site-hero-cover img"]] as const)
    .flatMap(([slot, selector]) => (thumbs[slot].sending ? [{ selector, url: thumbs[slot].url }] : []));
  // The cover is the whole top and lies under the others.
  const pictureParts: PicturePartSpec<PicturePart>[] = [
    { part: "cover", selector: PAGE_PARTS.hero, label: t("Change the cover photo", "تغيير صورة الغلاف"), inset: true },
    { part: "logo", selector: PAGE_PARTS.heroLogo, label: t("Change the logo", "تغيير الشعار") },
    { part: "name", selector: PAGE_PARTS.heroName, label: t("Change the name", "تغيير الاسم") },
    { part: "location", selector: PAGE_PARTS.place, label: t("Change the location", "تغيير الموقع") },
    { part: "rating", selector: PAGE_PARTS.heroRating, label: t("Change the rating", "تغيير التقييم") },
  ];
  const titles: Record<Row, string> = {
    cover: t("Cover photo", "صورة الغلاف"), logo: t("Logo", "الشعار"), name: t("Name", "الاسم"), location: t("Location", "الموقع"),
    rating: t("Rating", "التقييم"), status: t("Open or closed", "مفتوح أو مغلق"),
  };
  const values: Partial<Record<Row, ReactNode>> = {
    name: (foreign ? current(model, "name") : model.businessName) || t("Not written", "لم يُكتب"),
    location: (foreign ? current(model, "location") : model.location) || (foreign ? t("Not written", "لم يُكتب") : t("Not set", "غير محدد")),
    rating: model.rating ? <span className="inline-flex items-center gap-1"><Star aria-hidden="true" className="size-4 fill-current" />{model.rating}</span> : t("Not set", "غير محدد"),
    status: foreign ? current(model, "status") || t("Not written", "لم يُكتب") : model.openStatus || presets[0],
    ...Object.fromEntries((["cover", "logo"] as const).map((slot) => [slot, thumbs[slot].sending ? t("Uploading", "جارٍ الرفع")
      : thumbs[slot].url ? <img src={thumbs[slot].url} alt="" className={cn("h-11 object-cover", slot === "logo" ? "w-11 rounded-full" : "w-16 rounded-md")} />
        : <ImagePlus aria-hidden="true" className="size-6" />])),
  };
  const rows: Row[] = ["cover", "logo", "name", "location", "rating", ...(hasHours ? [] : ["status" as const])];

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="page-identity">
      <header className="flex shrink-0 items-center gap-1 px-3 pt-2">
        <Button type="button" variant="ghost" size="touch-icon" data-help="part.back" aria-label={t("Back", "رجوع")}
          onClick={() => (typing ? (saveTyped() && show(null)) : onBack())}>
          <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        <h1 ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-lg font-semibold tracking-tight outline-none">{t("Name, logo and cover", "الاسم والشعار والغلاف")}</h1>
        <TourButton sub="page-identity" />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto" data-help="identity.fields">
        <div className="mx-auto grid w-full max-w-[430px] grid-cols-1 gap-3 px-4 py-3">
          <PagePicture key={language} businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} model={drawn} cut={TOP_CUT} testId="identity-picture" help="identity.picture"
            title={t("The top of your page", "أعلى صفحتك")} parts={pictureParts} pending={pending} onPress={press}
            marked={open && open !== "status" ? open : null} maxHeight={typing ? "30dvh" : "max(180px, min(42dvh, calc(100dvh - 440px)))"} />
          {!open && <p className="text-center text-sm text-muted-foreground">{t("Press the picture or a line to change it", "اضغط على الصورة أو على سطر لتغييره")}</p>}
          {languages.length > 1 && !typing && <LanguageSwitch locale={locale} value={language} languages={languages} onChange={switchTo} />}
          {boxed(open) && (
            <form data-help="tour.identity.box" className="grid gap-1.5" onSubmit={(event) => { event.preventDefault(); if (saveTyped()) show(null); }}>
              <label htmlFor={`identity-${open}`} className="text-sm text-muted-foreground">
                {titles[open]}{foreign && open !== "rating" && ` ${language === "ar" ? t("in Arabic", "بالعربية") : t("in English", "بالإنجليزية")}`}
              </label>
              <Input id={`identity-${open}`} data-help={`identity.${open}-box`} autoFocus dir={open === "rating" ? "ltr" : foreign ? (language === "ar" ? "rtl" : "ltr") : "auto"} enterKeyHint="done"
                inputMode={open === "rating" ? "decimal" : "text"} className="h-14 text-lg" value={typed} aria-invalid={Boolean(error)}
                onChange={(event) => { setError(""); setTyped(open === "rating" ? plainBox(event.currentTarget) : event.currentTarget.value); }}
                onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); show(null); } }} onBlur={saveTyped} />
              {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : (
                <p data-help="tour.identity.hint" className="text-sm text-muted-foreground">
                  {open === "rating" ? t("From 1 to 5. Leave empty to hide it. Press Done to save.", "من 1 إلى 5. اتركه فارغًا لإخفائه. اضغط «تم» للحفظ.")
                    : foreign ? t("Left empty, guests read the other language's words. Press Done to save.", "إن تركته فارغًا يقرأ العملاء الكلام باللغة الأخرى. اضغط «تم» للحفظ.")
                      : t("Press Done on the keyboard to save.", "اضغط «تم» في لوحة المفاتيح للحفظ.")}
                </p>
              )}
            </form>
          )}
          <ul className={cn("grid grid-cols-1 divide-y", typing && "hidden")}>
            {rows.map((row) => (
              <li key={row} className="grid grid-cols-1">
                <button type="button" data-help={MARKS[row].help} aria-expanded={open === row} onClick={() => press(row)}
                  className="flex min-h-14 w-full items-center gap-2 py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <span className="shrink-0 font-semibold">{titles[row]}</span>
                  {saved === row && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold" data-help="identity.saved">
                      <Check aria-hidden="true" className="size-3" />{t("Saved", "تم الحفظ")}
                    </span>
                  )}
                  <span className="ms-auto flex min-w-0 justify-end truncate text-muted-foreground"><bdi className="truncate">{values[row]}</bdi></span>
                  {open === row ? <ChevronDown aria-hidden="true" className="size-4 shrink-0" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />}
                </button>
                {row === "status" && open === row && !foreign && (
                  <div className="pb-3">
                    <Segmented label={titles.status} value={model.openStatus || presets[0]!} options={statuses.map((value) => ({ value, label: value }))}
                      onChange={(openStatus) => save("status", { openStatus })} />
                  </div>
                )}
                {/* Kept while closed: an upload goes on when another row is opened. */}
                {(row === "cover" || row === "logo") && (
                  <div className={cn("pb-3", open !== row && "hidden")}>
                    <PhotoPicker ctx={ctx} slot={row} look="inline" active={open === row} label={titles[row]} image={model[row]} alt={model.businessName || titles[row]}
                      onChange={(image) => { save(row, { [row]: image }); setOpen((now) => (now === row ? null : now)); }}
                      onFailed={() => setOpen(row)}
                      onShown={(url, sending) => {
                        if (sending) setOpen((now) => (now === row ? null : now));
                        setThumbs((all) => (all[row].url === url && all[row].sending === sending ? all : { ...all, [row]: { url, sending } }));
                      }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {undone && <p role="status" className="text-center text-sm text-muted-foreground">{t("Undone.", "تم التراجع.")}</p>}
        </div>
      </div>
      {/* One main button at a time: the keyboard's "Done" while typing, the upload button in an open photo row, then Publish. */}
      {!typing && open !== "cover" && open !== "logo" && bar({ onUndo: last ? undo : undefined })}
    </div>
  );
}

