// Owns the services step's rules over the profile-view `services` cards: a ticked suggestion becomes a card (the brand assistant's
// service option, worded by POST .../onboarding/brand/finish), the owner's own card, which fields a card holds, and where its button
// sends the guest. A WhatsApp button with no number of its own follows the page's main WhatsApp number (so changing that number
// changes every such button); a number typed here that differs from the main one is the card's own. Pure: no DOM, no network.
import { MAX_CTA_LABEL_LENGTH, type ProfileCta } from "@/workers/phase1-foundation/src/domain/profile-cta";
import type { ProfileModel, ProfileService } from "@/apps/owner/screens/live-editor/profile-model";
import { TEXT_LIMITS } from "@/apps/owner/screens/live-editor/text-limits";
import type { BrandSuggestion, Locale, ServiceOption } from "./types";

export const SERVICE_LIMITS = { title: TEXT_LIMITS.serviceTitle.max, description: TEXT_LIMITS.serviceDescription.max, action: MAX_CTA_LABEL_LENGTH } as const;
export type ServiceAction = "whatsapp" | "call" | "link";
export const SERVICE_ACTIONS: readonly ServiceAction[] = ["whatsapp", "call", "link"];

export const serviceIdOf = (optionId: string) => `svc-${optionId}`;
export const nameOf = (option: ServiceOption, locale: Locale) => (locale === "ar" ? option.ar : option.en);

/** The card the owner gets on ticking, before the AI's wording arrives: its name, nothing else, a WhatsApp button. */
export function cardFor(option: ServiceOption, locale: Locale): ProfileService {
  const title = nameOf(option, locale).slice(0, SERVICE_LIMITS.title);
  return { id: serviceIdOf(option.id), title, description: "", image: { src: "", alt: title }, cta: { to: "whatsapp" } };
}

let customCount = 0;
export function customCard(model: ProfileModel): ProfileService {
  const taken = new Set(model.services.map((service) => service.id));
  let id = `svc-custom-${++customCount}`;
  while (taken.has(id)) id = `svc-custom-${++customCount}`;
  return { id, title: "", description: "", image: { src: "", alt: "" }, cta: { to: "whatsapp" } };
}

export const actionOf = (service: ProfileService, model: ProfileModel): ServiceAction => {
  const to = service.cta?.to ?? model.bookNow?.to;
  return to === "call" ? "call" : to === "link" ? "link" : "whatsapp";
};

/** The number a card's button shows: its own when set, else the page's main WhatsApp number (or phone, for a call). */
export function addressShown(service: ProfileService, model: ProfileModel): string {
  const own = service.cta?.address?.trim();
  if (own) return own;
  const action = actionOf(service, model);
  return action === "link" ? "" : action === "call" ? model.contact.phone : (model.contact.whatsapp?.trim() || model.contact.phone);
}

const withCta = (service: ProfileService, cta: ProfileCta | undefined): ProfileService => {
  const rest: ProfileService = { ...service };
  delete rest.cta;
  return cta && Object.keys(cta).length ? { ...rest, cta } : rest;
};
export const serviceById = (model: ProfileModel, id: string) => model.services.find((service) => service.id === id);
export const withService = (model: ProfileModel, service: ProfileService): ProfileModel =>
  ({ ...model, services: model.services.some((entry) => entry.id === service.id) ? model.services.map((entry) => (entry.id === service.id ? service : entry)) : [...model.services, service] });
export const withoutService = (model: ProfileModel, id: string): ProfileModel => ({ ...model, services: model.services.filter((service) => service.id !== id) });

export function withTexts(service: ProfileService, patch: Partial<Pick<ProfileService, "title" | "description" | "actionLabel">>): ProfileService {
  const next = { ...service, ...patch };
  if (patch.title !== undefined) next.image = { ...next.image, alt: patch.title };
  if (!next.actionLabel) delete next.actionLabel;
  return next;
}
/** Switching what the button does starts from the page's main number again (a link needs its own address). */
export const withAction = (service: ProfileService, action: ServiceAction): ProfileService => withCta(service, { to: action });
/** A number equal to the page's main number is not stored, so the card keeps following it; anything else is the card's own. */
export function withAddress(service: ProfileService, model: ProfileModel, address: string): ProfileService {
  const to = actionOf(service, model);
  const follows = to !== "link" && address.trim() === addressShown({ ...service, cta: { to } }, model);
  return withCta(service, { to, ...(address.trim() && !follows ? { address: address.trim() } : {}) });
}

/** The AI's wording for a ticked card (one `profilePatch.services` entry) fills only what the owner has not written yet. */
export function withWriting(service: ProfileService, written: ProfileService & { i18n?: unknown }): ProfileService {
  const next = { ...service };
  if (!service.title.trim() || service.title === service.image.alt) next.title = written.title || service.title;
  if (!service.description.trim()) next.description = written.description;
  if (!service.actionLabel && written.actionLabel) next.actionLabel = written.actionLabel;
  if (written.i18n && !(service as { i18n?: unknown }).i18n) (next as { i18n?: unknown }).i18n = written.i18n;
  if (!service.cta?.address && written.cta?.to && written.cta.to !== "sms" && written.cta.to !== "email") next.cta = { to: written.cta.to };
  next.image = { ...next.image, alt: next.title };
  return next;
}

/** The body of POST .../onboarding/brand/finish that asks for one card's wording: the brand step's tone, language and way of contact, and the page's About text (the route needs some About line; with none written yet it takes the business name). */
export function finishBody(model: ProfileModel, suggestion: BrandSuggestion | null, optionId: string, aboutLine: string) {
  const choice = suggestion?.languageChoice ?? { primary: model.language, second: null, set: false };
  return { tone: suggestion?.tone ?? "friendly", language: choice, about: { custom: { body: aboutLine.trim().slice(0, 400) || model.businessName } },
    services: { ids: [optionId], custom: [] }, contact: suggestion?.contact ?? null, batch: true };
}
