// Menu (Products) topics. Button names are quoted exactly as the app shows them in each language.
import type { Lack, Topic } from "../types";
import { change, changed, done, goProducts, noProducts, onlyYou, publishProducts, saveProduct, step, w } from "./steps";

export const changePrice: Topic = {
  id: "change-price",
  title: w("Change a price", "تغيير سعر"),
  steps: [
    goProducts(),
    step("fill", "catalog.product.price", w("Type the new price", "اكتب السعر الجديد"),
      w("Tap the price of the product, type the new one, then tap Done.", "دوس على سعر المنتج، اكتب الجديد، وبعدين دوس «تم» في الكيبورد."), {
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

export const productOffer: Topic = {
  id: "product-offer", title: w("Put one item on offer", "عمل عرض على صنف"), done: changed,
  missing: [{ ...(noProducts as Lack), body: w("Add one first, then make its offer.", "ضيف منتج الأول، وبعدين اعمل عرضه.") }, {
    when: "catalog.offer.shared", title: w("This offer is shared", "العرض ده مشترك"),
    body: w("It holds more than this one item. Close this, and change it on Your page, in Offers.", "فيه أكتر من الصنف ده. اقفل الشباك، وغيّره من «صفحتك»، في «العروض»."),
  }],
  steps: [
    goProducts(),
    step("see", "catalog.product.offer", w("Tap Offer", "دوس «العرض»"), w("Tap Offer under the item.", "دوس «العرض» تحت الصنف."),
      { screen: "catalog", appears: "catalog.offer" }),
    change("catalog.offer", w("Choose the offer", "اختار العرض"),
      w("Tap % off, or New price.", "دوس «خصم %» أو «سعر جديد»."),
      w("Type the number. Set the start and end if you like. Then tap Next.", "اكتب الرقم. وحدد البداية والنهاية لو حبيت. وبعدين دوس «التالي»."),
      { line: w("With no start it begins now, and ends 7 days later.", "من غير بداية بيبدأ دلوقتي، وبينتهي بعد 7 أيام.") }),
    done("catalog.offer.save", "catalog", w("Save the offer", "احفظ العرض"), w("Tap Save offer.", "دوس «احفظ العرض»."), {
      ...onlyYou,
      line: w("An offer that starts now reaches guests with the next Publish. A later one starts by itself.", "العرض اللي بيبدأ دلوقتي بيوصل للعملاء مع النشر الجاي. واللي بعدين بيبدأ لوحده."),
      fine: w("Starting now? Tap Publish changes after this.", "بيبدأ دلوقتي؟ دوس «نشر التغييرات» بعد كده."),
    }),
  ],
};

export const readyTime: Topic = {
  id: "ready-time", title: w("Set how long an item takes", "تحديد وقت تحضير صنف"), done: changed,
  missing: { ...noProducts, body: w("Add one first, then set its time.", "ضيف منتج الأول، وبعدين حدد وقته.") },
  steps: [
    goProducts(),
    step("see", "catalog.product.ready", w("Tap Ready in", "دوس «جاهز خلال»"), w("Tap Ready in, under the item.", "دوس «جاهز خلال» تحت الصنف."),
      { screen: "catalog", appears: "catalog.product.ready.input" }),
    step("fill", "catalog.product.ready.input", w("Type the minutes", "اكتب الدقايق"), w("Type the minutes, then tap Done.", "اكتب الدقايق، وبعدين دوس «تم» في الكيبورد."),
      { screen: "catalog", shot: { value: "15" }, short: w("Minutes", "الدقايق") }),
    saveProduct, publishProducts(),
  ],
};
