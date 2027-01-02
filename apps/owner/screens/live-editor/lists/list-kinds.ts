// Owns what differs between the four lists (services, reviews, locations, questions): their words, the part of the guest
// page each one is, the line under each row, and the words the picture stands in with while a new card is still empty.
// Excludes saving (use-list.ts), drawing the screen (list-screen.tsx) and the card's fields (../editors/).
import { pick, type Locale } from "../copy";
import { cardPriceAmount, currencyLabel, pageCurrency } from "../editors/currency";
import { listKeyFor } from "../model-updates";
import { PAGE_PARTS } from "../picture/page-parts";
import type { PictureCut } from "../picture/picture-html";
import type { ProfileBranch, ProfileFaq, ProfileImage, ProfileModel, ProfileReview, ProfileService } from "../profile-model";

export const LIST_VIEWS = ["services", "reviews", "branches", "faq"] as const;
export type ListView = (typeof LIST_VIEWS)[number];
export const isListView = (value: string): value is ListView => (LIST_VIEWS as readonly string[]).includes(value);

export type Item = ProfileService | ProfileReview | ProfileBranch | ProfileFaq;

export const itemsOf = (model: ProfileModel, section: ListView): Item[] => model[listKeyFor(section)!] as Item[];
export const withItems = (model: ProfileModel, section: ListView, items: Item[]): ProfileModel => ({ ...model, [listKeyFor(section)!]: items });

type Pair = [en: string, ar: string];
type Words = { title: Pair; card: Pair; add: Pair; picture: Pair };

export const LIST_WORDS: Record<ListView, Words> = {
  services: { title: ["Services", "الخدمات"], card: ["Services", "الخدمات"], add: ["Add a service", "إضافة خدمة"], picture: ["Your services", "خدماتك"] },
  reviews: { title: ["Reviews", "التقييمات"], card: ["Review", "تقييم"], add: ["Add a review", "إضافة تقييم"], picture: ["Your reviews", "تقييمات عملائك"] },
  branches: { title: ["Locations", "الفروع"], card: ["Location", "الفرع"], add: ["Add a location", "إضافة فرع"], picture: ["Your locations", "فروعك"] },
  faq: { title: ["Questions", "الأسئلة"], card: ["Question", "السؤال"], add: ["Add a question", "إضافة سؤال"], picture: ["Your questions", "أسئلتك"] },
};

export const LIST_CUTS: Record<ListView, PictureCut> = {
  services: { target: PAGE_PARTS.services, head: false },
  reviews: { target: PAGE_PARTS.reviews, head: false },
  branches: { target: PAGE_PARTS.branches, head: false },
  faq: { target: PAGE_PARTS.faq, head: false },
};

/** A row's picture (or the mark standing for it), its name and one line. */
export type Row = { image: ProfileImage | null; mark: string; title: string; line: string };

const hasImage = (image: ProfileImage | undefined) => Boolean(image && (image.src || image.mediaAssetId));

/** "60 EGP" from the stored "60.00 EGP"; anything else as it is written. */
function shortPrice(price: string | undefined, model: ProfileModel, locale: Locale): string {
  if (!price) return "";
  const amount = cardPriceAmount(price);
  return amount === price ? price : `${amount.replace(/\.00$/, "")} ${currencyLabel(pageCurrency(model), locale)}`;
}

export function rowOf(model: ProfileModel, section: ListView, item: Item, locale: Locale): Row {
  switch (section) {
    case "services": {
      const service = item as ProfileService;
      return { image: hasImage(service.image) ? service.image : null, mark: "", title: service.title, line: [shortPrice(service.price, model, locale), service.description].filter(Boolean).join(" · ") };
    }
    case "reviews": {
      const review = item as ProfileReview;
      return { image: null, mark: `${Math.min(5, Math.max(1, Math.round(Number(review.rating) || 5)))}★`, title: review.author, line: review.quote ? `“${review.quote}”` : "" };
    }
    case "branches": {
      const branch = item as ProfileBranch;
      // A location with no photo of its own shows the cover on the page, so its row does too.
      const image = hasImage(branch.image) ? branch.image! : model.cover;
      return { image: hasImage(image) ? image : null, mark: "", title: branch.name, line: branch.address };
    }
    case "faq": {
      const faq = item as ProfileFaq;
      return { image: null, mark: "?", title: faq.question, line: faq.answer };
    }
  }
}

/** The card as the picture draws it: an empty name (or quote, or question) would draw nothing to look at. */
export function standIn(section: ListView, item: Item, language: "en" | "ar"): Item {
  const or = (value: string, en: string, ar: string) => (value.trim() ? value : pick(language, en, ar));
  switch (section) {
    case "services": { const s = item as ProfileService; return { ...s, title: or(s.title, "Name", "الاسم") }; }
    case "reviews": { const r = item as ProfileReview; return { ...r, quote: or(r.quote, "What the customer said", "ما قاله العميل"), author: or(r.author, "Customer name", "اسم العميل") }; }
    case "branches": { const b = item as ProfileBranch; return { ...b, name: or(b.name, "Name", "الاسم") }; }
    case "faq": { const f = item as ProfileFaq; return { ...f, question: or(f.question, "Question", "السؤال"), answer: or(f.answer, "Answer", "الجواب") }; }
  }
}
