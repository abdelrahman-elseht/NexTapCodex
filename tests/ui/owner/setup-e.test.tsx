import { describe, expect, it } from "vitest";
import type { ProfileModel, ProfileService } from "@/apps/owner/screens/live-editor/profile-model";
import { faqWith, questionRows, replacedKey, suggestedQuestions, type Faq } from "@/apps/owner/screens/setup/screens/questions-data";
import { exampleCard, IDEAS, ideaCard, ideaRows, inListOrder, pictureLanguage, serviceRows, withoutStaleReady, wordingBody } from "@/apps/owner/screens/setup/screens/services-data";
import type { ServiceOption } from "@/apps/owner/screens/onboarding/types";
import { isPlainLabel } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { brandFinishSchema } from "@/workers/phase1-foundation/src/onboarding/brand-finish";
import { CARD_SERVICES } from "@/workers/phase1-foundation/src/onboarding/brand-patch";

const page = (patch: Record<string, unknown> = {}) => ({ language: "en", services: [], faqs: [], contact: { phone: "", whatsapp: "" }, contactEntries: [], ...patch }) as unknown as ProfileModel;
const catering: ServiceOption = { id: "catering", en: "Catering for events", ar: "تجهيز المناسبات", source: "detected" } as ServiceOption;
const rowsOf = (model: ProfileModel, off: string[] = [], stash: Record<string, ProfileService> = {}) =>
  serviceRows({ model, options: [catering], stash, off: new Set(off), order: [] });

describe("new setup: services", () => {
  it("ticks what the posts show until the owner unticks it", () => {
    expect(rowsOf(page()).map((row) => [row.id, row.on, row.pending])).toEqual([["svc-catering", true, true]]);
    expect(rowsOf(page(), ["svc-catering"]).map((row) => [row.on, row.pending])).toEqual([[false, false]]);
  });

  it("offers café ideas only to a café, and never one already in the list", () => {
    const listed = rowsOf(page());
    expect(ideaRows(listed, [catering], "restaurant", "en").map((row) => row.id)).toEqual(["svc-booking", "svc-birthdays", "svc-offices"]);
    expect(ideaRows(listed, [catering], "retail", "en")).toEqual([]);
  });

  it("puts the found cards first on the page, as the list shows them", () => {
    const cards = ["svc-birthdays", "svc-catering"].map((id) => ({ id }) as ProfileService);
    expect(inListOrder(cards, new Set(["svc-catering"]), ["svc-catering", "svc-birthdays"]).map((card) => card.id)).toEqual(["svc-catering", "svc-birthdays"]);
  });

  it("pictures a card in the screen's language only once all its words are written in it", () => {
    const card = ideaCard(IDEAS[0]!, "en");
    expect(pictureLanguage(card, "en", "ar")).toBe("ar");
    expect(pictureLanguage({ ...card, points: ["Up to 50 guests"] }, "en", "ar")).toBe("en");
  });

  it("has an example card to picture while nothing is ticked, also where café ideas make no sense", () => {
    expect(exampleCard(ideaRows([], [], "restaurant", "en"), "en").title).toBe("Book a table");
    expect(exampleCard(ideaRows([], [], "retail", "en"), "ar").title).toBe("خدمتك");
  });

  it("asks for words in a request the server accepts, with or without a reading", () => {
    const options = CARD_SERVICES.map((id) => ({ id, en: id, ar: id, source: "detected" }) as ServiceOption);
    const model = page({ businessName: "Bean House", about: { body: 'The "best" flat white\nin <Maadi>' } });
    const read = { templateIds: [], tone: null, contact: null, languageChoice: { primary: "ar" as const, second: "en" as const, set: false }, serviceOptions: options };
    for (const suggestion of [read, null]) {
      const body = brandFinishSchema.parse(wordingBody(model, suggestion, options));
      expect(body.services.ids).toEqual([...CARD_SERVICES]);
      expect(body.language).toEqual({ primary: "en", second: "ar", set: false });
      expect(isPlainLabel((body.about as { custom: { body: string } }).custom.body.replace(/\s+/g, " "))).toBe(true);
    }
  });

  it("writes a ready card in both languages and drops the ready translation of a rewritten word", () => {
    const card = ideaCard(IDEAS[0]!, "en");
    expect(card.title).toBe("Book a table");
    const rewritten = withoutStaleReady({ ...card, title: "Reserve the garden" }, "en") as ProfileService & { i18n: { ar: Record<string, string> } };
    expect(rewritten.i18n.ar.title).toBeUndefined();
    expect(rewritten.i18n.ar.description).toBe(IDEAS[0]!.ar.description);
  });
});

describe("new setup: questions", () => {
  const ask = (model: ProfileModel, seen: string[] = []) => suggestedQuestions(model, new Set(seen), "restaurant");
  const answers = (model: ProfileModel, seen: string[] = []) => Object.fromEntries(ask(model, seen).map((item) => [item.id, item.faq.answer]));
  const rows = (model: ProfileModel, off: string[] = []) => questionRows({ faqs: model.faqs as Faq[], suggested: ask(model, ["wifi"]), stash: {}, off: new Set(off), order: [] });

  it("answers only what the café's page or posts show", () => {
    expect(answers(page())).toMatchObject({ deliver: "", wifi: "", book: "", instapay: "", parking: "" });
    expect(answers(page({ orderModes: ["delivery"], contact: { phone: "", whatsapp: "+201000000000" } }), ["booking", "parking"]))
      .toMatchObject({ deliver: "Yes, we deliver.", book: "Yes, send us a WhatsApp message.", parking: "Yes, there is parking.", "plant-milk": "" });
  });

  it("ticks an answered question by itself, keeps the owner's own, and hides a replaced ready one", () => {
    const own = { question: "Do you allow dogs?", answer: "Yes." };
    const list = rows(page({ faqs: [own] }), [replacedKey("deliver")]);
    expect(list.some((row) => row.key === "deliver")).toBe(false);
    expect(list.filter((row) => row.on).map((row) => [row.key, row.pending])).toEqual([["wifi", true], ["own:do you allow dogs?", false]]);
  });

  it("drops a ready translation once the question was rewritten", () => {
    const wifi = ask(page(), ["wifi"]).find((item) => item.id === "wifi")!;
    const arabic = wifi.faq.i18n!.ar!;
    const saved = faqWith({ question: "Is the Wi-Fi fast?", answer: wifi.faq.answer }, wifi, "en", { question: arabic.question!, answer: arabic.answer! });
    expect(saved.i18n).toEqual({ ar: { answer: arabic.answer } });
  });
});
