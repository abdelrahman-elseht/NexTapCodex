// The steps the Products and offer lessons share. Button names are quoted exactly as the app shows them in each language.
import type { Anchor } from "../anchors";
import type { Step, Topic, Words } from "../types";

export const words = (en: string, ar: string): Words => ({ en, ar });

const menu = { anchor: "nav.menu" as const, say: words("Tap the menu button.", "دوس على زرار القايمة.") };
const wait = words("Wait a moment.", "استنى لحظة.");
export const unseen = words("Guests do not see it yet", "العملاء لسه مش شايفينه");

/** The first step: the side menu, then the screen; done once `appears` is on it. */
const goTo = (anchor: Anchor, appears: Anchor, screen: string, say: Words, title: Words): Step =>
  ({ kind: "see", anchor, appears, opens: screen, via: menu, title, short: title, say });

export const goProducts = (appears: Anchor = "catalog.list") =>
  goTo("nav.catalog", appears, "catalog", words("Tap Products.", "دوس «المنتجات»."), words("Go to Products", "روح للمنتجات"));
export const goPages = () =>
  goTo("nav.pages", "pages.view", "pages", words("Tap Pages.", "دوس «الصفحات»."), words("Go to Pages", "روح للصفحات"));
export const goPlanned = () =>
  goTo("nav.schedules", "schedules.new", "schedules", words("Tap Planned changes.", "دوس «تغييرات مجدولة»."), words("Planned changes", "تغييرات مجدولة"));

export const openProduct: Step = {
  kind: "see", anchor: "catalog.list", appears: "catalog.product.price", screen: "catalog", shot: { ring: "catalog.product.open" },
  title: words("Open the item", "افتح الصنف"), short: words("Open the item", "افتح الصنف"),
  say: words("Tap the item you want.", "دوس على الصنف اللي عايزه."),
};

/** A tap whose result the app cannot report, or several taps: then the owner's own Next. */
export const change = (anchor: Anchor, title: Words, say: Words, next: Words, more: Partial<Step> = {}): Step =>
  ({ kind: "tap", anchor, screen: "catalog", title, short: title, say, next, ...more });

/** A `done` step: what the app is doing while it saves, and what to do when it fails. */
export const done = (anchor: Anchor, screen: string, title: Words, say: Words, more: Partial<Step> = {}): Step => ({
  kind: "done", anchor, screen, title, short: title, say,
  busy: { say: wait, note: unseen, short: words("Saving…", "بيتحفظ…") },
  failed: words("Not saved. Read why, then try again.", "متحفظش. اقرا السبب وحاول تاني."),
  ...more,
});

export const saveProduct = done("catalog.product.save", "catalog", words("Save it", "احفظ"),
  words("Tap Save changes.", "دوس «حفظ التغييرات»."), {
    note: words("Only you will see it", "انت بس اللي هتشوفه"),
    line: words("It is saved for you only. Guests do not see it yet.", "بيتحفظ ليك انت بس. العملاء لسه مش شايفينه."),
  });

/** The one step that reaches guests; the owner may answer "Not yet". */
export const publishProducts = (more: Partial<Step> = {}): Step => done("catalog.publish", "catalog", words("Publish", "انشر"),
  words("Publish now? Tap Publish products.", "تنشر دلوقتي؟ دوس «نشر المنتجات»."), {
    note: words("Only you see it so far", "لسه انت بس اللي شايفه"),
    fine: words("This sends all your saved product changes.", "ده هينشر كل تعديلات المنتجات المحفوظة."),
    line: words("Now guests see it.", "دلوقتي العملاء بيشوفوه."),
    careful: words("This sends all your saved product changes, not only this one.", "ده بينشر كل تعديلات المنتجات المحفوظة، مش التعديل ده بس."),
    busy: { say: wait, note: unseen, short: words("Publishing…", "بيتنشر…") },
    failed: words("Not published. Read why, then try again.", "متنشرش. اقرا السبب وحاول تاني."),
    later: words("When you’re ready, tap Publish products.", "لما تخلص، دوس «نشر المنتجات»."),
    ...more,
  });

export const published: NonNullable<Topic["done"]> = {
  published: { title: words("Guests see it now", "العملاء شايفينه دلوقتي"), plain: words("Guests see it now", "العملاء شايفينه دلوقتي") },
  sent: { title: words("Guests will see it in a moment", "العملاء هيشوفوه بعد لحظة"), plain: words("Guests will see it in a moment", "العملاء هيشوفوه بعد لحظة") },
  saved: { title: words("Saved. Only you see it", "اتحفظ. انت بس اللي شايفه"), plain: words("Saved. Only you see it", "اتحفظ. انت بس اللي شايفه") },
};

/** For a change to something guests may already see, where "they see it now" would not say what. */
export const changed: NonNullable<Topic["done"]> = {
  ...published,
  published: { title: words("Published. Guests see your change", "اتنشر. العملاء بيشوفوا تعديلك"), plain: words("Published. Guests see your change", "اتنشر. العملاء بيشوفوا تعديلك") },
  sent: { title: words("Guests will see your change in a moment", "العملاء هيشوفوا تعديلك بعد لحظة"), plain: words("Guests will see your change in a moment", "العملاء هيشوفوا تعديلك بعد لحظة") },
};

export const noProducts: NonNullable<Topic["missing"]> = {
  when: "catalog.empty", offer: "add-product",
  title: words("You have no products yet", "لسه ما عندكش منتجات"),
  body: words("Add one first, then come back to this.", "ضيف منتج الأول، وبعدين نكمل."),
  action: words("Add a product first", "ضيف منتج الأول"),
};
