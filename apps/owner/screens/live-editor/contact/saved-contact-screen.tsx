// Owns "Saved contact": what a customer's phone saves from "Add to contacts", read from the same list the page writes
// the card from, with the notes that can go with it. Which numbers and links are in it is chosen on each entry.
// Excludes the card's text (profile-ui/site/site-saved-contact.ts) and saving each entry (numbers-screen.tsx).
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { TourButton } from "@/apps/owner/ui";
import { Textarea } from "@/apps/shared/components/ui/textarea";
import { MAX_CONTACT_NOTE, kindName } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import type { BusinessProfileViewModel } from "@/workers/phase1-foundation/src/profile-ui/profile-view-model";
import { savedContactOf } from "@/workers/phase1-foundation/src/profile-ui/site/site-saved-contact";
import { pick } from "../copy";
import { imageUrl, type EditorContext } from "../editors/photo-picker";
import type { ProfileModel } from "../profile-model";
import type { ContactScreenProps } from "./numbers-screen";
import { MainButton, Screen, SwitchLine, useLeaveGuard } from "./parts";
import { useContactSave } from "./use-contact-save";

type Note = { hours: boolean; description: boolean; note: string; other: string };

export function SavedContactScreen({ ctx, locale, model, update, onSaved, onBack, bar, onLinks }: ContactScreenProps & { ctx: EditorContext; onLinks: () => void }) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const second = model.languageSwitch ? (model.language === "ar" ? "en" : "ar") : null;
  const stored = (page: ProfileModel): Note => ({ hours: Boolean(page.savedContact?.hours), description: Boolean(page.savedContact?.description), note: page.savedContact?.note ?? "",
    other: second ? page.savedContact?.i18n?.[second]?.note ?? "" : "" });
  const [typed, setTyped] = useState<Note | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const saving = useContactSave({ model, update, onSaved, locale });
  const value = typed ?? stored(model);
  const dirty = typed !== null && JSON.stringify(typed) !== JSON.stringify(stored(model));
  const guard = useLeaveGuard(locale, () => dirty);
  const hasHours = Boolean(model.openingHours.length);
  const hasAbout = Boolean(model.about.body.trim());

  const withNotes = (page: ProfileModel, notes: Note): ProfileModel => {
    const i18n = { ...page.savedContact?.i18n };
    if (second) { if (notes.other.trim()) i18n[second] = { note: notes.other.trim() }; else delete i18n[second]; }
    return { ...page, savedContact: { hours: notes.hours, description: notes.description, ...(notes.note.trim() ? { note: notes.note.trim() } : {}), ...(Object.keys(i18n).length ? { i18n } : {}) } };
  };
  async function save() {
    if (await saving.save((now) => withNotes(now, value))) setTyped(null);
  }

  const card = savedContactOf(withNotes(model, value) as unknown as BusinessProfileViewModel);
  const lines: Array<[string, string]> = [
    ...card.phones.map((line): [string, string] => [line.label || kindName(line.kind, locale), line.value]),
    ...card.emails.map((line): [string, string] => [line.label || kindName(line.kind, locale), line.value]),
    ...card.links.map((line): [string, string] => [line.label, line.value.replace(/^https?:\/\/(?:www\.)?/i, "").replace(/\/$/, "")]),
    ...(card.address ? [[t("Address", "العنوان"), card.address] as [string, string]] : []),
    ...(card.notes.length ? [[t("Notes", "ملاحظات"), card.notes.join("\n")] as [string, string]] : []),
  ];
  const logo = model.logo.src || model.logo.mediaAssetId ? imageUrl(ctx, model.logo) : "";

  return (
    <Screen locale={locale} title={t("Saved contact", "جهة الاتصال المحفوظة")} testId="page-saved-contact" tour={<TourButton sub="page-saved-contact" />} onBack={() => guard.leave(onBack)}
      footer={dirty ? (
        <MainButton>
          <Button type="button" size="touch-lg" className="w-full text-base font-semibold" data-help="editor.done" disabled={saving.busy} aria-busy={saving.busy} onClick={() => void save()}>
            {saving.busy ? t("Saving…", "جارٍ الحفظ…") : t("Save", "حفظ")}
          </Button>
        </MainButton>
      ) : bar(saving.barProps)}>
      <p className="text-muted-foreground">{t("What the customer's phone saves.", "ما يحفظه هاتف العميل.")}</p>
      <div className="grid gap-2 rounded-2xl bg-muted p-3" data-testid="saved-contact-card">
        <div data-help="tour.saved.card" className="grid justify-items-center gap-2 py-1">
          {logo && <img src={logo} alt="" className="size-16 rounded-full object-cover" />}
          <p dir="auto" className="text-center text-lg font-semibold">{card.name}</p>
        </div>
        {lines.map(([label, line], index) => (
          <div key={`${label}-${index}`} className="grid rounded-xl bg-background px-3 py-2">
            <span className="text-xs text-muted-foreground">{label}</span>
            <bdi dir="auto" className="text-start break-words whitespace-pre-line rtl:text-right">{line}</bdi>
          </div>
        ))}
      </div>
      <Button type="button" variant="link" className="min-h-11 justify-self-start px-0 font-medium underline" data-help="tour.saved.links" onClick={() => guard.leave(onLinks)}>
        {t("Choose which numbers and links are here", "اختر الأرقام والروابط التي تظهر هنا")}
      </Button>
      <div className="divide-y border-y" data-help="editor.fields">
        <SwitchLine help="tour.saved.hours" label={t("Add opening hours", "أضف ساعات العمل")} checked={value.hours && hasHours} disabled={!hasHours} onChange={(hours) => setTyped({ ...value, hours })}
          note={hasHours ? undefined : t("No opening hours yet.", "لا توجد ساعات عمل بعد.")} />
        <SwitchLine help="tour.saved.about" label={t("Add description", "أضف الوصف")} checked={value.description && hasAbout} disabled={!hasAbout} onChange={(description) => setTyped({ ...value, description })}
          note={hasAbout ? undefined : t("Write About first.", "اكتب «من نحن» أولاً.")} />
        <div>
          <button type="button" data-help="tour.saved.note" aria-expanded={noteOpen} onClick={() => setNoteOpen(!noteOpen)} className="flex min-h-14 w-full items-center gap-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <span className="shrink-0 font-medium">{t("Your own note", "ملاحظتك")}</span>
            <span className="ms-auto min-w-0 truncate text-sm text-muted-foreground"><bdi>{value.note}</bdi></span>
            {noteOpen ? <ChevronDown aria-hidden="true" className="size-4 shrink-0" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />}
          </button>
          {noteOpen && (
            <div className="grid gap-2 pb-3">
              <Textarea dir="auto" autoFocus aria-label={t("Your own note", "ملاحظتك")} maxLength={MAX_CONTACT_NOTE} className="min-h-20 text-base" value={value.note} onChange={(event) => setTyped({ ...value, note: event.currentTarget.value })} />
              {second && (
                <label className="grid gap-1.5">
                  <span className="text-sm text-muted-foreground">{second === "ar" ? t("Your note in Arabic", "ملاحظتك بالعربية") : t("Your note in English", "ملاحظتك بالإنجليزية")}</span>
                  <Textarea dir={second === "ar" ? "rtl" : "ltr"} maxLength={MAX_CONTACT_NOTE} className="min-h-20 text-base" value={value.other} onChange={(event) => setTyped({ ...value, other: event.currentTarget.value })} />
                </label>
              )}
            </div>
          )}
        </div>
      </div>
      {saving.undone && <p role="status" className="text-center text-sm text-muted-foreground">{t("Undone.", "تم التراجع.")}</p>}
      {guard.question}
    </Screen>
  );
}
