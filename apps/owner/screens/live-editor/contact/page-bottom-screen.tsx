// Owns "Bottom of your page": the real footer on top, the big word, the owner's own line and which links show there.
// The footer logo's own window stays reachable from here.
// Excludes drawing the footer (profile-ui/site/site-profile-frame.ts, shown through ../picture/) and saving an entry.
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { TourButton } from "@/apps/owner/ui";
import { Input } from "@/apps/shared/components/ui/input";
import { MAX_FOOTER_TEXT, contactEntries, isPaymentKind, withContactEntries } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import { defaultFooterWord } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { pick } from "../copy";
import type { EditorContext } from "../editors/photo-picker";
import { PagePicture } from "../picture/page-picture";
import { FOOTER_CUT } from "../picture/picture-html";
import type { ProfileModel } from "../profile-model";
import type { ContactScreenProps } from "./numbers-screen";
import { MainButton, Screen, SwitchLine, entryLine, entryTitle, useLeaveGuard } from "./parts";
import { useContactSave } from "./use-contact-save";

type Words = { word: string; text: string; other: string; shown: Record<string, boolean> };

export function PageBottomScreen({ ctx, locale, model, update, onSaved, onBack, bar, onFooterLogo }: ContactScreenProps & { ctx: EditorContext; onFooterLogo: () => void }) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const second = model.languageSwitch ? (model.language === "ar" ? "en" : "ar") : null;
  const otherText = (page: ProfileModel) => (second ? String((page.i18n as Record<string, { footerText?: string }> | undefined)?.[second]?.footerText ?? "") : "");
  const links = contactEntries(model).filter((entry) => !isPaymentKind(entry.kind) && entry.value.trim());
  const stored = (page: ProfileModel): Words => ({ word: page.labels?.footerWord ?? "", text: page.footerText ?? "", other: otherText(page),
    shown: Object.fromEntries(contactEntries(page).map((entry) => [entry.id, entry.footer])) });
  const [typed, setTyped] = useState<Words | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const saving = useContactSave({ model, update, onSaved, locale });
  const value = typed ?? stored(model);
  const dirty = typed !== null && JSON.stringify(typed) !== JSON.stringify(stored(model));
  const guard = useLeaveGuard(locale, () => dirty);
  const count = links.filter((entry) => value.shown[entry.id] ?? entry.footer).length;

  function withWords(page: ProfileModel, words: Words): ProfileModel {
    const before = contactEntries(page);
    const moved = before.some((entry) => (words.shown[entry.id] ?? entry.footer) !== entry.footer);
    let next: ProfileModel = moved ? withContactEntries(page, before.map((entry) => ({ ...entry, footer: words.shown[entry.id] ?? entry.footer }))) : { ...page };
    const labels = { ...next.labels };
    if (words.word.trim()) labels.footerWord = words.word.trim(); else delete labels.footerWord;
    if (Object.keys(labels).length || next.labels) next.labels = labels;
    if (words.text.trim()) next.footerText = words.text.trim(); else delete next.footerText;
    if (second) {
      const i18n = { ...(next.i18n as Record<string, Record<string, unknown>> | undefined) };
      const own = { ...i18n[second] };
      if (words.other.trim()) own.footerText = words.other.trim(); else delete own.footerText;
      if (Object.keys(own).length) i18n[second] = own; else delete i18n[second];
      if (Object.keys(i18n).length || next.i18n) next = { ...next, i18n };
    }
    return next;
  }
  async function save() {
    if (await saving.save((now) => withWords(now, value))) setTyped(null);
  }
  const box = "h-12 text-base";

  return (
    <Screen locale={locale} title={t("Bottom of your page", "أسفل صفحتك")} testId="page-bottom" tour={<TourButton sub="page-bottom" />} onBack={() => guard.leave(onBack)}
      footer={dirty ? (
        <MainButton>
          <Button type="button" size="touch-lg" className="w-full text-base font-semibold" data-help="editor.done" disabled={saving.busy} aria-busy={saving.busy} onClick={() => void save()}>
            {saving.busy ? t("Saving…", "جارٍ الحفظ…") : t("Save", "حفظ")}
          </Button>
        </MainButton>
      ) : bar(saving.barProps)}>
      <PagePicture businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} model={withWords(model, value)} cut={FOOTER_CUT} testId="bottom-picture" help="list.picture"
        title={t("The bottom of your page", "أسفل صفحتك")} maxHeight="34dvh" />
      <div className="grid gap-4" data-help="editor.fields">
        <label data-help="tour.bottom.word" className="grid gap-1.5">
          <span className="text-sm text-muted-foreground">{t("Big word", "الكلمة الكبيرة")}</span>
          <Input dir="auto" maxLength={12} className={box} placeholder={defaultFooterWord(model.brandName)} value={value.word} onChange={(event) => setTyped({ ...value, word: event.currentTarget.value })} />
        </label>
        <label data-help="tour.bottom.text" className="grid gap-1.5">
          <span className="text-sm text-muted-foreground">{t("Your text", "كلامك")}</span>
          <Input dir="auto" maxLength={MAX_FOOTER_TEXT} className={box} value={value.text} onChange={(event) => setTyped({ ...value, text: event.currentTarget.value })} />
        </label>
        {second && (
          <label className="grid gap-1.5">
            <span className="text-sm text-muted-foreground">{second === "ar" ? t("Your text in Arabic", "كلامك بالعربية") : t("Your text in English", "كلامك بالإنجليزية")}</span>
            <Input dir={second === "ar" ? "rtl" : "ltr"} maxLength={MAX_FOOTER_TEXT} className={box} value={value.other} onChange={(event) => setTyped({ ...value, other: event.currentTarget.value })} />
          </label>
        )}
        <div className="divide-y border-y">
          <div>
            <button type="button" data-help="tour.bottom.links" aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)} className="flex min-h-14 w-full items-center gap-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <span className="flex-1 font-medium">{t("Links shown here", "الروابط الظاهرة هنا")}</span>
              <span className="text-muted-foreground">{count}</span>
              {listOpen ? <ChevronDown aria-hidden="true" className="size-4" /> : <ChevronRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />}
            </button>
            {listOpen && (
              <div className="pb-2">
                {links.length === 0 && <p className="py-2 text-sm text-muted-foreground">{t("Add links in Phone and links first.", "أضف روابط في «الأرقام والروابط» أولاً.")}</p>}
                {links.map((entry) => (
                  <SwitchLine key={entry.id} label={entryTitle(entry, locale)} note={entryLine(entry)} checked={value.shown[entry.id] ?? entry.footer}
                    onChange={(on) => setTyped({ ...value, shown: { ...value.shown, [entry.id]: on } })} />
                ))}
              </div>
            )}
          </div>
          <button type="button" data-help="tour.bottom.logo" onClick={() => guard.leave(onFooterLogo)} className="flex min-h-14 w-full items-center gap-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <span className="flex-1 font-medium">{t("Footer logo", "شعار التذييل")}</span>
            <ChevronRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
          </button>
        </div>
      </div>
      {saving.undone && <p role="status" className="text-center text-sm text-muted-foreground">{t("Undone.", "تم التراجع.")}</p>}
      {guard.question}
    </Screen>
  );
}
