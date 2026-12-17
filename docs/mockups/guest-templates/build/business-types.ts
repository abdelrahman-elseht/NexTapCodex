// Sample businesses for the business-type switcher of the guest template mockup (owner, Dec 17 2026).
// Each type is the Northside demo page with its own sample content and the type's preset from profile-presentation.ts;
// the wording, order types and tabs come from the repo's own business-type code at render time. Photos are flat
// placeholder pictures made by bt_images.py from the `img` specs here. Not part of any app build.
import type { BusinessProfileViewModel, LiveOffers } from "../../../../workers/phase1-foundation/src/profile-ui/profile-view-model";
import type { PublishedCatalog } from "../../../../workers/phase1-foundation/src/domain/catalog";
import { getBusinessTypePreset, type BusinessTypePresetId } from "../../../../workers/phase1-foundation/src/domain/profile-presentation";
import { pageLoyalty } from "../../../../workers/phase1-foundation/src/domain/loyalty-page-line";
import { defaultProgram } from "../../../../workers/phase1-foundation/src/domain/loyalty";
import { SIZE_CHART_TEMPLATES } from "../../../../workers/phase1-foundation/src/domain/size-chart";

type T = { en: string; ar: string };
type Img = { name: string; emoji: string; w: number; h: number; bg: [string, string] };
type Item = { id: string; cat: string; title: T; summary: T; price: number; emoji: string; options?: unknown[]; chart?: "tops" | "trousers" | "shoes" | "kids"; offer?: { pct: number; badge: string | null; sticker: T } };
type Service = { id: string; title: T; description: T; points: T[]; price: number; emoji: string };
interface Sample {
  id: BusinessTypePresetId; label: T; business: T; location: T; open: T; rating: string; bg: [string, string];
  logo: string; cover: string; update: T; services: Service[]; about: { heading: T; body: T };
  testimonials: Array<{ quote: T; author: string; note: T }>; faqs: Array<{ q: T; a: T }>;
  branches: Array<{ name: T; address: T }>; hours: Array<{ day: T; hours: T }>; gallery: string[];
  categories?: Array<{ id: string; title: T }>; items?: Item[]; reward?: T; handle: string;
}

const t = (en: string, ar: string): T => ({ en, ar });
const size = (deltas: [string, string, number][], title = t("Size", "المقاس")) => ({ id: "size", title, required: true, defaultValue: deltas[0]![0],
  values: deltas.map(([en, ar, d]) => ({ label: { en, ar }, priceMinorDelta: d * 100 })) });
const choice = (id: string, title: T, values: [string, string][]) => ({ id, title, defaultValue: values[0]![0], values: values.map(([en, ar]) => ({ label: { en, ar }, priceMinorDelta: 0 })) });
const days = (a: string, b: string, c: string, d: string) => [{ day: t("SAT — THU", "السبت – الخميس"), hours: t(a, b) }, { day: t("FRIDAY", "الجمعة"), hours: t(c, d) }];

