// Menu (Products) topics. Button names are quoted exactly as the app shows them in each language.
import type { Topic } from "../types";
import { change, changed, done, ending, goProducts, noProducts, onlyYou, publishProducts, saveAfter, step, w } from "./steps";

export const changePrice: Topic = {
  id: "change-price",
  title: w("Change a price", "تغيير سعر"),
  steps: [
    goProducts(),
    step("fill", "catalog.product.price", w("Type the new price", "اكتب السعر الجديد"),
      w("Tap a price, type the new one, then tap Done.", "اضغط على السعر، واكتب الجديد، ثم اضغط «تم» في لوحة المفاتيح."), {
        screen: "catalog", light: "catalog.list", shot: { ring: "catalog.product.price", value: "5.00" }, short: w("New price", "السعر الجديد"),
        careful: w("If you leave the price empty, customers don’t see the item.", "إذا تركت الخانة فارغة فلن يرى العملاء هذا الصنف."),
        // on an item's own page the price is in the window its Edit button opens
        holds: true, via: { anchor: "catalog.product.words", say: w("Tap Edit, then type the new price.", "اضغط «تعديل»، ثم اكتب السعر الجديد.") },
      }),
    saveAfter("catalog.product.price", w("Type a different price first. Save then shows.", "اكتب سعرًا مختلفًا ليظهر زر الحفظ.")),
    publishProducts({
      note: w("Only you see {value} so far", "أنت فقط من يرى {value} الآن"),
      noteNoValue: w("Only you see it so far", "أنت فقط من يراه الآن"),
      line: w("Now customers see the new price.", "الآن يرى العملاء السعر الجديد."),
      careful: w("This sends all your saved product changes, not only this price.", "يُنشر كل ما حفظته من تعديلات المنتجات، وليس هذا السعر فقط."),
    }),
  ],
  done: {
    published: { title: w("Customers see {value} now", "يرى العملاء {value} الآن"), plain: w("Customers see it now", "يراه العملاء الآن") },
    sent: { title: w("Customers will see {value} in a few minutes", "سيرى العملاء {value} بعد دقائق"), plain: w("Customers will see it in a few minutes", "سيراه العملاء بعد دقائق") },
    saved: { title: w("Saved. Only you see {value}", "تم الحفظ. أنت فقط من يرى {value}"), plain: w("Saved. Only you see it", "تم الحفظ. أنت فقط من يراه") },
  },
  missing: { ...noProducts, body: w("Add one first, then change its price.", "أضف منتجًا أولًا، ثم غيّر سعره.") },
};

export const productOffer: Topic = {
  id: "product-offer", title: w("Put one item on offer", "عمل عرض على صنف"),
  done: { ...changed, later: ending(w("Offer saved", "تم حفظ العرض")) },
  missing: [{ ...noProducts, body: w("Add one first, then make its offer.", "أضف منتجًا أولًا، ثم اعمل عرضه.") }, {
    when: "catalog.offer.shared", title: w("This offer is shared", "هذا العرض مشترك"),
    body: w("It holds more than this item. Change it on Your page, in Top picks and offers.", "فيه أكثر من هذا الصنف. غيّره من «صفحتك»، في «الأكثر طلبًا والعروض»."),
  }],
  steps: [
    goProducts(),
    step("see", "catalog.product.offer", w("Tap Offer", "اضغط «العرض»"), w("Tap Offer under an item.", "اضغط «العرض» تحت أي صنف."),
      { screen: "catalog", light: "catalog.list", shot: { ring: "catalog.product.offer" }, appears: "catalog.offer" }),
    change("catalog.offer", w("Choose the offer", "اختر العرض"),
      w("Tap % off, or New price.", "اضغط «خصم %» أو «سعر جديد»."),
      w("Type the number. Set the start and end if you like. Then tap Next.", "اكتب الرقم، وحدد البداية والنهاية إن شئت. ثم اضغط «التالي»."),
      { line: w("With no start it begins now, and ends 7 days later.", "دون تحديد بداية يبدأ الآن، وينتهي بعد 7 أيام.") }),
    done("catalog.offer.save", "catalog", w("Save the offer", "احفظ العرض"), w("Tap Save offer.", "اضغط «احفظ العرض»."), {
      ...onlyYou,
      line: w("An offer that starts now reaches customers with Publish. A later one starts by itself.", "العرض الذي يبدأ الآن يصل للعملاء بالنشر، والمؤجل يبدأ وحده."),
    }),
    publishProducts({
      holds: true,
      // A later start leaves nothing to publish.
      via: { anchor: "catalog.product.offer", say: w("It starts later by itself. Tap “Not yet” below.", "سيبدأ لاحقًا وحده. اضغط «ليس بعد» بالأسفل.") },
      later: w("Starting now? Tap Publish changes on Products.", "إذا كان يبدأ الآن، اضغط «نشر التغييرات» في «المنتجات»."),
    }),
  ],
};

export const readyTime: Topic = {
  id: "ready-time", title: w("Set how long an item takes", "تحديد وقت تحضير صنف"), done: changed,
  missing: { ...noProducts, body: w("Add one first, then set its time.", "أضف منتجًا أولًا، ثم حدد وقته.") },
  steps: [
    goProducts(),
    step("see", "catalog.product.ready", w("Tap Ready in", "اضغط «جاهز خلال»"), w("Tap Ready in, under an item.", "اضغط «جاهز خلال» تحت أي صنف."),
      { screen: "catalog", light: "catalog.list", shot: { ring: "catalog.product.ready" }, appears: "catalog.product.ready.input" }),
    step("fill", "catalog.product.ready.input", w("Type the minutes", "اكتب الدقائق"), w("Type the minutes, then tap Done.", "اكتب عدد الدقائق، ثم اضغط «تم» في لوحة المفاتيح."),
      // The box closes as it is left, so the step holds; left empty, Ready in brings it back.
      { screen: "catalog", holds: true, via: { anchor: "catalog.product.ready", say: w("Tap Ready in again.", "اضغط «جاهز خلال» مرة أخرى.") },
        shot: { value: "15" }, short: w("Minutes", "الدقائق") }),
    saveAfter("catalog.product.ready", w("Type a different time first. Save then shows.", "اكتب وقتًا مختلفًا ليظهر زر الحفظ.")),
    publishProducts(),
  ],
};
