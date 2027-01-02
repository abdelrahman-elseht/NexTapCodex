// The page tours of the cashier phone, opened by the "?" in its header (screens/counter/header.tsx). Look only: nothing on
// the page can be tapped. Apart from the owner's tours (tours.ts), whose offer loads that file alone. Markers only on the
// page around an open order, never inside it.
import type { Anchor } from "../anchors";
import type { Step, Topic, Words } from "../types";
import { step, w } from "./steps";

const part = (anchor: Anchor, name: Words, say: Words): Step => step("read", anchor, name, say);
/** `screen`: `counter-<page of the bottom bar>` (cashier-work.tsx), so another page ends the tour. */
const tour = (screen: string, title: Words, parts: Step[]): Topic =>
  ({ id: `tour-${screen}`, tour: true, counter: true, title, steps: parts.map((one) => ({ ...one, screen })) });

export const counterTours: readonly Topic[] = [
  tour("counter-orders", w("Orders", "الطلبات"), [
    part("tour.counter.tabs", w("The tabs", "التبويبات"), w("Orders go from New to Making to Ready. Later holds booked ones.", "ينتقل الطلب من «جديد» إلى «قيد التحضير» ثم «جاهز». و«لاحقًا» للمحجوز.")),
    // one of these three is on screen: the list, New with nothing in it, or another tab (or no alerts) with nothing in it
    part("tour.counter.list", w("Orders in this tab", "طلبات هذا التبويب"), w("These are the orders in this tab. Tap one to open it.", "هذه طلبات هذا التبويب. اضغط على أي طلب لفتحه.")),
    part("tour.counter.empty-new", w("New orders", "الطلبات الجديدة"), w("New orders come here by themselves. You do not need to refresh.", "تصل الطلبات الجديدة إلى هنا وحدها، دون تحديث الصفحة.")),
    part("tour.counter.empty", w("Nothing here yet", "لا شيء هنا بعد"), w("No orders here now. This line says what will show here.", "لا توجد طلبات هنا الآن. يوضح هذا السطر ما سيظهر هنا.")),
    part("tour.counter.scan", w("Scan order", "مسح طلب"), w("Customer's order did not arrive? Scan the code on their phone.", "لم يصل طلب العميل؟ امسح الرمز الظاهر على هاتفه.")),
    part("tour.counter.ring", w("The ring", "الرنين"), w("Says if this phone will ring for orders. Tap for its settings.", "يوضح هل سيرن هذا الهاتف للطلبات. اضغط لفتح الإعدادات.")),
    part("counter.nav-stamps", w("Stamps", "الأختام"), w("Customers' stamps and free items are here.", "هنا أختام العملاء وهداياهم.")),
    part("counter.nav-more", w("More", "المزيد"), w("Stop orders, mark items sold out, or change the cashier.", "أوقف الطلبات، أو حدد ما نفد، أو غيّر الكاشير.")),
    part("tour.counter.help", w("Show me this page", "اعرض لي هذه الصفحة"), w("Tap this any time to see this page explained again.", "اضغط هنا في أي وقت لمشاهدة شرح هذه الصفحة مرة أخرى.")),
  ]),
];