export const SAMPLES: Sample[] = [
  {
    id: "pharmacy", label: t("Pharmacy", "صيدلية"), business: t("Nile Care Pharmacy", "صيدلية نايل كير"), handle: "@nilecare",
    location: t("Zamalek, Cairo", "الزمالك، القاهرة"), open: t("Open now · 24 hours", "مفتوح الآن · 24 ساعة"), rating: "4.8",
    bg: ["#e6f3ef", "#b9ded3"], logo: "💊", cover: "🏥",
    update: t("Free blood pressure checks all week.", "قياس ضغط مجاني طوال الأسبوع."),
    services: [
      { id: "bp", title: t("Blood pressure check", "قياس الضغط"), description: t("A quick check with our pharmacist.", "قياس سريع مع الصيدلي."), points: [t("Takes 5 minutes", "5 دقائق فقط"), t("No booking needed", "بدون حجز")], price: 0, emoji: "🩺" },
      { id: "refill", title: t("Prescription refills", "تجديد الروشتة"), description: t("Send your prescription, we prepare it.", "ابعت الروشتة ونجهزها لك."), points: [t("Photo on WhatsApp", "صورة على واتساب"), t("Ready in 30 minutes", "جاهزة خلال 30 دقيقة")], price: 0, emoji: "📋" },
      { id: "home", title: t("Home delivery", "توصيل للمنزل"), description: t("Medicines at your door in Zamalek.", "الأدوية لحد باب البيت في الزمالك."), points: [t("Within 45 minutes", "خلال 45 دقيقة"), t("Day and night", "ليل ونهار")], price: 15, emoji: "🛵" },
    ],
    about: { heading: t("About Nile Care", "عن نايل كير"), body: t("A family pharmacy in Zamalek since 1998.\n\nOur pharmacists answer your questions day and night.", "صيدلية عائلية في الزمالك منذ 1998.\n\nالصيادلة عندنا بيجاوبوا على أسئلتك ليل ونهار.") },
    testimonials: [
      { quote: t("They delivered my mother's medicine at 2 AM.", "وصلوا دوا والدتي الساعة 2 الفجر."), author: "SALMA A.", note: t("Customer since 2019", "عميلة منذ 2019") },
      { quote: t("Kind pharmacists who explain everything.", "صيادلة لطاف وبيشرحوا كل حاجة."), author: "OMAR K.", note: t("Visited last week", "زاره الأسبوع الماضي") },
    ],
    faqs: [
      { q: t("Do you deliver at night?", "هل التوصيل متاح بالليل؟"), a: t("Yes, 24 hours a day in Zamalek and Mohandessin.", "أيوه، 24 ساعة في الزمالك والمهندسين.") },
      { q: t("Can I send a prescription photo?", "ممكن أبعت صورة الروشتة؟"), a: t("Yes. Send it on WhatsApp and we confirm the price.", "أيوه. ابعتها على واتساب ونأكد لك السعر.") },
    ],
    branches: [{ name: t("Zamalek", "الزمالك"), address: t("26 July Street", "شارع 26 يوليو") }, { name: t("Mohandessin", "المهندسين"), address: t("Gameat El Dewal Street", "شارع جامعة الدول") }],
    hours: [{ day: t("EVERY DAY", "كل يوم"), hours: t("24 hours", "24 ساعة") }], gallery: ["cover", "vitc", "sun"],
    categories: [{ id: "pain", title: t("Pain and fever", "مسكنات وخافض حرارة") }, { id: "vit", title: t("Vitamins", "فيتامينات") }, { id: "baby", title: t("Baby care", "رعاية الطفل") }, { id: "skin", title: t("Skin care", "العناية بالبشرة") }],
    items: [
      { id: "paracetamol", cat: "pain", title: t("Paracetamol 500 mg", "باراسيتامول 500 مجم"), summary: t("24 tablets", "24 قرص"), price: 45, emoji: "💊", offer: { pct: 10, badge: null, sticker: t("OFF", "خصم") } },
      { id: "thermometer", cat: "pain", title: t("Digital thermometer", "ترمومتر ديجيتال"), summary: t("Reads in 10 seconds", "يقيس في 10 ثواني"), price: 180, emoji: "🌡️" },
      { id: "vitc", cat: "vit", title: t("Vitamin C 1000 mg", "فيتامين سي 1000 مجم"), summary: t("20 effervescent tablets", "20 قرص فوار"), price: 120, emoji: "🍊", offer: { pct: 15, badge: "bestseller", sticker: t("BEST SELLER", "الأكثر مبيعًا") } },
      { id: "vitd", cat: "vit", title: t("Vitamin D3 drops", "نقط فيتامين د3"), summary: t("15 ml", "15 مل"), price: 95, emoji: "💧" },
      { id: "diapers", cat: "baby", title: t("Baby diapers", "حفاضات أطفال"), summary: t("Pack of 44", "عبوة 44"), price: 320, emoji: "🍼", options: [size([["Size 3", "مقاس 3", 0], ["Size 4", "مقاس 4", 20], ["Size 5", "مقاس 5", 40]])] },
      { id: "sun", cat: "skin", title: t("Sunscreen SPF 50", "واقي شمس SPF 50"), summary: t("50 ml", "50 مل"), price: 380, emoji: "☀️", offer: { pct: 20, badge: "hot", sticker: t("HOT", "عرض") } },
      { id: "cream", cat: "skin", title: t("Moisturising cream", "كريم مرطب"), summary: t("Fragrance free, 200 ml", "بدون عطر، 200 مل"), price: 210, emoji: "🧴" },
      { id: "sanitizer", cat: "skin", title: t("Hand sanitizer", "مطهر لليدين"), summary: t("250 ml", "250 مل"), price: 60, emoji: "🧼" },
    ],
    reward: t("A free vitamin pack", "عبوة فيتامين مجانية"),
  },
  {
    id: "supermarket", label: t("Supermarket", "سوبر ماركت"), business: t("Green Basket Market", "سوق السلة الخضراء"), handle: "@greenbasket",
    location: t("Maadi, Cairo", "المعادي، القاهرة"), open: t("Open now · until 1:00 AM", "مفتوح الآن · حتى 1:00 ص"), rating: "4.7",
    bg: ["#eef6e4", "#cfe5b4"], logo: "🧺", cover: "🛒",
    update: t("Fresh mangoes are in today.", "المانجو الطازة وصلت النهارده."),
    services: [
      { id: "free-delivery", title: t("Free delivery over 500 EGP", "توصيل مجاني فوق 500 ج.م"), description: t("Anywhere in Maadi.", "في أي مكان في المعادي."), points: [t("Within one hour", "خلال ساعة"), t("Cash or InstaPay", "كاش أو إنستاباي")], price: 0, emoji: "🛵" },
      { id: "weekly-box", title: t("Weekly fruit and veg box", "صندوق خضار وفاكهة أسبوعي"), description: t("A box of what is fresh, every Saturday.", "صندوق باللي طازة كل سبت."), points: [t("For a family of four", "لأسرة من 4 أفراد"), t("Skip any week", "تقدر تلغي أي أسبوع")], price: 450, emoji: "🥬" },
      { id: "list", title: t("Send your list", "ابعت قائمتك"), description: t("Send your shopping list, we pick and pack it.", "ابعت قائمة المشتريات ونجهزها لك."), points: [t("Photo or voice note", "صورة أو رسالة صوتية"), t("We call if something is out", "نكلمك لو حاجة ناقصة")], price: 0, emoji: "📝" },
    ],
    about: { heading: t("About Green Basket", "عن السلة الخضراء"), body: t("Your neighbourhood market in Maadi.\n\nFresh produce every morning, and everyday groceries at fair prices.", "سوق الحي في المعادي.\n\nخضار وفاكهة طازة كل صبح، وبقالة يومية بأسعار عادلة.") },
    testimonials: [
      { quote: t("The fruit is always fresh and delivery is fast.", "الفاكهة دايمًا طازة والتوصيل سريع."), author: "NOUR H.", note: t("Weekly customer", "عميلة كل أسبوع") },
      { quote: t("I send my list on WhatsApp and it arrives in an hour.", "بابعت القائمة على واتساب وبتوصل في ساعة."), author: "KARIM S.", note: t("Customer since 2021", "عميل منذ 2021") },
    ],
    faqs: [
      { q: t("Is there a minimum order?", "فيه حد أدنى للطلب؟"), a: t("No. Delivery is free over 500 EGP.", "لأ. التوصيل مجاني فوق 500 ج.م.") },
      { q: t("Can I pay on delivery?", "ممكن أدفع عند الاستلام؟"), a: t("Yes, cash or InstaPay.", "أيوه، كاش أو إنستاباي.") },
    ],
    branches: [{ name: t("Maadi Degla", "المعادي دجلة"), address: t("Road 233", "شارع 233") }, { name: t("Maadi Sarayat", "المعادي سرايات"), address: t("Road 9", "شارع 9") }],
    hours: days("8:00 AM — 1:00 AM", "8:00 ص – 1:00 ص", "1:00 PM — 1:00 AM", "1:00 م – 1:00 ص"), gallery: ["cover", "bananas", "tomatoes"],
    categories: [{ id: "fresh", title: t("Fruit and veg", "خضار وفاكهة") }, { id: "dairy", title: t("Dairy and eggs", "ألبان وبيض") }, { id: "pantry", title: t("Pantry", "البقالة") }, { id: "home", title: t("Household", "منظفات") }],
    items: [
      { id: "bananas", cat: "fresh", title: t("Bananas", "موز"), summary: t("Per kg", "بالكيلو"), price: 35, emoji: "🍌", options: [size([["1 kg", "1 كجم", 0], ["2 kg", "2 كجم", 35]], t("Weight", "الوزن"))], offer: { pct: 15, badge: "hot", sticker: t("TODAY", "النهارده") } },
      { id: "tomatoes", cat: "fresh", title: t("Tomatoes", "طماطم"), summary: t("Per kg", "بالكيلو"), price: 20, emoji: "🍅", options: [size([["1 kg", "1 كجم", 0], ["2 kg", "2 كجم", 20]], t("Weight", "الوزن"))] },
      { id: "milk", cat: "dairy", title: t("Full cream milk", "لبن كامل الدسم"), summary: t("1 litre", "1 لتر"), price: 42, emoji: "🥛" },
      { id: "eggs", cat: "dairy", title: t("White eggs", "بيض أبيض"), summary: t("Tray of 30", "كرتونة 30"), price: 165, emoji: "🥚", offer: { pct: 10, badge: "bestseller", sticker: t("BEST SELLER", "الأكثر مبيعًا") } },
      { id: "bread", cat: "pantry", title: t("Brown toast bread", "عيش توست بلدي"), summary: t("600 g", "600 جم"), price: 30, emoji: "🍞" },
      { id: "rice", cat: "pantry", title: t("Egyptian rice", "أرز مصري"), summary: t("1 kg", "1 كجم"), price: 38, emoji: "🍚" },
      { id: "oil", cat: "pantry", title: t("Olive oil", "زيت زيتون"), summary: t("750 ml", "750 مل"), price: 290, emoji: "🫒", offer: { pct: 20, badge: "discount", sticker: t("DEAL", "عرض") } },
      { id: "soap", cat: "home", title: t("Dish soap", "سائل أطباق"), summary: t("1 litre", "1 لتر"), price: 55, emoji: "🧽" },
    ],
    reward: t("50 EGP off your next order", "خصم 50 ج.م على طلبك الجاي"),
  },
  {
    id: "clothing", label: t("Clothing", "ملابس"), business: t("Loom and Line", "لوم آند لاين"), handle: "@loomandline",
    location: t("Heliopolis, Cairo", "مصر الجديدة، القاهرة"), open: t("Open now · until 11:00 PM", "مفتوح الآن · حتى 11:00 م"), rating: "4.8",
    bg: ["#f4ece6", "#e2cbbb"], logo: "🧵", cover: "🛍️",
    update: t("The summer linen collection is in.", "كولكشن الكتان الصيفي وصل."),
    services: [
      { id: "alterations", title: t("Free alterations", "تعديل مجاني"), description: t("Hems and sleeves fitted for you.", "نظبط الطول والأكمام على مقاسك."), points: [t("Ready in 2 days", "جاهز خلال يومين"), t("On any full-price item", "على أي قطعة بسعرها الكامل")], price: 0, emoji: "🪡" },
      { id: "exchange", title: t("Easy exchange", "استبدال سهل"), description: t("Exchange within 14 days with the receipt.", "استبدال خلال 14 يوم بالفاتورة."), points: [t("In store or by courier", "في المحل أو بالمندوب"), t("Tags still on", "بالتيكت")], price: 0, emoji: "🔁" },
      { id: "styling", title: t("Personal styling", "ستايلنج شخصي"), description: t("An hour with our stylist to build your look.", "ساعة مع الستايلست نختار فيها إطلالتك."), points: [t("Book a time", "احجز ميعاد"), t("Price taken off what you buy", "بيتخصم من مشترياتك")], price: 300, emoji: "🪞" },
    ],
    about: { heading: t("About Loom and Line", "عن لوم آند لاين"), body: t("Everyday clothes made in Egypt from cotton and linen.\n\nSimple cuts that last, for women, men and kids.", "ملابس يومية مصنوعة في مصر من القطن والكتان.\n\nقصّات بسيطة بتعيش، للستات والرجالة والأطفال.") },
    testimonials: [
      { quote: t("The linen shirt fits perfectly and still looks new.", "القميص الكتان مقاسه مظبوط ولسه زي الجديد."), author: "MARIAM F.", note: t("Bought in May", "اشترت في مايو") },
      { quote: t("Exchanged a size in two minutes.", "بدلت المقاس في دقيقتين."), author: "YOUSSEF M.", note: t("Visited last week", "زاره الأسبوع الماضي") },
    ],
    faqs: [
      { q: t("How do I find my size?", "أعرف مقاسي إزاي؟"), a: t("Each item lists its sizes. Message us your height and we help.", "كل قطعة فيها مقاساتها. ابعت لنا طولك ونساعدك.") },
      { q: t("Do you deliver outside Cairo?", "بتوصلوا برا القاهرة؟"), a: t("Yes, to all governorates in 2 to 4 days.", "أيوه، لكل المحافظات خلال 2 لـ 4 أيام.") },
    ],
    branches: [{ name: t("Korba", "الكوربة"), address: t("Baghdad Street", "شارع بغداد") }, { name: t("City Stars", "سيتي ستارز"), address: t("Second floor", "الدور التاني") }],
    hours: days("11:00 AM — 11:00 PM", "11:00 ص – 11:00 م", "2:00 PM — 11:00 PM", "2:00 م – 11:00 م"), gallery: ["cover", "dress", "shirt"],
    categories: [{ id: "women", title: t("Women", "حريمي") }, { id: "men", title: t("Men", "رجالي") }, { id: "kids", title: t("Kids", "أطفال") }, { id: "acc", title: t("Accessories", "إكسسوارات") }],
    items: [
      { id: "dress", chart: "tops", cat: "women", title: t("Linen summer dress", "فستان كتان صيفي"), summary: t("Sand, olive", "رملي، زيتي"), price: 1450, emoji: "👗", options: [size([["S", "S", 0], ["M", "M", 0], ["L", "L", 0], ["XL", "XL", 50]]), choice("colour", t("Colour", "اللون"), [["Sand", "رملي"], ["Olive", "زيتي"]])], offer: { pct: 0, badge: "new", sticker: t("NEW", "جديد") } },
      { id: "blouse", chart: "tops", cat: "women", title: t("Cotton blouse", "بلوزة قطن"), summary: t("White, sky", "أبيض، لبني"), price: 690, emoji: "👚", options: [size([["S", "S", 0], ["M", "M", 0], ["L", "L", 0]])] },
      { id: "shirt", chart: "tops", cat: "men", title: t("Linen shirt", "قميص كتان"), summary: t("Five colours", "5 ألوان"), price: 950, emoji: "👔", options: [size([["M", "M", 0], ["L", "L", 0], ["XL", "XL", 0]]), choice("colour", t("Colour", "اللون"), [["White", "أبيض"], ["Navy", "كحلي"], ["Olive", "زيتي"]])], offer: { pct: 0, badge: "new", sticker: t("NEW", "جديد") } },
      { id: "jeans", chart: "trousers", cat: "men", title: t("Straight jeans", "جينز مستقيم"), summary: t("Dark wash", "غامق"), price: 1100, emoji: "👖", options: [size([["30", "30", 0], ["32", "32", 0], ["34", "34", 0], ["36", "36", 0]])], offer: { pct: 20, badge: "discount", sticker: t("SALE", "تخفيض") } },
      { id: "tee", chart: "tops", cat: "men", title: t("Basic T-shirt", "تيشيرت بيسك"), summary: t("100% cotton", "قطن 100%"), price: 350, emoji: "👕", options: [size([["M", "M", 0], ["L", "L", 0], ["XL", "XL", 0]])] },
      { id: "hoodie", chart: "kids", cat: "kids", title: t("Kids hoodie", "هودي أطفال"), summary: t("Ages 4 to 12", "من 4 لـ 12 سنة"), price: 550, emoji: "🧥", options: [size([["4-6", "4-6", 0], ["7-9", "7-9", 0], ["10-12", "10-12", 0]], t("Age", "السن"))] },
      { id: "bag", cat: "acc", title: t("Leather tote bag", "شنطة جلد"), summary: t("Handmade", "شغل يدوي"), price: 1250, emoji: "👜", offer: { pct: 0, badge: "new", sticker: t("NEW", "جديد") } },
      { id: "sneakers", chart: "shoes", cat: "acc", title: t("White sneakers", "سنيكرز أبيض"), summary: t("Sizes 37 to 45", "مقاسات من 37 لـ 45"), price: 1600, emoji: "👟", options: [size([["40", "40", 0], ["41", "41", 0], ["42", "42", 0], ["43", "43", 0]])] },
    ],
    reward: t("10% off your next piece", "خصم 10% على القطعة الجاية"),
  },
  {
    id: "salon", label: t("Salon", "صالون"), business: t("Bloom Beauty Salon", "صالون بلوم للتجميل"), handle: "@bloomsalon",
    location: t("New Cairo", "القاهرة الجديدة"), open: t("Open now · until 10:00 PM", "مفتوح الآن · حتى 10:00 م"), rating: "4.9",
    bg: ["#f8e9ef", "#ecc3d3"], logo: "🌸", cover: "💇‍♀️",
    update: t("Two bridal slots left in June.", "فاضل ميعادين عرايس في يونيو."),
    services: [
      { id: "bridal", title: t("Bridal package", "باكدج العروسة"), description: t("Hair, make-up and nails for the big day.", "شعر وميكب وأظافر ليوم الفرح."), points: [t("Trial session included", "جلسة تجربة"), t("At the salon or at home", "في الصالون أو في البيت")], price: 6500, emoji: "👰" },
      { id: "home-visit", title: t("Home visits", "زيارات منزلية"), description: t("Our team comes to you.", "فريقنا بييجي لحد عندك."), points: [t("New Cairo and Rehab", "التجمع والرحاب"), t("Book a day ahead", "احجز قبلها بيوم")], price: 250, emoji: "🚗" },
      { id: "gift", title: t("Gift cards", "كروت هدايا"), description: t("A treat for someone you love.", "هدية لحد بتحبه."), points: [t("From 500 EGP", "من 500 ج.م"), t("Valid for a year", "صالحة لمدة سنة")], price: 500, emoji: "🎁" },
    ],
    about: { heading: t("About Bloom", "عن بلوم"), body: t("A calm women's salon in New Cairo.\n\nHair, nails and skin care by a team of eight.", "صالون حريمي هادي في القاهرة الجديدة.\n\nشعر وأظافر وعناية بالبشرة مع فريق من 8.") },
    testimonials: [
      { quote: t("Best blow-dry I've had, and always on time.", "أحسن سشوار عملته، ودايمًا في الميعاد."), author: "HANA R.", note: t("Monthly client", "عميلة كل شهر") },
      { quote: t("They did my whole bridal party.", "عملوا للعروسة وكل صحباتها."), author: "DINA S.", note: t("Bride, May 2026", "عروسة، مايو 2026") },
    ],
    faqs: [
      { q: t("Do I need to book?", "لازم أحجز؟"), a: t("Booking is best. Walk-ins are welcome when a chair is free.", "الحجز أفضل. ولو فيه كرسي فاضي أهلًا بيكي.") },
      { q: t("Is it women only?", "الصالون حريمي بس؟"), a: t("Yes, the salon is for women.", "أيوه، الصالون للستات.") },
    ],
    branches: [{ name: t("Fifth Settlement", "التجمع الخامس"), address: t("90th Street", "شارع التسعين") }],
    hours: days("11:00 AM — 10:00 PM", "11:00 ص – 10:00 م", "Closed", "مغلق"), gallery: ["cover", "nails", "facial"],
    categories: [{ id: "hair", title: t("Hair", "الشعر") }, { id: "nails", title: t("Nails", "الأظافر") }, { id: "skin", title: t("Skin and brows", "البشرة والحواجب") }],
    items: [
      { id: "cut", cat: "hair", title: t("Haircut and blow-dry", "قص وسشوار"), summary: t("45 minutes", "45 دقيقة"), price: 450, emoji: "✂️", options: [size([["Short", "قصير", 0], ["Medium", "متوسط", 100], ["Long", "طويل", 200]], t("Hair length", "طول الشعر"))], offer: { pct: 0, badge: "bestseller", sticker: t("POPULAR", "الأكثر طلبًا") } },
      { id: "colour", cat: "hair", title: t("Hair colour", "صبغة شعر"), summary: t("2 hours", "ساعتين"), price: 1200, emoji: "🎨", options: [size([["Short", "قصير", 0], ["Medium", "متوسط", 300], ["Long", "طويل", 600]], t("Hair length", "طول الشعر"))] },
      { id: "keratin", cat: "hair", title: t("Keratin treatment", "كيراتين"), summary: t("3 hours", "3 ساعات"), price: 2500, emoji: "💆‍♀️", offer: { pct: 15, badge: "discount", sticker: t("OFFER", "عرض") } },
      { id: "nails", cat: "nails", title: t("Gel manicure", "مانيكير جل"), summary: t("1 hour", "ساعة"), price: 400, emoji: "💅", offer: { pct: 0, badge: "bestseller", sticker: t("POPULAR", "الأكثر طلبًا") } },
      { id: "pedicure", cat: "nails", title: t("Spa pedicure", "باديكير سبا"), summary: t("1 hour", "ساعة"), price: 450, emoji: "🦶" },
      { id: "facial", cat: "skin", title: t("Hydrating facial", "تنظيف بشرة"), summary: t("1 hour", "ساعة"), price: 800, emoji: "🧖‍♀️" },
      { id: "brows", cat: "skin", title: t("Eyebrow shaping", "رسم حواجب"), summary: t("20 minutes", "20 دقيقة"), price: 150, emoji: "✨" },
    ],
    reward: t("A free manicure", "مانيكير مجاني"),
  },
  {
    id: "clinic", label: t("Clinic", "عيادة"), business: t("Dr. Mona Hassan Dental Clinic", "عيادة د. منى حسن للأسنان"), handle: "@drmonadental",
    location: t("Dokki, Giza", "الدقي، الجيزة"), open: t("Open now · until 9:00 PM", "مفتوح الآن · حتى 9:00 م"), rating: "4.9",
    bg: ["#e7f0f8", "#bcd4ea"], logo: "🦷", cover: "🩺",
    update: t("New evening appointments on Thursdays.", "مواعيد مسائية جديدة يوم الخميس."),
    services: [
      { id: "checkup", title: t("Checkup and cleaning", "كشف وتنظيف"), description: t("A full checkup with X-ray and cleaning.", "كشف كامل بالأشعة وتنظيف."), points: [t("45 minutes", "45 دقيقة"), t("Every six months", "كل 6 شهور")], price: 600, emoji: "🦷" },
      { id: "whitening", title: t("Teeth whitening", "تبييض الأسنان"), description: t("Brighter teeth in one visit.", "أسنان أفتح في زيارة واحدة."), points: [t("One hour", "ساعة واحدة"), t("Safe for enamel", "آمن على المينا")], price: 3500, emoji: "✨" },
      { id: "braces", title: t("Braces consultation", "استشارة تقويم"), description: t("A plan and price for straighter teeth.", "خطة وسعر لتقويم الأسنان."), points: [t("Clear or metal braces", "تقويم شفاف أو معدني"), t("For teens and adults", "للمراهقين والكبار")], price: 400, emoji: "😁" },
    ],
    about: { heading: t("About the clinic", "عن العيادة"), body: t("Dr. Mona Hassan has cared for families in Dokki for 15 years.\n\nGentle care, clear prices and on-time appointments.", "د. منى حسن بتعالج العائلات في الدقي من 15 سنة.\n\nرعاية هادية، أسعار واضحة، ومواعيد مظبوطة.") },
    testimonials: [
      { quote: t("My kids are no longer afraid of the dentist.", "ولادي مبقوش بيخافوا من دكتور الأسنان."), author: "RANIA T.", note: t("Patient since 2018", "مريضة منذ 2018") },
      { quote: t("Clear price before anything started.", "عرفت السعر قبل ما أبدأ أي حاجة."), author: "AHMED N.", note: t("Visited last month", "زار الشهر الماضي") },
    ],
    faqs: [
      { q: t("Do you accept insurance?", "بتقبلوا التأمين؟"), a: t("We accept the main medical insurance cards.", "بنقبل أغلب كروت التأمين الطبي.") },
      { q: t("Do you see children?", "بتكشفوا على الأطفال؟"), a: t("Yes, from age three.", "أيوه، من سن 3 سنين.") },
    ],
    branches: [{ name: t("Dokki", "الدقي"), address: t("Tahrir Street, floor 4", "شارع التحرير، الدور الرابع") }],
    hours: days("2:00 PM — 9:00 PM", "2:00 م – 9:00 م", "Closed", "مغلق"), gallery: ["cover", "whitening", "checkup"],
  },
  {
    id: "office", label: t("Office", "مكتب"), business: t("Ledger Accounting and Tax", "مكتب ليدجر للمحاسبة والضرائب"), handle: "@ledgertax",
    location: t("Downtown, Cairo", "وسط البلد، القاهرة"), open: t("Open now · until 5:00 PM", "مفتوح الآن · حتى 5:00 م"), rating: "4.8",
    bg: ["#ecebf3", "#c9c6df"], logo: "📒", cover: "🏢",
    update: t("Tax filing season: book before 31 March.", "موسم الإقرارات الضريبية: احجز قبل 31 مارس."),
    services: [
      { id: "tax", title: t("Tax filing", "الإقرار الضريبي"), description: t("We prepare and file your yearly tax return.", "بنجهز ونقدم إقرارك الضريبي السنوي."), points: [t("Individuals and companies", "أفراد وشركات"), t("Done in 5 working days", "خلال 5 أيام عمل")], price: 1500, emoji: "📊" },
      { id: "setup", title: t("Company setup", "تأسيس الشركات"), description: t("Register your company from start to finish.", "تسجيل شركتك من الأول للآخر."), points: [t("Commercial register", "السجل التجاري"), t("Tax card", "البطاقة الضريبية")], price: 8000, emoji: "🏢" },
      { id: "books", title: t("Monthly bookkeeping", "مسك الدفاتر الشهري"), description: t("Your books kept up to date every month.", "حساباتك متظبطة كل شهر."), points: [t("Monthly report", "تقرير شهري"), t("Payroll included", "شامل المرتبات")], price: 2500, emoji: "📒" },
    ],
    about: { heading: t("About Ledger", "عن ليدجر"), body: t("A team of six accountants serving small businesses since 2010.\n\nPlain advice and fixed monthly fees.", "فريق من 6 محاسبين بيخدم الشركات الصغيرة من 2010.\n\nنصيحة واضحة وأتعاب شهرية ثابتة.") },
    testimonials: [
      { quote: t("They set up my company in two weeks.", "أسسوا شركتي في أسبوعين."), author: "TAREK E.", note: t("Client since 2022", "عميل منذ 2022") },
      { quote: t("No more surprises at tax time.", "مفيش مفاجآت تاني وقت الضرايب."), author: "LAILA G.", note: t("Shop owner", "صاحبة محل") },
    ],
    faqs: [
      { q: t("Can we meet online?", "ممكن نتقابل أونلاين؟"), a: t("Yes, by video call or at our office.", "أيوه، مكالمة فيديو أو في المكتب.") },
      { q: t("What do I bring to the first meeting?", "أجيب إيه في أول مقابلة؟"), a: t("Your ID and last year's papers.", "البطاقة وورق السنة اللي فاتت.") },
    ],
    branches: [{ name: t("Downtown", "وسط البلد"), address: t("Kasr El Nil Street, floor 3", "شارع قصر النيل، الدور الثالث") }],
    hours: days("9:00 AM — 5:00 PM", "9:00 ص – 5:00 م", "Closed", "مغلق"), gallery: ["cover", "tax", "books"],
  },
];

