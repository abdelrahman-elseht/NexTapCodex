// Menu (Products) topics. Button names are quoted exactly as the app shows them in each language.
import type { Topic } from "../types";
import { goProducts, noProducts, openProduct, publishProducts, saveProduct, step, w } from "./steps";

export const changePrice: Topic = {
  id: "change-price",
  title: w("Change a price", "تغيير سعر"),
  steps: [
    goProducts(),
    { ...openProduct, title: w("Open a product", "افتح منتج"), short: w("Open a product", "افتح منتج"),
      say: w("Tap the product you are repricing.", "دوس على المنتج اللي هتغير سعره.") },
    step("fill", "catalog.product.price", w("Type the new price", "اكتب السعر الجديد"),
      w("Type the new price, then tap Done.", "اكتب السعر الجديد، وبعدين دوس «تم» في الكيبورد."), {
        screen: "catalog", shot: { value: "5.00" }, short: w("New price", "السعر الجديد"),
        careful: w("If you leave the price empty, guests see no price.", "لو سبت السعر فاضي، مفيش سعر هيظهر."),
      }),
    saveProduct,
    publishProducts({
      note: w("Only you see {value} so far", "لسه انت بس شايف {value}"),
      noteNoValue: w("Only you see it so far", "لسه انت بس اللي شايفه"),
      line: w("Now guests see the new price.", "دلوقتي العملاء بيشوفوا السعر الجديد."),
      careful: w("This sends all your saved product changes, not only this price.", "ده بينشر كل تعديلات المنتجات المحفوظة، مش السعر ده بس."),
    }),
  ],
  done: {
    published: { title: w("Guests see {value} now", "العملاء شايفين {value} دلوقتي"), plain: w("Guests see it now", "العملاء شايفينه دلوقتي") },
    sent: { title: w("Guests will see {value} in a few minutes", "العملاء هيشوفوا {value} بعد كام دقيقة"), plain: w("Guests will see it in a few minutes", "العملاء هيشوفوه بعد كام دقيقة") },
    saved: { title: w("Saved. Only you see {value}", "اتحفظ. انت بس شايف {value}"), plain: w("Saved. Only you see it", "اتحفظ. انت بس اللي شايفه") },
  },
  missing: { ...noProducts, body: w("Add one first, then change its price.", "ضيف منتج الأول، وبعدين غير سعره.") },
};
