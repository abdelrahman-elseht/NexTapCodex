// Owns "WhatsApp messages": the card button's message as one row, the order message as it arrives with each line pressable,
// the box a line opens into, and the lines the example order does not have. Excludes the card button screen
// (card-message-screen.tsx) and the lines themselves (order-lines.ts).
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { businessTypeBookNowMessage } from "@/workers/phase1-foundation/src/domain/business-type-wording";
import { MAX_VISITOR_MESSAGE_LENGTH, type VisitorMessageKey } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { SITE_MESSAGE_DEFAULTS } from "@/workers/phase1-foundation/src/profile-ui/site/site-messages";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { TourButton } from "@/apps/owner/ui";
import { pick } from "../copy";
import { currencyLabel, pageCurrency } from "../editors/currency";
import { exampleBookNow, ORDER_PARTS, wordsFor } from "../editors/visitor-messages";
import type { PageLanguage } from "../translations/translation-fields";
import { CardMessageScreen } from "./card-message-screen";
import { ChoiceRow, DoneFooter, Footer, LookFrame, RowList, type LookProps } from "./frame";
import { LineFields, type Line } from "./line-fields";
import { orderLines, wordsIn, type OrderLine } from "./order-lines";
import { useLineBox } from "./use-line-box";
import { readWord, shownLanguages } from "./words-store";

export function MessagesScreen(props: LookProps & { onSee: () => void }) {
  const [open, setOpen] = useState<OrderLine | "card" | null>(null);
  const [others, setOthers] = useState(false);
  if (open === "card") return <CardMessageScreen {...props} onClose={() => setOpen(null)} />;
  if (open) return <LineBox key={open.id} {...props} line={open} onClose={() => setOpen(null)} />;
  return <Messages {...props} others={others} onOthers={() => setOthers((value) => !value)} onOpen={setOpen} />;
}

/** The words the guest's WhatsApp shows in `language`: the owner's, else NexTap's. */
function messageWords(model: LookProps["model"], language: PageLanguage) {
  const own = Object.fromEntries(Object.keys(SITE_MESSAGE_DEFAULTS[language]).map((key) => [key, readWord(model, "visitorMessages", key, language)]));
  return wordsFor(language, own);
}

function Messages(props: LookProps & { others: boolean; onOthers: () => void; onOpen: (open: OrderLine | "card") => void; onSee: () => void }) {
  const { ctx, model } = props;
  const locale = ctx.locale;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const { main } = shownLanguages(model);
  const words = messageWords(model, main);
  if (!readWord(model, "visitorMessages", "bookNow", main)) words.bookNow = businessTypeBookNowMessage(ctx.presetId, main) ?? words.bookNow;
  const lines = orderLines(main, currencyLabel(pageCurrency(model), main));
  const bubble = (list: OrderLine[]) => (
    <div dir={main === "ar" ? "rtl" : "ltr"} lang={main} className="grid rounded-2xl bg-emerald-50 px-3 py-2 text-[15px] leading-snug dark:bg-emerald-950">
      {list.map((line) => {
        const inside = line.pieces.map((piece, index) => ("word" in piece
          ? <span key={index} className="underline decoration-dotted decoration-2 underline-offset-4">{words[piece.word]}</span>
          : <span key={index} className="text-muted-foreground"><bdi>{piece.order}</bdi></span>));
        return wordsIn(line).length
          ? <button key={line.id} type="button" data-help="tour.messages.line" data-line={line.id} onClick={() => props.onOpen(line)} className="block min-h-11 w-full rounded-lg py-1.5 text-start break-words whitespace-pre-wrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-foreground/5">{inside}</button>
          : <p key={line.id} className="py-1.5 break-words">{inside}</p>;
      })}
    </div>
  );
  return (
    <LookFrame locale={locale} title={t("WhatsApp messages", "رسائل واتساب")} testId="page-messages" tour={<TourButton sub="page-messages" />} help="look.messages" onBack={props.onBack}
      footer={<Footer props={props} label={t("See my page", "عرض صفحتي")} onPress={props.onSee} help="tour.look.see" />}>
      <RowList>
        <ChoiceRow help="look.card-message" title={t("Card button message", "رسالة زر البطاقة")} valueDir="auto"
          value={exampleBookNow(words, model.businessName, model.services[0]?.title ?? "", main)} onPress={() => props.onOpen("card")} />
      </RowList>
      <section className="grid gap-2" aria-labelledby="order-message" data-help="editor.fields">
        <h2 id="order-message" className="text-sm font-semibold">{t("Order message", "رسالة الطلب")}</h2>
        {bubble(lines.shown)}
        <p className="text-center text-xs text-muted-foreground">{t("Press a line to change its words. Grey parts come from the order.", "اضغط على أي سطر لتغيير كلماته. الأجزاء الرمادية تأتي من الطلب نفسه.")}</p>
        <Button type="button" variant="ghost" className="min-h-11 justify-between px-1 font-semibold" data-help="look.other-lines" aria-expanded={props.others} onClick={props.onOthers}>
          {t("Lines for other orders", "أسطر الطلبات الأخرى")}
          <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform motion-reduce:transition-none", props.others && "rotate-180")} />
        </Button>
        {props.others && bubble(lines.others)}
      </section>
    </LookFrame>
  );
}

function LineBox(props: LookProps & { line: OrderLine; onClose: () => void }) {
  const { ctx, model, line } = props;
  const locale = ctx.locale;
  const languages = shownLanguages(model);
  const lines: Line[] = wordsIn(line).map((key: VisitorMessageKey) => {
    const part = ORDER_PARTS.find((one) => one.key === key)!;
    return {
      holder: "visitorMessages", key, max: MAX_VISITOR_MESSAGE_LENGTH, long: part.long, label: pick(locale, part.en, part.ar),
      first: (language) => SITE_MESSAGE_DEFAULTS[language][key],
    };
  });
  const box = useLineBox({ model, languages, lines, saved: props.saved, what: "visitor-messages", locale });
  const close = () => { if (box.finish()) props.onClose(); };
  return (
    <LookFrame locale={locale} title={pick(locale, "Order message", "رسالة الطلب")} testId="page-message-line" help="look.messages" onBack={close} stillId={line.id}
      footer={<DoneFooter props={props} onDone={close} disabled={Boolean(box.problem)} label={pick(locale, "Done", "تم")} />}>
      <LineFields locale={locale} model={model} languages={languages} lines={lines} typed={box.typed} onType={box.type} onEnter={close} problem={box.problem} />
    </LookFrame>
  );
}