const img = (sample: Sample, key: string, emoji: string, w: number, h: number): Img => ({ name: `${sample.id}-${key}`, emoji, w, h, bg: sample.bg });
const src = (sample: Sample, key: string) => `/profile-assets/bt/${sample.id}-${key}.avif`;
const money = (value: number, lang: "en" | "ar") => lang === "ar" ? `${value.toFixed(2)} ج.م` : `${value.toFixed(2)} EGP`;

/** Every placeholder photo the samples use. */
export function sampleImages(): Img[] {
  return SAMPLES.flatMap((s) => [
    img(s, "logo", s.logo, 320, 320), img(s, "cover", s.cover, 780, 400),
    ...s.services.map((v) => img(s, v.id, v.emoji, 640, 480)),
    ...(s.items ?? []).map((i) => img(s, i.id, i.emoji, 600, 600)),
  ]);
}

/** The sample page model in one language, on the base demo model of that language. */
export function sampleModel(s: Sample, base: BusinessProfileViewModel, lang: "en" | "ar"): BusinessProfileViewModel {
  const L = (x: T) => x[lang];
  const photo = (key: string, alt = "") => ({ src: src(s, key), alt });
  const preset = getBusinessTypePreset(s.id);
  const model: BusinessProfileViewModel = {
    ...base,
    brandName: L(s.business), businessName: L(s.business),
    logo: { src: src(s, "logo"), srcLarge: src(s, "logo"), alt: L(s.business) }, cover: photo("cover"),
    location: L(s.location), openStatus: L(s.open), rating: s.rating,
    update: { ...base.update!, message: L(s.update) },
    services: s.services.map((v) => ({ id: v.id, title: L(v.title), description: L(v.description), points: v.points.map(L), price: money(v.price, lang), image: photo(v.id) })),
    testimonials: s.testimonials.map((q) => ({ quote: L(q.quote), author: q.author, rating: "5.0", note: L(q.note) })),
    about: { heading: L(s.about.heading), body: L(s.about.body) },
    gallery: s.gallery.map((key) => ({ ...photo(key, L(s.business)), extras: s.gallery.filter((k) => k !== key).map((k) => photo(k, L(s.business))) })),
    socialLinks: base.socialLinks.map((link) => ({ ...link, handle: link.handle.startsWith("@") ? s.handle : L(s.business) })),
    openingHours: s.hours.map((h) => ({ day: L(h.day), hours: L(h.hours) })),
    branches: s.branches.map((b, i) => ({ name: L(b.name), address: L(b.address), directionsHref: base.branches[0]!.directionsHref, image: photo(s.services[i % s.services.length]!.id) })),
    faqs: s.faqs.map((f) => ({ question: L(f.q), answer: L(f.a) })),
    presentation: { preset, palette: { primary: "", secondary: "" } },
    mediaBasePath: "/profile-assets/bt",
    catalogMedia: Object.fromEntries((s.items ?? []).map((i) => [`${s.id}-${i.id}`, `profile-assets/bt/${s.id}-${i.id}.avif`])),
  };
  delete model.catalogSearchLabel; delete model.wifi; delete model.orderDeals; delete model.liveOffers; delete model.loyalty;
  if (s.reward) model.loyalty = pageLoyalty({ ...defaultProgram, enabled: true, rewardEn: s.reward.en, rewardAr: s.reward.ar });
  if (s.items) model.liveOffers = sampleOffers(s);
  return { ...model, contact: { phone: base.contact.phone, whatsapp: base.contact.whatsapp! } };
}

