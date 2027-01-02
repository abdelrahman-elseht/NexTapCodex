// Owns the card button's screen under "WhatsApp messages": where the button sends the guest and the message it starts with,
// for all cards, with the same picker the cards use (editors/cta-fields.tsx) and the message in the other language where
// guests can read it. It saves on Done or Back. Excludes a single card's own button (lists/).
import { useEffect, useRef, useState } from "react";
import { businessTypeBookNowMessage } from "@/workers/phase1-foundation/src/domain/business-type-wording";
import { MAX_VISITOR_MESSAGE_LENGTH } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { SITE_MESSAGE_DEFAULTS } from "@/workers/phase1-foundation/src/profile-ui/site/site-messages";
import { MAX_CTA_SUBJECT_LENGTH } from "@/workers/phase1-foundation/src/domain/profile-cta";
import { Input } from "@/apps/shared/components/ui/input";
import { TourButton } from "@/apps/owner/ui";
import { pick } from "../copy";
import { AutoTextarea, Field } from "../editors/controls";
import { CtaFields } from "../editors/cta-fields";
import { clearDone, followDone } from "../editors/done-result";
import { ctaProblem, hasMessage, type ProfileCta } from "../editors/cta";
import { useCloseWarning } from "../leave-ask";
import { useSaveOnPageLeave } from "../use-save-on-page-leave";
import type { ProfileModel } from "../profile-model";
import { otherLanguage, secondTextShown, translatedText, withTranslation, type PageLanguage, type TranslatableField } from "../translations/translation-fields";
import { DoneFooter, LookFrame, type LookProps } from "./frame";
import { changedParts, type Change } from "./use-saved-change";
import { readWord, writeWord } from "./words-store";

const SUBJECT: TranslatableField = { id: "bookNow.subject", spot: ["bookNow"], field: "subject", label: ["Email subject", "عنوان البريد"] };

type Working = { cta: ProfileCta | undefined; message: string; other: string; otherSubject: string };

function workingOf(model: ProfileModel): Working {
  const other = otherLanguage(model.language);
  return {
    cta: model.bookNow as ProfileCta | undefined,
    message: readWord(model, "visitorMessages", "bookNow", model.language),
    other: readWord(model, "visitorMessages", "bookNow", other),
    otherSubject: translatedText(model, SUBJECT, other),
  };
}

/** Only what this screen changes, written over the page as it is when the save lands. */
const changeOf = (working: Working): Change => (model) => {
  const other: PageLanguage = otherLanguage(model.language);
  let next: ProfileModel = { ...model };
  if (working.cta) next.bookNow = working.cta;
  else delete next.bookNow;
  next = writeWord(next, "visitorMessages", "bookNow", model.language, working.message);
  next = writeWord(next, "visitorMessages", "bookNow", other, working.other);
  return next.bookNow ? withTranslation(next, SUBJECT, other, working.otherSubject) : next;
};

export function CardMessageScreen(props: LookProps & { onClose: () => void }) {
  const { ctx, model, saved } = props;
  const locale = ctx.locale;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [working, setWorking] = useState(() => workingOf(model));
  const [problemShown, setProblemShown] = useState(false);
  const other = otherLanguage(model.language);
  const shown: ProfileModel = changeOf(working)(model);
  const problem = working.cta ? ctaProblem(working.cta, locale) : null;
  const latest = useRef({ model, working, saved, problem });
  latest.current = { model, working, saved, problem };
  const unsaved = () => changedParts(latest.current.model, changeOf(latest.current.working)(latest.current.model)).length > 0;
  useCloseWarning(unsaved);

  const done = useRef(false);
  function finish(): boolean {
    if (latest.current.problem) return false;
    if (done.current) return true;
    done.current = true;
    followDone(latest.current.saved.save("visitor-messages", changeOf(latest.current.working)));
    return true;
  }
  const finishRef = useRef(finish);
  finishRef.current = finish;
  // The phone's own Back leaves without Done: what can be saved is saved.
  useEffect(() => { done.current = false; clearDone(); return () => { if (unsaved()) finishRef.current(); }; }, []);
  // Not `finish`: the owner may come back and type on, and Done must still save that.
  useSaveOnPageLeave(() => !latest.current.problem && unsaved() && latest.current.saved.save("visitor-messages", changeOf(latest.current.working)));
  const close = () => { if (finish()) props.onClose(); else setProblemShown(true); };

  const second = secondTextShown(model);
  const fallback = businessTypeBookNowMessage(ctx.presetId, other) ?? SITE_MESSAGE_DEFAULTS[other].bookNow;
  const dir = other === "ar" ? "rtl" : "ltr";
  return (
    <LookFrame locale={locale} title={t("Card button", "زر البطاقة")} testId="page-card-message" tour={<TourButton sub="page-card-message" />} help="look.messages" onBack={close}
      footer={<DoneFooter props={props} onDone={close} disabled={problemShown && Boolean(problem)} label={t("Done", "تم")} />}>
      <p className="text-sm text-muted-foreground">{t("For all your cards. A card can have its own.", "لكل بطاقاتك. ويمكن أن يكون لأي بطاقة إعدادها الخاص.")}</p>
      <div data-help="editor.fields" className="grid gap-4">
        <CtaFields locale={locale} model={shown} kind="page" idPrefix="book-now" cta={working.cta}
          onCta={(cta) => setWorking((current) => ({ ...current, cta }))}
          message={working.message} onMessage={(message) => setWorking((current) => ({ ...current, message }))}
          messageDefault={businessTypeBookNowMessage(ctx.presetId, model.language) ?? SITE_MESSAGE_DEFAULTS[model.language].bookNow} sample={model.services[0]} />
        {second && (
          <div className="grid gap-4 border-t pt-4">
            {working.cta?.to === "email" && (
              <Field id="book-now-subject-other" label={other === "ar" ? t("Email subject in Arabic", "عنوان البريد بالعربية") : t("Email subject in English", "عنوان البريد بالإنجليزية")}>
                <Input id="book-now-subject-other" dir={dir} lang={other} maxLength={MAX_CTA_SUBJECT_LENGTH} className="h-11 text-base" value={working.otherSubject}
                  onChange={(event) => setWorking((current) => ({ ...current, otherSubject: event.target.value }))} />
              </Field>
            )}
            {hasMessage(working.cta?.to ?? "whatsapp") && (
              <Field id="book-now-message-other" label={other === "ar" ? t("Message in Arabic", "الرسالة بالعربية") : t("Message in English", "الرسالة بالإنجليزية")}>
                <AutoTextarea id="book-now-message-other" dir={dir} lang={other} rows={2} maxLength={MAX_VISITOR_MESSAGE_LENGTH} className="text-base" value={working.other || fallback}
                  onChange={(event) => setWorking((current) => ({ ...current, other: event.target.value === fallback ? "" : event.target.value }))} />
              </Field>
            )}
          </div>
        )}
      </div>
    </LookFrame>
  );
}
