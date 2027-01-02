// One service of the services screen: its card as guests see it, turned to the side being changed; front (photo, name,
// short description) and back (price, up to three points, the button's words, where it goes and its message), with the
// other language on a closed line. Each change goes into the draft once it is one the page would save; what is not yet
// valid stays in its box with the reason. The field rules are the live editor's (cta.ts, validation). Excludes the list.
import { useState } from "react";
import { MessageCircle, Pencil } from "lucide-react";
import { plainDigits, priceProblem } from "@/apps/owner/number-text";
import { cardPrice, cardPriceAmount, currencyLabel, pageCurrency } from "@/apps/owner/screens/live-editor/editors/currency";
import { actionLabelProblem, ctaProblem, exampleMessage, fallbackAddress, hasMessage, TARGET_NAMES, withCtaPart, type CtaTarget, type ProfileCta } from "@/apps/owner/screens/live-editor/editors/cta";
import { labelDefault } from "@/apps/owner/screens/live-editor/editors/page-labels";
import { PhotoPicker } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import type { ProfileModel, ProfileService } from "@/apps/owner/screens/live-editor/profile-model";
import { TextBox, ValueLine, WordsBox } from "@/apps/owner/screens/live-editor/question-screen/answers";
import { MAX_SERVICE_BULLETS, TEXT_LIMITS } from "@/apps/owner/screens/live-editor/text-limits";
import { withTranslation, type TranslatableField } from "@/apps/owner/screens/live-editor/translations/translation-fields";
import { cn } from "@/apps/shared/utils";
import { SITE_MESSAGE_DEFAULTS } from "@/workers/phase1-foundation/src/profile-ui/site/site-messages";
import { CTA_TARGETS, MAX_CTA_LABEL_LENGTH } from "@/workers/phase1-foundation/src/domain/profile-cta";
import { MAX_VISITOR_MESSAGE_LENGTH } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { withService } from "../../onboarding/services";
import { useSetup, useStepFrame } from "../step";
import { PartPicture } from "./part-picture";
import type { OpenCard } from "./services";
import { otherOf, servicesCopy, shownTitle, translationOf, withoutStaleReady } from "./services-data";
import { CARD_RATIO, cardFace } from "./services-list";

const front = cardFace(false);
const back = cardFace(true);

