// Fixed UI copy of the bound site page in Arabic, keyed by the English prototype text. One dictionary feeds the server markup
// (the bands, the top, the footer, and the static overlay markup) and the browser scripts (site data field "copy").
// English pages use the prototype text unchanged. The owner's renamed titles and buttons (profile-view `labels`,
// domain/profile-labels.ts) come in as overrides keyed the same way and win over both. Owns the dictionary and the lookup
// only. Excludes the business's other text (view model and catalog values), and the scripts that read the dictionary
// (public/profile-assets/site/catalog-data.js).
import { labelCopy } from "../../domain/profile-labels";

export type SiteCopyLanguage = "en" | "ar";

/** English prototype text to Arabic. "{name}" placeholders are filled by the caller. */
export const SITE_COPY_AR: Readonly<Record<string, string>> = {
  "Pickup date & time": "وقت الاستلام",
  "Find your next favorite.": "اعثر على مفضلتك القادمة.",
  "Search coffee, pastries, and more": "ابحث عن القهوة والمعجنات والمزيد",
  "Search": "بحث",
  "Filters": "التصفية",
  "Suggestions": "اقتراحات",
  "Offers worth a pause": "عروض تستحق التوقف",
  "Browse categories": "تصفح الفئات",
  "Uncategorised (hidden from customers)": "غير مصنفة (مخفية عن العملاء)",
  "Categories": "الفئات",
  "Category": "فئة",
  "Recent": "بحث سابق",
  "Sort by": "ترتيب حسب",
  "Price": "السعر",
  "Tags": "الوسوم",
  "Clear": "مسح",
  "Recommended": "المقترح",
  "Lowest price": "الأقل سعرًا",
  "Highest price": "الأعلى سعرًا",
  "Any price": "أي سعر",
  "Up to {price}": "حتى {price}",
  "Show {count} items": "عرض {count} من المنتجات",
  "Close": "إغلاق",
  "Photo": "صورة",
  "Pull down to refresh": "اسحب لأسفل للتحديث",
  "Release to refresh": "اترك للتحديث",
  "Release to cancel": "اترك للإلغاء",
  "Refreshing…": "جارٍ التحديث…",
  "Show the logo larger": "عرض الشعار بحجم أكبر",
  "Logo": "الشعار",
  "Milk": "الحليب",
  "Temperature": "الحرارة",
  "Decrease quantity": "تقليل الكمية",
  "Quantity": "الكمية",
  "Increase quantity": "زيادة الكمية",
  "Choose up to {max}": "اختر حتى {max}",
  "Required": "مطلوب",
  "Optional": "اختياري",
  "Sold out": "نفد",
  "Includes": "يشمل",
  "Size chart": "جدول المقاسات",
  "Size": "المقاس",
  "Add to cart": "أضف إلى السلة",
  "Pick your options": "اختر الخيارات",
  "Edit": "تعديل",
  "Remove": "إزالة",
  "Delete": "حذف",
  "From": "من",
  "you": "أنت",
  "A friend": "صديق",
  "Save": "حفظ",
  "Choose 1": "اختر 1",
  "Added {count} to cart": "تمت إضافة {count} إلى السلة",
  "Add another": "أضف واحدًا آخر",
  "In your cart. Change the choices to add another kind.": "أُضيف إلى سلتك. غيّر الاختيارات لإضافة نوع آخر.",
  ", ": "، ",
  "You save {amount}": "وفّرت {amount}",
  "{pct}% OFF": "خصم {pct}%",
  "e.g. 1": "مثال: 1",
  "instagram.com/yourname": "instagram.com/اسمك",
  "Update item": "تحديث الصنف",
  "Max 99 per item": "الحد الأقصى ٩٩ لكل صنف",
  // shown by menu-refresh.js when the open page took the owner's newer prices or sold-out marks
  "Menu updated": "تم تحديث القائمة",
  "An order can have up to 40 different items. Remove some and send them as a second order.": "يمكن أن يضم الطلب حتى ٤٠ صنفًا مختلفًا. احذف بعضها وأرسلها في طلب ثانٍ.",
  "Prices or items changed. New total {t}. Check your order and tap Confirm again.": "تغيّرت الأسعار أو الأصناف. الإجمالي الجديد {t}. راجع طلبك ثم اضغط تأكيد مرة أخرى.",
  "No items in {category} yet.": "لا توجد عناصر في {category} حتى الآن.",
  "No items yet.": "لا توجد عناصر حتى الآن.",
  "Vodafone Cash": "فودافون كاش",
  "Enter the amount in EGP, then check the number before you send.": "أدخل المبلغ بالجنيه المصري، ثم تحقق من الرقم قبل الإرسال.",
  "Amount (EGP)": "المبلغ (جنيه)",
  "Full code": "الكود كاملًا",
  "This code sends whole pounds: {n} EGP": "هذا الكود يرسل جنيهات كاملة: {n} ج.م",
  "Open dialer": "فتح لوحة الاتصال",
  "Copy full code": "نسخ الكود كاملًا",
  "NexTap never asks for a PIN or OTP and does not confirm payments.": "لا تطلب NexTap رمز PIN أو OTP ولا تؤكد المدفوعات.",
  "Wi-Fi access": "الوصول إلى الواي فاي",
  "Fill in your details to get the Wi-Fi.": "أدخل بياناتك للحصول على الواي فاي.",
  "Get Wi-Fi": "احصل على الواي فاي",
  "Connect to Wi-Fi": "الاتصال بالواي فاي",
  "Scan the code, or copy the details below.": "امسح الرمز، أو انسخ التفاصيل أدناه.",
  "Network name": "اسم الشبكة",
  "Password": "كلمة المرور",
  "Copy name": "نسخ الاسم",
  "Copy password": "نسخ كلمة المرور",
  "Wi-Fi QR code": "رمز QR للواي فاي",
  "Wi-Fi network QR code": "رمز QR لشبكة الواي فاي",
  "Review your items": "راجع طلبك",
  "Cart": "السلة",
  "Special instructions": "تعليمات خاصة",
  "(optional)": "(اختياري)",
  "Order summary": "ملخص الطلب",
  "Main": "التنقل الرئيسي",
  "Home": "الرئيسية",
  "Catalog": "القائمة",
  "Profile": "الملف الشخصي",
  "{name} profile": "الملف الشخصي لـ{name}",
  "Share profile": "مشاركة الملف",
  "Save contact": "حفظ جهة الاتصال",
  "Get directions": "الحصول على الاتجاهات",
  "Link copied": "تم نسخ الرابط",
  "Powered by": "مدعوم من",
  "Add to contacts": "إضافة إلى جهات الاتصال",
  "Today's update": "تحديث اليوم",
  "Add {name} to contacts": "إضافة {name} إلى جهات الاتصال",
  "CALL": "اتصل",
  "WHATSAPP": "واتساب",
  "DIRECTIONS": "الاتجاهات",
  "REVIEWS": "التقييمات",
  "WI-FI": "واي فاي",
  "Call": "اتصال",
  "WhatsApp": "واتساب",
  "Directions": "الاتجاهات",
  "Reviews": "التقييمات",
  "Wi-Fi": "واي فاي",
  "Services": "الخدمات",
  "Show details: {name}": "عرض التفاصيل: {name}",
  "Book now": "احجز الآن",
  "From {price}": "من {price}",
  "Top picks": "اختيارات مميزة",
  "Gallery": "معرض الصور",
  "Social links": "روابط التواصل",
  "Opening hours": "ساعات العمل",
  "Locations": "الفروع",
  "FAQs": "الأسئلة الشائعة",
  "Payment options": "طرق الدفع",
  "SEE MORE": "عرض المزيد",
  "SEE LESS": "عرض أقل",
  "All": "الكل",
  "{count} AVAILABLE": "{count} متاح",
  "GET OFFER": "احصل على العرض",
  "Recommended in {category}": "موصى به في {category}",
  "Recommended in": "موصى به في",
  "this category": "هذه الفئة",
  "Nothing matches your search.": "لا توجد نتائج تطابق بحثك.",
  "Add {name}": "أضف {name}",
  "Added {qty} to cart": "تمت إضافة {qty} إلى السلة",
  "Copied": "تم النسخ",
  "Your name": "اسمك",
  "Your details go to {name}. NexTap deletes them within 7 days.": "تصل بياناتك إلى {name}، وتحذفها NexTap خلال 7 أيام.",
  "We could not submit the form. Your entries are still here; please try again.": "تعذر إرسال النموذج. بياناتك ما زالت هنا، فحاول مرة أخرى.",
  "Your cart is empty": "سلتك فارغة",
  "Add something from the menu and it will show up here.": "أضف شيئًا من القائمة وسيظهر هنا.",
  "Browse the menu": "تصفح القائمة",
  "How would you like to receive your order?": "كيف تود استلام طلبك؟",
  "How to receive your order": "طريقة استلام طلبك",
  "Add a note for your order...": "أضف ملاحظة لطلبك...",
  "Order Summary": "ملخص الطلب",
  "Taxes": "الضرائب",
  "Service fees": "رسوم الخدمة",
  "Delivery Fees": "رسوم التوصيل",
  "Add {m} more for free delivery": "أضف {m} للحصول على توصيل مجاني",
  "Subtotal": "المجموع الفرعي",
  "Total": "الإجمالي",
  "Confirm": "تأكيد",
  "Confirm on whatsapp": "تأكيد عبر واتساب",
  "Order receipt": "إيصال الطلب",
  "Order type": "نوع الطلب",
  "Details": "التفاصيل",
  "Your details": "بياناتك",
  "Delivery instructions": "تعليمات التوصيل",
  "Pending": "قيد الانتظار",
  "Confirmed": "مؤكد",
  "Done": "تم",
  "Show this to your waiter": "أرِ هذا الإيصال للنادل",
  "Table": "الطاولة",
  "Table number": "رقم الطاولة",
  "Enter your table number": "أدخل رقم الطاولة",
  "Ordering with friends?": "تطلبون مع أصدقاء؟",
  "Order together": "اطلبوا معًا",
  "Order code": "كود الطلب",
  "Enter your delivery address": "أدخل عنوان التوصيل",
  "Enter your building, floor and apartment": "أدخل المبنى والطابق والشقة",
  "Choose a pickup time": "اختر موعد الاستلام",
  "That pickup time has passed. Choose a later time": "موعد الاستلام هذا قد مضى. اختر موعدًا لاحقًا",
  "Enter your name": "أدخل اسمك",
  "Please fill this in": "من فضلك أكمل هذا الحقل",
  "More": "المزيد",
  "See more": "عرض المزيد",
  "See less": "عرض أقل",
  "Phone number: 11 digits starting with 01": "رقم الهاتف: 11 رقمًا يبدأ بـ 01",
  "Email should look like name@example.com": "البريد الإلكتروني يكون بهذا الشكل name@example.com",
  "Use your Instagram link or @username": "اكتب رابط حسابك على إنستجرام أو اسم المستخدم مع @",
  "Please enter a number": "من فضلك اكتب رقمًا",
  "Complete the details above to confirm": "أكمل البيانات أعلاه لتأكيد الطلب",
  "Sent": "تم الإرسال",
  "Not sent": "لم يُرسل",
  "Request sent. Staff will be with you soon.": "تم إرسال الطلب. سيأتيك أحد الموظفين قريبًا.",
  "Order sent. Please tell your waiter too.": "تم إرسال طلبك. من فضلك أخبر النادل أيضًا.",
  "Please wait a moment and try again": "يرجى الانتظار قليلًا ثم المحاولة مرة أخرى",
  "Too many orders from this network. Try again in {s} s": "طلبات كثيرة من هذه الشبكة. حاول مرة أخرى بعد {s} ث",
  "This table already has orders waiting. Please ask a staff member.": "هذه الطاولة لديها طلبات قيد الانتظار. من فضلك اسأل أحد الموظفين.",
  "You already have orders waiting. Please contact us before you send another.": "لديك طلبات قيد الانتظار بالفعل. يرجى التواصل معنا قبل إرسال طلب آخر.",
  "You just sent an order. You can send another in {n} min.": "لقد أرسلت طلبًا للتو. يمكنك إرسال طلب آخر بعد {nAr}.",
  "Table numbers here go from 1 to {max}": "أرقام الطاولات هنا من 1 إلى {max}",
  "This receipt lists everything you ordered. Show it to the waiter or any staff member so they know what to bring.": "يتضمن هذا الإيصال كل ما طلبته. أرِه للنادل أو لأي موظف ليعرفوا ما يجب إحضاره.",
  "Thank you, your order is confirmed": "شكرًا، تم تأكيد طلبك",
  "What happens next": "ماذا يحدث بعد ذلك؟",
  "You are taken to WhatsApp with your order ready.": "سيفتح واتساب ومعه طلبك جاهزًا.",
  "Press Send in the chat.": "اضغط إرسال في المحادثة.",
  "The shop confirms the order in the chat.": "يؤكد النشاط التجاري الطلب في المحادثة.",
  "Press Send in WhatsApp; the shop confirms your order there.": "اضغط إرسال في واتساب، ويؤكد المتجر طلبك هناك.",
  "Opening WhatsApp in": "فتح واتساب خلال",
  "seconds. Press Cancel if you are still not sure.": "ثانية. اضغط إلغاء إذا كنت غير متأكد.",
  "Automatic redirect cancelled. Press Open WhatsApp when you are ready.": "أُلغي التحويل التلقائي. اضغط فتح واتساب عندما تكون جاهزًا.",
  "Thank you, your order is pending until the shop confirms it.": "شكرًا، طلبك قيد الانتظار حتى يؤكده النشاط التجاري.",
  "Cancel": "إلغاء",
  "Open WhatsApp": "فتح واتساب",
  "Your browser blocked the new tab. Press Open WhatsApp to continue.": "منع المتصفح فتح التبويب الجديد. اضغط فتح واتساب للمتابعة.",
  "Review changed items or contact the business directly.": "راجع العناصر التي تغيرت، أو تواصل مع النشاط التجاري مباشرة.",
  "This business has no WhatsApp number yet.": "لا يملك هذا النشاط التجاري رقم واتساب بعد.",
  "Open now": "مفتوح الآن",
  "Open until {time}": "مفتوح حتى {time}",
  "until {time}": "حتى {time}",
  "Closed": "مغلق",
  "MON — FRI": "الاثنين — الجمعة",
  "SATURDAY": "السبت",
  "SUNDAY": "الأحد",
  "Name": "الاسم",
  "Phone number": "رقم الهاتف",
  "Instagram link (optional)": "رابط إنستغرام (اختياري)",
};

