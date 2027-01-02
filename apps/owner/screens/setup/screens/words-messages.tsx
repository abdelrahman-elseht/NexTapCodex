// The "Messages" tab of the "words" screen (piece D): the message a guest sends about a service and, on a plan with
// ordering, the order message, each as it arrives with the owner's words dotted and what comes from the order grey; one
// language at a time, and a way back to the ready words. Excludes the order message's lines (look/order-lines.ts).
import { useState, type ReactNode } from "react";
import { RotateCcw, Undo2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { currencyLabel, pageCurrency } from "@/apps/owner/screens/live-editor/editors/currency";
import { ORDER_PARTS, wordsFor } from "@/apps/owner/screens/live-editor/editors/visitor-messages";
import type { Languages, Line } from "@/apps/owner/screens/live-editor/look/line-fields";
import { orderLines, wordsIn, type OrderLine } from "@/apps/owner/screens/live-editor/look/order-lines";
import { readWord, writeWord } from "@/apps/owner/screens/live-editor/look/words-store";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { WordsBox } from "@/apps/owner/screens/live-editor/question-screen/answers";
import { businessTypeBookNowMessage } from "@/workers/phase1-foundation/src/domain/business-type-wording";
import { MAX_VISITOR_MESSAGE_LENGTH, VISITOR_MESSAGE_KEYS, type VisitorMessageKey } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { SITE_MESSAGE_DEFAULTS } from "@/workers/phase1-foundation/src/profile-ui/site/site-messages";
import type { Locale } from "../../onboarding/types";
import { useSetup } from "../step";
import { SetupSheet } from "./setup-sheet";
import { VOICE_WORDS } from "./voice-lines";
import { readChoice } from "./voice-pick";
import { wordsCopy } from "./words-data";
import { LineBoxes } from "./words-line";

type Write = (change: (page: ProfileModel) => ProfileModel) => void;

/** The words as they were before "Back to the ready words", to take it back. */
const messagesOf = (page: ProfileModel) => (page as { visitorMessages?: unknown }).visitorMessages;
function withMessages(page: ProfileModel, messages: unknown): ProfileModel {
  const next = { ...page } as ProfileModel & { visitorMessages?: unknown };
  if (messages === undefined) delete next.visitorMessages;
  else next.visitorMessages = messages;
  return next;
}

export function WordsMessages({ page, languages, write }: { page: ProfileModel; languages: Languages; write: Write }) {
  const setup = useSetup();
  const { locale, pageId, plan } = setup;
  const presetId = setup.draft.draft?.businessTypePresetId;
  const t = wordsCopy(locale);
  const [picked, setPicked] = useState<Locale>(languages.main);
  const language = picked === languages.second ? picked : languages.main;
  const [open, setOpen] = useState<OrderLine | "service" | null>(null);
  const [before, setBefore] = useState<{ messages: unknown } | null>(null);

  const bookNowFirst = (code: Locale) => businessTypeBookNowMessage(presetId, code) ?? SITE_MESSAGE_DEFAULTS[code].bookNow;
  const bookNowIn = (code: Locale) => readWord(page, "visitorMessages", "bookNow", code) || bookNowFirst(code);
  const own = Object.fromEntries(Object.keys(SITE_MESSAGE_DEFAULTS[language]).map((key) => [key, readWord(page, "visitorMessages", key, language)]));
  const words = wordsFor(language, own);
  const dir = language === "ar" ? "rtl" : "ltr";
  const service = page.services[0]?.title || (language === "ar" ? "تجهيز المناسبات" : "Catering for events");
  const business = (language !== page.language && (page.i18n as Record<string, { businessName?: string }> | undefined)?.[language]?.businessName) || page.businessName;
  const parts = bookNowIn(language).split(/(\{[a-z]+\})/).filter(Boolean).map((part, index): ReactNode => (
    part.startsWith("{")
      ? <span key={index} className="text-muted-foreground"><bdi>{part === "{business}" ? business : part === "{service}" ? service : ""}</bdi></span>
      : <span key={index} className="underline decoration-dotted decoration-2 underline-offset-4">{part}</span>
  ));
  const lines = orderLines(language, currencyLabel(pageCurrency(page), language)).shown;

  function change(next: (current: ProfileModel) => ProfileModel) { setBefore(null); write(next); }
  /** NexTap's words again, then the picked voice's. */
  function ready() {
    const voice = readChoice(pageId).writing?.tone;
    setBefore({ messages: messagesOf(page) });
    write((current) => VISITOR_MESSAGE_KEYS.reduce((next, key: VisitorMessageKey) => (["en", "ar"] as const).reduce((inner, code) => {
      const first = voice ? VOICE_WORDS[voice][code].messages[key] ?? "" : "";
      return writeWord(inner, "visitorMessages", key, code, first);
    }, next), current));
  }
  function undo() {
    if (!before) return;
    const { messages } = before;
    setBefore(null);
    write((current) => withMessages(current, messages));
  }

  const bubble = "grid gap-0.5 rounded-2xl bg-emerald-50 px-3 py-2 text-[15px] leading-snug dark:bg-emerald-950";
  const orderLineLabel = (line: OrderLine) => wordsIn(line).map((key) => words[key]).join(" ");
  const openLines = (line: OrderLine): Line[] => wordsIn(line).map((key) => {
    const part = ORDER_PARTS.find((one) => one.key === key)!;
    return { holder: "visitorMessages", key, max: MAX_VISITOR_MESSAGE_LENGTH, long: part.long, label: locale === "ar" ? part.ar : part.en, first: (code) => SITE_MESSAGE_DEFAULTS[code][key] };
  });

  return (
    <div className="grid min-w-0 grid-cols-1 gap-2" data-messages>
      {languages.second && (
        <div role="radiogroup" aria-label={t.messagesIn} className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1">
          {[languages.main, languages.second].map((code) => (
            <button key={code} type="button" role="radio" aria-checked={language === code} onClick={() => setPicked(code)}
              className={cn("min-h-11 rounded-xl text-sm", language === code && "bg-foreground font-semibold text-background")}>{t.languages[code]}</button>
          ))}
        </div>
      )}
      <h2 className="text-sm font-semibold text-muted-foreground">{t.service}</h2>
      <button type="button" data-service-message data-help="tour.setup.words.message" aria-label={`${t.change(t.serviceTitle)}: ${bookNowIn(language)}`} onClick={() => setOpen("service")} className={cn(bubble, "text-start")}>
        <p dir={dir} lang={language} className="min-h-7 break-words whitespace-pre-wrap">{parts}</p>
      </button>
      {plan.cart && (
        <>
          <h2 className="text-sm font-semibold text-muted-foreground">{t.order}</h2>
          <div dir={dir} lang={language} className={bubble}>
            {lines.map((line) => {
              const inside = line.pieces.map((piece, index) => ("word" in piece
                ? <span key={index} className="underline decoration-dotted decoration-2 underline-offset-4">{words[piece.word]}</span>
                : <span key={index} className="text-muted-foreground"><bdi>{piece.order}</bdi></span>));
              return wordsIn(line).length
                ? <button key={line.id} type="button" data-line={line.id} data-help="tour.setup.words.line" aria-label={t.change(orderLineLabel(line))} onClick={() => setOpen(line)} className="block min-h-9 w-full rounded-lg py-0.5 text-start break-words whitespace-pre-wrap">{inside}</button>
                : <p key={line.id} className="py-0.5 break-words">{inside}</p>;
            })}
          </div>
        </>
      )}
      <p className="text-sm text-muted-foreground">{plan.cart ? t.hint : t.serviceHint}</p>
      <Button type="button" variant="secondary" size="touch" className="h-12 w-full rounded-xl font-semibold" data-ready={before ? "undo" : "ready"} data-help={before ? undefined : "tour.setup.words.ready"} onClick={before ? undo : ready}>
        {before ? <Undo2 aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}{before ? t.undo : t.ready}
      </Button>

      <SetupSheet open={open === "service"} locale={locale} title={t.serviceTitle} onClose={() => setOpen(null)}>
        <p className="text-sm text-muted-foreground">{t.fills}</p>
        {[languages.main, ...(languages.second ? [languages.second] : [])].map((code) => (
          <WordsBox key={code} id={`setup-message-${code}`} label={t.message[code]} lang={code} dir={code === "ar" ? "rtl" : "ltr"} maxLength={MAX_VISITOR_MESSAGE_LENGTH} className="min-h-20"
            value={bookNowIn(code)} onChange={(event) => { const text = event.target.value; change((current) => writeWord(current, "visitorMessages", "bookNow", code, text === bookNowFirst(code) ? "" : text)); }} />
        ))}
        <Button type="button" size="touch-lg" className="w-full text-base font-semibold" onClick={() => setOpen(null)}>{t.done}</Button>
      </SetupSheet>
      <SetupSheet open={open !== null && open !== "service"} locale={locale} title={t.orderTitle} onClose={() => setOpen(null)}>
        {open && open !== "service" && <LineBoxes key={open.id} locale={locale} model={page} languages={languages} lines={openLines(open)} write={change} onDone={() => setOpen(null)} done={t.done} />}
      </SetupSheet>
    </div>
  );
}