export function ServiceView({ open, html, writing, onSide, onDraft, onClose }: {
  open: OpenCard; html: string | null; writing: boolean;
  onSide: (side: "front" | "back") => void; onDraft: (card: ProfileService) => void; onClose: () => void;
}) {
  const setup = useSetup();
  const { locale, model, update, ctx } = setup;
  const t = servicesCopy(locale);
  const v = t.view;
  const language = model.language;
  const saved = model.services.find((service) => service.id === open.id);
  const card = saved ?? open.draft;
  // what is being typed and not yet in the draft: unset means the box shows the card's own
  const [typed, setTyped] = useState<{ title?: string; price?: string; action?: string; to?: CtaTarget; address?: string }>({});
  const [own, setOwn] = useState(false);
  const [writingMessage, setWritingMessage] = useState(false);
  const [second, setSecond] = useState(false);
  const [asked, setAsked] = useState(false);
  const cta = card?.cta as ProfileCta | undefined;
  const page = model.bookNow as ProfileCta | undefined;
  const title = typed.title ?? card?.title ?? "";
  const priceText = typed.price ?? cardPriceAmount(card?.price);
  const action = typed.action ?? card?.actionLabel ?? "";
  const to: CtaTarget = typed.to ?? cta?.to ?? page?.to ?? "whatsapp";
  const address = typed.address ?? (typed.to && typed.to !== cta?.to ? "" : cta?.address ?? "");
  const fallback = fallbackAddress(model, to, page);
  const addressError = (to === "email" || to === "link") && !address.trim() ? (to === "email" ? v.emailNeeded : v.linkNeeded) : ctaProblem({ to, address }, locale);
  const priceError = typed.price === undefined ? null : priceProblem(priceText, locale);
  const actionError = actionLabelProblem(action, locale);
  const nameError = title.trim() ? null : v.nameNeeded;
  const problem = nameError ?? priceError ?? actionError ?? addressError;

  /** Takes a change: into the draft, or held with a new card until it has a name. */
  function patch(change: Partial<ProfileService>) {
    if (!card) return;
    const next = withoutStaleReady({ ...card, ...change }, language);
    if (saved) update((current) => withService(current, next));
    else if (next.title.trim()) update((current) => withService(current, next));
    else onDraft(next);
  }
  const rename = (value: string) => {
    setTyped((current) => ({ ...current, title: value }));
    if (value.trim()) patch({ title: value, image: { ...card!.image, alt: value.trim() } });
  };
  const price = (value: string) => {
    const plain = plainDigits(value);
    setTyped((current) => ({ ...current, price: plain }));
    if (!priceProblem(plain, locale)) patch({ price: cardPrice(plain, pageCurrency(model)) });
  };
  const words = (value: string) => {
    setTyped((current) => ({ ...current, action: value }));
    if (!actionLabelProblem(value, locale)) patch({ actionLabel: value || undefined });
  };
  /** Where the button goes is stored only when it would work: an email or link choice waits for its address. */
  function goes(target: CtaTarget, value: string) {
    setTyped((current) => ({ ...current, to: target, address: value }));
    const needed = target === "email" || target === "link";
    if ((needed && !value.trim()) || ctaProblem({ to: target, address: value }, locale)) return;
    patch({ cta: withCtaPart(withCtaPart(cta, "to", target), "address", value) });
  }
  const messageDefault = (model.visitorMessages as { bookNow?: string } | undefined)?.bookNow?.trim() || SITE_MESSAGE_DEFAULTS[language].bookNow;
  const message = cta?.message ?? "";
  const template = message.trim() ? message : messageDefault;

  const close = () => { onClose(); return false; };
  useStepFrame({
    title: (title.trim() && card ? shownTitle({ ...card, title: title.trim() }, language, locale) : "") || t.own, bare: true, onBack: onClose, skip: null, primary: v.done, hint: asked && problem ? problem : "",
    onPrimary: () => { if (problem) { setAsked(true); return false; } return close(); },
  });
  if (!card) return null;

  const points = Array.from({ length: MAX_SERVICE_BULLETS }, (_, at) => card.points?.[at] ?? "");
  const setPoint = (at: number, value: string) => {
    const next = [...points];
    next[at] = value;
    while (next.length && !next.at(-1)) next.pop();
    patch({ points: next });
  };
  const other = otherOf(language);
  const index = model.services.findIndex((service) => service.id === card.id);
  const translated = translationOf(card, other);
  const text = (field: string) => { const value = translated[field]; return Array.isArray(value) ? value.join("\n") : typeof value === "string" ? value : ""; };
  const translate = (field: string, value: string) => {
    const spot: TranslatableField = { id: field, spot: ["services", index], field, label: ["", ""], list: field === "points" };
    update((current: ProfileModel) => withTranslation(current, spot, other, value));
  };
  const dir = other === "ar" ? "rtl" : "ltr";
  const button = (model.labels as { bookNow?: string } | undefined)?.bookNow?.trim() || labelDefault("bookNow", language, setup.draft.draft?.businessTypePresetId);
  const tab = (side: "front" | "back", label: string) => (
    <button type="button" role="tab" aria-selected={open.side === side} onClick={() => { onSide(side); setSecond(false); }}
      className={cn("min-h-11 rounded-[10px] px-2 text-sm font-semibold transition-transform active:scale-[0.98]", open.side === side ? "bg-foreground text-background" : "text-foreground")}>{label}</button>
  );

  return (
    <div className="grid gap-3" data-service-view={card.id}>
      <div role="tablist" data-help="tour.setup.services.sides" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">{tab("front", v.front)}{tab("back", v.back)}</div>
      <div className="mx-auto w-[86%]"><PartPicture html={html} prepare={open.side === "back" ? back : front} ratio={CARD_RATIO} label={open.side === "back" ? t.back : t.front} /></div>
      {writing && <p role="status" className="text-sm text-muted-foreground">{t.writing}</p>}
      {open.side === "front" ? (
        <>
          <PhotoPicker ctx={ctx} slot="service" look="tile" caption label={v.photo} image={card.image} alt={title.trim() || v.photo} onChange={(image) => patch({ image })}
            beside={<TextBox id="setup-service-name" label={v.name} value={title} maxLength={TEXT_LIMITS.serviceTitle.max} autoComplete="off" error={asked ? nameError ?? undefined : undefined} onChange={(event) => rename(event.target.value)} />} />
          <div data-help="tour.setup.services.description"><WordsBox id="setup-service-description" label={v.description} value={card.description} maxLength={TEXT_LIMITS.serviceDescription.max} className="min-h-20" onChange={(event) => patch({ description: event.target.value })} /></div>
        </>
      ) : (
        <>
          <TextBox id="setup-service-price" label={`${v.price} (${currencyLabel(pageCurrency(model), locale)}) · ${v.shownAs}`} inputMode="decimal" autoComplete="off" value={priceText} error={priceError ?? undefined} onChange={(event) => price(event.target.value)} />
          <fieldset data-help="tour.setup.services.points" className="grid gap-1.5">
            <legend className="mb-1.5 text-sm font-semibold text-muted-foreground">{v.points}</legend>
            {points.map((point, at) => (
              <TextBox key={at} id={`setup-service-point-${at + 1}`} label={v.point(at + 1)} value={point} maxLength={TEXT_LIMITS.serviceBullet.max} className="h-11 font-normal" onChange={(event) => setPoint(at, event.target.value)} />
            ))}
          </fieldset>
          <div className="grid gap-2">
            <h2 className="text-sm font-semibold text-muted-foreground">{v.button}</h2>
            <TextBox id="setup-service-words" label={v.words} value={action} placeholder={button} maxLength={MAX_CTA_LABEL_LENGTH} autoComplete="off" error={actionError ?? undefined} onChange={(event) => words(event.target.value)} />
            <div role="radiogroup" data-help="tour.setup.services.opens" aria-label={v.opens} className="grid grid-cols-[1.4fr_1fr_1fr_1fr_1fr] gap-1 rounded-xl bg-muted p-1">
              {CTA_TARGETS.map((target) => (
                <button key={target} type="button" role="radio" aria-checked={to === target} onClick={() => { if (target !== to) { setOwn(false); goes(target, ""); } }}
                  className={cn("min-h-11 min-w-0 rounded-[10px] text-xs font-semibold transition-transform active:scale-95", to === target ? "bg-foreground text-background" : "text-foreground")}>
                  {target === "sms" ? "SMS" : TARGET_NAMES[target][locale === "ar" ? 1 : 0]}
                </button>
              ))}
            </div>
            {to === "email" || to === "link" ? (
              <TextBox id="setup-service-address" label={to === "email" ? v.email : v.link} dir="ltr" inputMode={to === "email" ? "email" : "url"} autoComplete="off" value={address}
                error={asked || address.trim() ? addressError ?? undefined : undefined} onChange={(event) => goes(to, event.target.value)} />
            ) : own || address.trim() || !fallback ? (
              <>
                <TextBox id="setup-service-address" label={v.number} dir="ltr" inputMode="tel" autoComplete="off" value={address} error={address.trim() ? addressError ?? undefined : undefined}
                  onChange={(event) => goes(to, plainDigits(event.target.value))} />
                <p className="text-xs text-muted-foreground">{fallback ? v.leaveEmpty : v.noNumber}</p>
              </>
            ) : (
              <ValueLine label={v.yourNumber} value={fallback} onPress={() => setOwn(true)} />
            )}
            {hasMessage(to) && (
              <>
                <button type="button" data-help="tour.setup.services.message" aria-expanded={writingMessage} onClick={() => setWritingMessage((value) => !value)} className="flex min-h-14 w-full items-center gap-3 text-start">
                  <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted"><MessageCircle className="size-5" /></span>
                  <span className="grid min-w-0 flex-1">
                    <span className="text-base font-semibold">{v.message}</span>
                    <span dir={language === "ar" ? "rtl" : "ltr"} className="truncate text-sm text-muted-foreground">{exampleMessage(model, template, { ...card, title: title || card.title })}</span>
                  </span>
                  <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-[10px] border"><Pencil className="size-4" /></span>
                </button>
                {writingMessage && (
                  <>
                    <WordsBox id="setup-service-message" label={v.editMessage} dir={language === "ar" ? "rtl" : "ltr"} lang={language} value={message || messageDefault} maxLength={MAX_VISITOR_MESSAGE_LENGTH} className="min-h-20"
                      onChange={(event) => patch({ cta: withCtaPart(cta, "message", event.target.value === messageDefault ? "" : event.target.value) })} />
                    <p className="text-xs text-muted-foreground">{v.fills}</p>
                  </>
                )}
              </>
            )}
          </div>
        </>
      )}
      {index >= 0 && (
        <div className="border-t">
          <div data-help="tour.setup.services.other"><ValueLine label={v.other(other)} value={text(open.side === "front" ? "title" : "actionLabel") || v.otherNone} open={second} onPress={() => setSecond((value) => !value)} /></div>
          {second && (open.side === "front" ? (
            <div className="grid gap-2">
              <TextBox id="setup-service-other-name" label={v.name} dir={dir} lang={other} value={text("title")} maxLength={TEXT_LIMITS.serviceTitle.max} onChange={(event) => translate("title", event.target.value)} />
              <WordsBox id="setup-service-other-description" label={v.description} dir={dir} lang={other} value={text("description")} maxLength={TEXT_LIMITS.serviceDescription.max} className="min-h-20" onChange={(event) => translate("description", event.target.value)} />
              <p className="text-xs text-muted-foreground">{v.otherHelp(other)}</p>
            </div>
          ) : (
            <div className="grid gap-2">
              <WordsBox id="setup-service-other-points" label={v.pointsLines} dir={dir} lang={other} value={text("points")} className="min-h-24" onChange={(event) => translate("points", event.target.value)} />
              <TextBox id="setup-service-other-words" label={v.words} dir={dir} lang={other} value={text("actionLabel")} maxLength={MAX_CTA_LABEL_LENGTH} onChange={(event) => translate("actionLabel", event.target.value)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