/** Fills "{name}" placeholders; a value that is missing leaves its placeholder empty. */
function fill(text: string, values: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
}

const escapeText = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The copy lookup for a page language: English returns the prototype text, Arabic the dictionary entry (English when
 * missing). `own` (English key to the owner's text) wins over both and comes back HTML-escaped, as the rest is safe markup.
 */
export function siteCopy(language: string, own: Readonly<Record<string, string>> = {}): (key: string, values?: Record<string, string | number>) => string {
  return (key, values) => {
    const owner = Object.prototype.hasOwnProperty.call(own, key) ? own[key] : undefined;
    return owner !== undefined ? escapeText(owner) : fill(language === "ar" ? (SITE_COPY_AR[key] ?? key) : key, values);
  };
}

/** The copy lookup for a page, with the owner's renamed titles and buttons. */
export function pageCopy(model: { language: string; labels?: unknown }): (key: string, values?: Record<string, string | number>) => string {
  return siteCopy(model.language, labelCopy(model.labels));
}

/**
 * Replaces the English text of static markup with the owner's text (`own`) or, on Arabic pages, its Arabic entry. A match
 * must be a whole text node or a whole attribute value ("&gt;Text&lt;" or "Text" in quotes), so a longer sentence is never
 * changed in part. The owner's text is put in last, so a renamed button that reads like another English key stays as written.
 */
export function localizeStaticMarkup(markup: string, language: SiteCopyLanguage, own: Readonly<Record<string, string>> = {}): string {
  let result = markup;
  const owned = Object.entries(own);
  owned.forEach(([english], index) => {
    result = result.split(`>${english}<`).join(`>\ue000${index}\ue000<`).split(`"${english}"`).join(`"\ue000${index}\ue000"`);
  });
  if (language === "ar") {
    for (const [english, arabic] of Object.entries(SITE_COPY_AR)) {
      result = result.split(`>${english}<`).join(`>${arabic}<`).split(`"${english}"`).join(`"${arabic}"`);
    }
  }
  return owned.length ? result.replace(/\ue000(\d+)\ue000/g, (_, index: string) => escapeText(owned[Number(index)]?.[1] ?? "")) : result;
}
