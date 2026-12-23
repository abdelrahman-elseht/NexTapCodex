// Menu (Products) topics. Button names are quoted exactly as the app shows them in each language.
import type { Topic } from "../types";

export const changePrice: Topic = {
  id: "change-price",
  title: { en: "Change a price", ar: "تغيير سعر" },
  steps: [
    {
      kind: "see", anchor: "nav.catalog", appears: "catalog.list", opens: "catalog",
      via: { anchor: "nav.menu", say: { en: "Tap the menu button.", ar: "دوس على زرار القايمة." } },
      title: { en: "Go to Products", ar: "روح للمنتجات" }, short: { en: "Go to Products", ar: "روح للمنتجات" },
      say: { en: "Tap Products.", ar: "دوس «المنتجات»." },
    },
    {
      kind: "see", anchor: "catalog.list", appears: "catalog.product.price", screen: "catalog", shot: { ring: "catalog.product.open" },
      title: { en: "Open a product", ar: "افتح منتج" }, short: { en: "Open a product", ar: "افتح منتج" },
      say: { en: "Tap the product you are repricing.", ar: "دوس على المنتج اللي هتغير سعره." },
    },
    {
      kind: "fill", anchor: "catalog.product.price", screen: "catalog", shot: { value: "5.00" },
      title: { en: "Type the new price", ar: "اكتب السعر الجديد" }, short: { en: "New price", ar: "السعر الجديد" },
      say: { en: "Type the new price, then tap Done.", ar: "اكتب السعر الجديد، وبعدين دوس «تم» في الكيبورد." },
      careful: { en: "If you leave the price empty, guests see no price.", ar: "لو سبت السعر فاضي، مفيش سعر هيظهر." },
    },
    {
      kind: "done", anchor: "catalog.product.save", screen: "catalog",
      title: { en: "Save it: only you see it", ar: "احفظه: انت بس اللي شايفه" }, short: { en: "Save it", ar: "احفظ" },
      say: { en: "Tap Save changes.", ar: "دوس «حفظ التغييرات»." },
      note: { en: "Only you will see it", ar: "انت بس اللي هتشوفه" },
      line: { en: "It is saved for you only. Guests do not see it yet.", ar: "بيتحفظ ليك انت بس. العملاء لسه مش شايفينه." },
      busy: { say: { en: "Wait a moment.", ar: "استنى لحظة." }, note: { en: "Guests do not see it yet", ar: "العملاء لسه مش شايفينه" }, short: { en: "Saving…", ar: "بيتحفظ…" } },
      failed: { en: "Not saved. Read why, then try again.", ar: "متحفظش. اقرا السبب وحاول تاني." },
    },
    {
      kind: "done", anchor: "catalog.publish", screen: "catalog",
      title: { en: "Publish: guests see it", ar: "انشر: العملاء يشوفوه" }, short: { en: "Publish", ar: "انشر" },
      say: { en: "Publish now? Tap Publish products.", ar: "تنشر دلوقتي؟ دوس «نشر المنتجات»." },
      note: { en: "Only you see {value} so far", ar: "لسه انت بس شايف {value}" },
      noteNoValue: { en: "Only you see it so far", ar: "لسه انت بس اللي شايفه" },
      fine: { en: "This sends all your saved product changes.", ar: "ده هينشر كل تعديلات المنتجات المحفوظة." },
      line: { en: "Now guests see the new price.", ar: "دلوقتي العملاء بيشوفوا السعر الجديد." },
      careful: { en: "This sends all your saved product changes, not only this price.", ar: "ده بينشر كل تعديلات المنتجات المحفوظة، مش السعر ده بس." },
      busy: { say: { en: "Wait a moment.", ar: "استنى لحظة." }, note: { en: "Guests do not see it yet", ar: "العملاء لسه مش شايفينه" }, short: { en: "Publishing…", ar: "بيتنشر…" } },
      failed: { en: "Not published. Read why, then try again.", ar: "متنشرش. اقرا السبب وحاول تاني." },
      later: { en: "When you’re ready, tap Publish products.", ar: "لما تخلص، دوس «نشر المنتجات»." },
    },
  ],
  done: {
    published: { title: { en: "Guests see {value} now", ar: "العملاء شايفين {value} دلوقتي" }, plain: { en: "Guests see it now", ar: "العملاء شايفينه دلوقتي" } },
    sent: { title: { en: "Guests will see {value} in a moment", ar: "العملاء هيشوفوا {value} بعد لحظة" }, plain: { en: "Guests will see it in a moment", ar: "العملاء هيشوفوه بعد لحظة" } },
    saved: { title: { en: "Saved. Only you see {value}", ar: "اتحفظ. انت بس شايف {value}" }, plain: { en: "Saved. Only you see it", ar: "اتحفظ. انت بس اللي شايفه" } },
  },
  missing: {
    when: "catalog.empty", offer: "add-product",
    title: { en: "You have no products yet", ar: "لسه ما عندكش منتجات" },
    body: { en: "Add one first, then change its price.", ar: "ضيف منتج الأول، وبعدين غير سعره." },
    action: { en: "Add a product first", ar: "ضيف منتج الأول" },
  },
};
