// The "Bottom" tab of the "words" screen (piece D): the real footer, then the big word, the owner's own line, which
// links show there, the small logo and what a guest's phone saves from "Add to contacts". Everything is written to the
// draft as it is typed. Excludes drawing the footer (live-editor/picture/) and the full screens of the page editor.
import { useMemo, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { entryLine, entryTitle, SwitchLine } from "@/apps/owner/screens/live-editor/contact/parts";
import { FooterLogoEditor } from "@/apps/owner/screens/live-editor/editors/footer-logo-editor";
import { footerWordDefault } from "@/apps/owner/screens/live-editor/editors/page-labels";
import type { Languages, Line } from "@/apps/owner/screens/live-editor/look/line-fields";
import { readWord } from "@/apps/owner/screens/live-editor/look/words-store";
import { PagePicture } from "@/apps/owner/screens/live-editor/picture/page-picture";
import { FOOTER_CUT } from "@/apps/owner/screens/live-editor/picture/picture-html";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { TextBox, WordsBox } from "@/apps/owner/screens/live-editor/question-screen/answers";
import { rebasedProfile } from "@/workers/phase1-foundation/src/domain/profile-translations";
import { contactEntries, isPaymentKind, MAX_CONTACT_NOTE, MAX_FOOTER_TEXT, withContactEntries } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import type { Locale } from "../../onboarding/types";
import { useSetup } from "../step";
import { SetupSheet } from "./setup-sheet";
import { wordsCopy } from "./words-data";
import { LineBoxes } from "./words-line";
import { WordsRow } from "./words-row";

type Write = (change: (page: ProfileModel) => ProfileModel) => void;
type Sheet = "word" | "line" | "links" | "logo" | "contact";

/** The owner's line in one language: the page's own language on the page itself, the other beside it. */
export const footerLineIn = (page: ProfileModel, code: Locale) => (code === page.language ? page.footerText ?? "" : String((page.i18n as Record<string, { footerText?: string }> | undefined)?.[code]?.footerText ?? ""));
export function withFooterLine(page: ProfileModel, code: Locale, text: string): ProfileModel {
  const words = text.trim();
  if (code === page.language) {
    const next = { ...page };
    if (words) next.footerText = words; else delete next.footerText;
    return next;
  }
  const i18n = { ...(page.i18n as Record<string, Record<string, unknown>> | undefined) };
  const own = { ...i18n[code] };
  if (words) own.footerText = words; else delete own.footerText;
  if (Object.keys(own).length) i18n[code] = own; else delete i18n[code];
  return { ...page, i18n };
}

export const noteIn = (page: ProfileModel, code: Locale) => (code === page.language ? page.savedContact?.note ?? "" : page.savedContact?.i18n?.[code]?.note ?? "");
export function withSaved(page: ProfileModel, change: { hours?: boolean; description?: boolean; note?: { code: Locale; text: string } }): ProfileModel {
  const i18n = { ...page.savedContact?.i18n };
  let note = page.savedContact?.note ?? "";
  if (change.note) {
    const words = change.note.text.trim();
    if (change.note.code === page.language) note = words;
    else if (words) i18n[change.note.code] = { note: words };
    else delete i18n[change.note.code];
  }
  return { ...page, savedContact: {
    hours: change.hours ?? Boolean(page.savedContact?.hours), description: change.description ?? Boolean(page.savedContact?.description),
    ...(note ? { note } : {}), ...(Object.keys(i18n).length ? { i18n } : {}),
  } };
}

/** One box per shown language. What is in a box stays as typed, spaces and all, while the window is open. */
function Boxes({ codes, read, onType, label, max, long }: {
  codes: Locale[]; read: (code: Locale) => string; onType: (code: Locale, text: string) => void; label: Record<Locale, string>; max: number; long?: boolean;
}) {
  const [typed, setTyped] = useState<Partial<Record<Locale, string>>>({});
  return (
    <>
      {codes.map((code) => {
        const shared = { id: `setup-bottom-${long ? "note" : "line"}-${code}`, label: label[code], lang: code, dir: code === "ar" ? "rtl" : "ltr", maxLength: max, value: typed[code] ?? read(code) };
        const type = (text: string) => { setTyped((now) => ({ ...now, [code]: text })); onType(code, text); };
        return long
          ? <WordsBox key={code} {...shared} className="min-h-20" onChange={(event) => type(event.target.value)} />
          : <TextBox key={code} {...shared} onChange={(event) => type(event.target.value)} />;
      })}
    </>
  );
}

export function WordsBottom({ page, languages, write, line }: { page: ProfileModel; languages: Languages; write: Write; line: (id: "footerWord") => Line }) {
  const setup = useSetup();
  const { locale, businessId, pageId, ctx } = setup;
  const t = wordsCopy(locale);
  const [open, setOpen] = useState<Sheet | null>(null);
  const close = () => setOpen(null);
  const codes = [languages.main, ...(languages.second ? [languages.second] : [])];
  // drawn in the screen's language, like the picture on "Buttons"
  const shown = useMemo(() => rebasedProfile(page, languages.main), [page, languages.main]);

  const word = readWord(page, "labels", "footerWord", languages.main) || footerWordDefault(page);
  const own = footerLineIn(page, languages.main);
  const entries = contactEntries(page);
  const links = entries.filter((entry) => !isPaymentKind(entry.kind) && entry.value.trim());
  const shownLinks = links.filter((entry) => entry.footer).map((entry) => entryTitle(entry, locale));
  const hasLogo = Boolean(page.footerLogo?.src || page.footerLogo?.mediaAssetId);
  const hasHours = Boolean(page.openingHours.length);
  const hasAbout = Boolean(page.about.body.trim());
  const row = (sheet: Sheet, title: string, sub: string, label: string, opens = false) =>
    <WordsRow testId={sheet} title={title} sub={sub} label={label} opens={opens} onPress={() => setOpen(sheet)} />;
  const done = <Button type="button" size="touch-lg" className="w-full text-base font-semibold" onClick={close}>{t.done}</Button>;
  const titles: Record<Sheet, string> = { word: t.bigWord, line: t.line, links: t.links, logo: t.logo, contact: t.contact };

  return (
    <div className="grid min-w-0 grid-cols-1 gap-2" data-bottom>
      <PagePicture businessId={businessId} pageId={pageId} locale={locale} model={shown} cut={FOOTER_CUT} testId="bottom-picture" help="list.picture" title={t.bottomPicture} maxHeight="30dvh" />
      <div>
        {row("word", word, t.bigWord, t.change(t.bigWord))}
        {row("line", own || t.none, t.lineHelp, t.change(t.line))}
        {row("links", t.links, shownLinks.join(" · ") || t.none, t.links, true)}
        {row("logo", t.logo, hasLogo ? t.ownLogo : t.noLogo, t.logo, true)}
        {row("contact", t.contact, t.contactSub, t.contact, true)}
      </div>

      <SetupSheet open={open !== null} locale={locale} title={open ? titles[open] : ""} onClose={close}>
        {open === "word" && <LineBoxes locale={locale} model={page} languages={languages} lines={[line("footerWord")]} write={write} onDone={close} done={t.done} />}
        {open === "line" && (
          <>
            <Boxes codes={codes} label={t.lineBox} max={MAX_FOOTER_TEXT} read={(code) => footerLineIn(page, code)} onType={(code, text) => write((current) => withFooterLine(current, code, text))} />
            {done}
          </>
        )}
        {open === "links" && (
          <>
            {links.length === 0
              ? (
                <>
                  <p className="text-sm text-muted-foreground">{t.noLinks}</p>
                  <Button type="button" variant="secondary" size="touch" className="h-12 w-full rounded-xl font-semibold" onClick={() => { close(); setup.go("reach"); }}>{t.goReach}</Button>
                </>
              )
              : (
                <div className="divide-y border-y">
                  {links.map((entry) => (
                    <SwitchLine key={entry.id} label={entryTitle(entry, locale)} note={entryLine(entry)} checked={entry.footer}
                      onChange={(footer) => write((current) => withContactEntries(current, contactEntries(current).map((one) => (one.id === entry.id ? { ...one, footer } : one))))} />
                  ))}
                </div>
              )}
            {done}
          </>
        )}
        {open === "logo" && (
          <>
            <FooterLogoEditor ctx={ctx} model={page} index={null} onChange={(next) => write((current) => ({ ...current, footerLogo: next.footerLogo }))} />
            {done}
          </>
        )}
        {open === "contact" && (
          <>
            <p className="text-sm text-muted-foreground">{t.contactHelp}</p>
            <div className="divide-y border-y">
              <SwitchLine label={t.hours} checked={Boolean(page.savedContact?.hours) && hasHours} disabled={!hasHours} note={hasHours ? undefined : t.noHours}
                onChange={(hours) => write((current) => withSaved(current, { hours }))} />
              <SwitchLine label={t.about} checked={Boolean(page.savedContact?.description) && hasAbout} disabled={!hasAbout} note={hasAbout ? undefined : t.noAbout}
                onChange={(description) => write((current) => withSaved(current, { description }))} />
            </div>
            <Boxes long codes={codes} label={t.noteIn} max={MAX_CONTACT_NOTE} read={(code) => noteIn(page, code)} onType={(code, text) => write((current) => withSaved(current, { note: { code, text } }))} />
            {done}
          </>
        )}
      </SetupSheet>
    </div>
  );
}
