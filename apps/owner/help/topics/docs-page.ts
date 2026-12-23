// The guest page (Pages): changing it, order types, charges and button messages. Button names are quoted as the app shows them.
import type { HelpDoc } from "../types";
import { CART } from "./needs";

const openPages = { shot: { screen: "overview", ring: "nav.pages" } as const, title: { en: "Open Pages", ar: "افتح «الصفحات»" } };
const publish = {
  shot: { screen: "pages", ring: "pages.publish" } as const,
  title: { en: "Tap Done, then Publish", ar: "دوس «تم»، وبعدين «نشر»" },
  line: { en: "Guests see the change after publishing.", ar: "العملاء بيشوفوا التغيير بعد النشر." },
};

export const pageDocs: HelpDoc[] = [
  {
    id: "edit", screen: "pages", related: "old-page",
    title: { en: "Change something on your page", ar: "تغيير حاجة في صفحتك" },
    job: { en: "change something on my page", ar: "أغيّر حاجة في صفحتي" },
    words: { en: "edit page text photo cover logo opening hours offer discount menu publish design", ar: "تعديل الصفحة صورة غلاف لوجو مواعيد ساعات العمل عرض خصم المنيو نشر" },
    steps: [
      { ...openPages, line: { en: "Your page looks as guests see it.", ar: "هتلاقي صفحتك زي ما العملاء بيشوفوها." } },
      {
        title: { en: "Tap the thing you want to change", ar: "دوس على الحاجة اللي عايز تغيرها" },
        tips: [{ en: "A new offer starts now and ends after 7 days. For other dates, set Starts and Ends on a product's offer, or use Planned changes.", ar: "العرض الجديد بيبدأ دلوقتي ويخلص بعد ٧ أيام. لو عايز مواعيد تانية، حدد «يبدأ» و«ينتهي» في عرض المنتج، أو استخدم «تغييرات مجدولة».", need: { feature: "offers" } }],
      },
      { shot: { screen: "pages", ring: "pages.publish" }, title: { en: "Tap Publish", ar: "دوس «نشر»" }, line: { en: "Guests see the change after publishing.", ar: "العملاء بيشوفوا التغيير بعد النشر." } },
    ],
  },
  {
    id: "order-types", screen: "pages", need: CART,
    title: { en: "Choose how guests get their order", ar: "اختيار طريقة استلام الطلب" },
    words: { en: "delivery pickup takeaway on site dine in table order type", ar: "توصيل دليفري استلام تيك اواي في المكان صالة طاولة نوع الطلب" },
    steps: [
      openPages,
      { title: { en: "Tap the cart icon at the bottom of your page", ar: "دوس على علامة السلة تحت في صفحتك" } },
      { title: { en: "Tap the box where guests choose how to get their order", ar: "دوس على المربع اللي العميل بيختار منه طريقة الاستلام" } },
      {
        title: { en: "Turn on On-site, Delivery or Pickup", ar: "شغّل «في المكان» أو «توصيل» أو «استلام»" },
        careful: [{ en: "Keep at least one order type on.", ar: "لازم نوع طلب واحد على الأقل يفضل شغال." }],
        tips: [{ en: "Some business types offer only some order types.", ar: "بعض أنواع النشاط فيها بعض أنواع الطلب بس." }],
      },
      publish,
    ],
  },
  {
    id: "order-charges", screen: "pages", need: CART,
    title: { en: "Currency, tax, service and delivery fee", ar: "العملة والضريبة والخدمة والتوصيل" },
    words: { en: "currency tax vat service charge delivery fee money offers checkout free delivery discount", ar: "عملة جنيه ضريبة قيمة مضافة خدمة رسوم التوصيل دليفري فلوس عروض خصم" },
    steps: [
      openPages,
      { title: { en: "Tap the cart icon, then the totals box", ar: "دوس على السلة، وبعدين مربع الإجمالي" } },
      {
        title: { en: "Pick your currency", ar: "اختار العملة" },
        line: { en: "It is used for every price on your page.", ar: "بتتحط على كل الأسعار في صفحتك." },
        careful: [{ en: "Changing the currency does not change your numbers: 100 stays 100. Check your prices after you change it.", ar: "تغيير العملة مش بيغير الأرقام: ١٠٠ بتفضل ١٠٠. راجع أسعارك بعدها." }],
      },
      {
        title: { en: "Type the tax and pick the order types it applies to", ar: "اكتب الضريبة واختار أنواع الطلب اللي تتحسب عليها" },
        tips: [{ en: "Leave a box empty if you don't charge it.", ar: "سيب الخانة فاضية لو مش بتاخدها." }],
      },
      { title: { en: "Type the on-site service as a percent or as an amount", ar: "اكتب خدمة المكان كنسبة أو مبلغ" } },
      { need: { setting: "delivery" }, title: { en: "Type the delivery fee", ar: "اكتب رسوم التوصيل" } },
      {
        ...publish,
        tips: [
          { en: "The window shows the total of a 100 order for each order type, so you can check it before you publish.", ar: "الشباك بيعرض إجمالي طلب بـ ١٠٠ لكل نوع طلب، عشان تراجعه قبل النشر." },
          { en: "Under the charges, Offers at checkout adds offers such as free delivery or a percent off above a minimum order.", ar: "تحت الرسوم، «عروض الطلب» بتضيف عروض زي التوصيل المجاني أو خصم فوق حد أدنى للطلب." },
        ],
      },
    ],
  },
  {
    id: "whatsapp-messages", screen: "pages", need: CART,
    title: { en: "Change the button messages", ar: "تغيير رسائل الأزرار" },
    words: { en: "whatsapp message text order button book now booking reserve call link", ar: "واتساب رسالة الطلب زر احجز حجز اتصال لينك كلام" },
    steps: [
      openPages,
      { shot: { screen: "pages", ring: "pages.view" }, title: { en: "Tap Customer view and add any item to the cart", ar: "دوس «عرض العميل» وضيف أي صنف للسلة" } },
      { title: { en: "Tap Edit, tap the cart icon, then the button that sends the order", ar: "دوس «تعديل»، وبعدين السلة، وبعدين الزرار اللي بيبعت الطلب" } },
      {
        title: { en: "In Button messages, type your own words", ar: "في «رسائل الأزرار»، اكتب كلامك" },
        line: { en: "Leave a box empty to keep the words shown in it.", ar: "سيب الخانة فاضية عشان الكلام اللي ظاهر فيها يفضل." },
        careful: [{ en: "The messages are written in your page's language. Guests see them before they press send.", ar: "الرسايل بتتكتب بلغة صفحتك. العميل بيشوفها قبل ما يبعت." }],
        tips: [
          { en: "Under Book now on services, choose where the Book now button sends guests: WhatsApp, a call, SMS, email or a booking link. Each service can change this in its own card.", ar: "تحت «زر الحجز في الخدمات»، اختار زرار الحجز يودي العميل فين: واتساب أو مكالمة أو رسالة أو إيميل أو لينك حجز. وكل خدمة تقدر تغيره من الكارت بتاعها." },
          { en: "In the Book now message, tap a word under the box to add your business name or the service the guest picked.", ar: "في رسالة الحجز، دوس على كلمة تحت الخانة عشان تضيف اسم نشاطك أو الخدمة اللي العميل اختارها." },
        ],
      },
      publish,
    ],
  },
];