function sampleOffers(s: Sample): LiveOffers {
  const products = Object.fromEntries((s.items ?? []).filter((i) => i.offer).map((i) => {
    const before = i.price * 100, after = Math.round(before * (100 - i.offer!.pct) / 100);
    return [`${s.id}-${i.id}`, { discount: { type: "percent", value: i.offer!.pct }, ...(i.offer!.pct ? { priceMinorBefore: before, priceMinorAfter: after } : {}),
      badge: i.offer!.badge, stickerText: i.offer!.sticker, endsAtUtc: "2027-12-31T00:00:00Z" }];
  }));
  // Top picks: one card per item on offer, as an owner's single-item offer
  const offers = (s.items ?? []).filter((i) => i.offer).map((i) => {
    const before = i.price * 100, after = Math.round(before * (100 - i.offer!.pct) / 100);
    return { productIds: [`${s.id}-${i.id}`], title: i.title.en, titleAr: i.title.ar, description: i.summary.en, descriptionAr: i.summary.ar,
      priceMinor: after, ...(i.offer!.pct ? { priceMinorBefore: before } : {}), badge: i.offer!.badge, stickerText: i.offer!.sticker,
      imageAssetId: `${s.id}-${i.id}`, endsAtUtc: "2027-12-31T00:00:00Z" };
  });
  return { products, offers } as unknown as LiveOffers;
}

/** The sample catalog (both languages, as a published catalog keeps them); none for a type without a catalog. */
export function sampleCatalog(s: Sample): PublishedCatalog | null {
  if (!s.items) return null;
  return {
    pageId: `bt-${s.id}`, revision: 1,
    categories: s.categories!.map((c, position) => ({ id: c.id, title: c.title, position })),
    products: s.items.map((i, position) => ({
      id: `${s.id}-${i.id}`, productCode: i.id, title: i.title, description: i.summary, position, statusLabels: {},
      details: { tags: [], facts: [], ...(i.chart ? { sizeChart: SIZE_CHART_TEMPLATES.find((t) => t.id === i.chart)!.chart } : {}) }, options: i.options ?? [], imageAssetId: `${s.id}-${i.id}`, imageWindowAssetId: `${s.id}-${i.id}`,
      categoryIds: [i.cat], priceMinor: i.price * 100,
    })) as unknown as PublishedCatalog["products"],
  };
}
