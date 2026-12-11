// Arabic demo of the bound site page (/local/preview/site?lang=ar): the Northside demo profile and its catalog with Arabic text.
// Owns the Arabic demo content only. Excludes the fixed UI copy (site-copy.ts), the English demo (demo-fixtures.ts, site-data-fixture.ts) and rendering.
import { northsideDemoProfile } from "../demo-fixtures";
import type { BusinessProfileViewModel } from "../profile-view-model";
import type { LocalizedText, SiteData } from "./site-data";
import type { CatalogLocalizedText } from "../../domain/catalog";
import { siteDataFixture } from "./site-data-fixture";

// English demo text to Arabic, for the plain strings and the localized text of the catalog fixture.
const AR: Readonly<Record<string, string>> = {
  "Coffee": "قهوة", "Cold drinks": "مشروبات باردة", "Bakery": "المخبوزات", "Breakfast": "الإفطار", "Beans": "حبوب القهوة",
  "Pastries": "معجنات", "All": "الكل", "Milk": "الحليب", "Temperature": "الحرارة",
  "Oat milk": "حليب الشوفان", "Dairy": "حليب بقري", "Almond": "حليب اللوز", "Hot": "ساخن", "Iced": "مثلج",
  "House cappuccino": "كابتشينو المنزل", "Double espresso · silky milk": "إسبريسو مزدوج · حليب ناعم",
  "Double espresso with silky steamed milk and a soft layer of foam.": "إسبريسو مزدوج مع حليب بخار ناعم وطبقة خفيفة من الرغوة.",
  "Honey oat latte": "لاتيه الشوفان بالعسل", "Oat milk · wildflower honey": "حليب الشوفان · عسل الزهور",
  "Double espresso, oat milk, and wildflower honey. Smooth, softly sweet, and served hot or iced.": "إسبريسو مزدوج وحليب شوفان وعسل زهور. ناعم وحلو بخفة، ويُقدَّم ساخنًا أو مثلجًا.",
  "Northside Flat White": "فلات وايت نورثسايد", "Double espresso, silky oat milk": "إسبريسو مزدوج، حليب شوفان ناعم",
  "Double espresso with silky oat milk.": "إسبريسو مزدوج مع حليب شوفان ناعم.",
  "Single-Origin Pour-over": "بور أوفر أحادي المصدر", "Rotating beans, brewed to order": "حبوب متغيرة، تُحضَّر عند الطلب",
  "Rotating single-origin beans, brewed to order.": "حبوب أحادية المصدر متغيرة، تُحضَّر عند الطلب.",
  "Iced caramel latte": "لاتيه كراميل مثلج", "Espresso · milk · caramel": "إسبريسو · حليب · كراميل",
  "Espresso over milk and caramel, poured over ice.": "إسبريسو فوق الحليب والكراميل، يُسكب على الثلج.",
  "Pistachio cloud": "سحابة الفستق", "Pistachio · rose · cold milk": "فستق · ورد · حليب بارد",
  "Pistachio and rose over cold milk, finished with a light cloud of foam.": "فستق وورد فوق حليب بارد، ويُختم برغوة خفيفة كالسحاب.",
  "Cold brew": "قهوة مُخمّرة باردة", "Iced matcha": "ماتشا مثلجة",
  "Placeholder item": "عنصر تجريبي", "Placeholder description. Replace with the real item.": "وصف تجريبي. استبدله بالعنصر الفعلي.",
  "Butter croissant": "كرواسون بالزبدة", "Baked in small batches": "يُخبز على دفعات صغيرة",
  "Laminated in-house and baked in small batches every morning.": "يُعجن ويُخبز في المكان على دفعات صغيرة كل صباح.",
  "Market focaccia": "فوكاشيا السوق", "Vegetables · mozzarella": "خضار · موزاريلا",
  "Warm focaccia with seasonal vegetables and fresh mozzarella.": "فوكاشيا دافئة بخضار الموسم وموزاريلا طازجة.",
  "Cardamom Morning Bun": "بن الهال الصباحي", "Laminated in-house, every morning": "معجون في المكان كل صباح",
  "Laminated in-house, every morning.": "معجون في المكان كل صباح.",
  "A little extra": "إضافة صغيرة", "Add a pastry to any latte, save 2.00 EGP": "أضف معجنة إلى أي لاتيه ووفّر 2.00 ج.م",
  "A better morning": "صباح أفضل", "Coffee and pastry": "قهوة ومعجنات",
  "Breakfast duo": "ثنائي الإفطار", "Avocado toast and a cappuccino": "توست أفوكادو وكابتشينو", "Avocado toast · cappuccino": "توست أفوكادو · كابتشينو",
  "Sweet pair": "ثنائي الحلويات", "Iced caramel latte and a cardamom bun": "لاتيه كراميل مثلج وبن الهال",
  "Family box": "علبة العائلة", "Four items to share": "أربعة أصناف للمشاركة", "Beans and brew": "حبوب وتحضير",
  "Pour-over and Ethiopia beans": "بور أوفر وحبوب إثيوبية", "Combos": "الكومبو",
  "Avocado toast": "توست الأفوكادو", "Sourdough · avocado · chili": "خبز مخمّر · أفوكادو · فلفل حار",
  "Eggs and halloumi": "بيض وجبنة حلومي", "Two eggs · grilled halloumi": "بيضتان · حلومي مشوي",
  "Ethiopia Yirgacheffe": "إثيوبيا يرغاتشيفي", "Whole bean · floral · citrus": "حبوب كاملة · زهري · حمضيات",
  "House blend 500 g": "خلطة المنزل 500 غ", "Whole bean · chocolate · nut": "حبوب كاملة · شوكولاتة · مكسرات",
  "Contains caffeine": "يحتوي على كافيين", "Made fresh daily": "يُحضَّر طازجًا كل يوم", "Small batch": "دفعات صغيرة",
  "Ready in": "جاهز خلال", "Serving": "التقديم", "5 min": "5 دقائق", "10 min": "10 دقائق", "1 person": "شخص واحد",
  "Size": "الحجم", "Small": "صغير", "Medium": "متوسط", "Large": "كبير",
  "Full cream": "كامل الدسم", "Skimmed": "قليل الدسم", "Oat": "شوفان", "Lactose-free": "خالٍ من اللاكتوز",
  "Extras": "إضافات", "Extra shot": "جرعة إضافية", "Vanilla syrup": "شراب الفانيليا", "Caramel syrup": "شراب الكراميل",
  "Hazelnut syrup": "شراب البندق", "Whipped cream": "كريمة مخفوقة",
  "Warm it up": "تسخين", "No": "لا", "Yes": "نعم", "Add-ons": "الإضافات", "Butter": "زبدة", "Jam": "مربى", "Cheese": "جبنة",
};

const ar = (text: string): string => AR[text] ?? text;
const localized = (value: LocalizedText): LocalizedText => ({ ...value, ar: ar(value.en ?? "") });
// Product detail lines are plain English strings in the catalog fixture, or { en, ar } pairs (bundle facts): both get Arabic here.
const detailText = (value: CatalogLocalizedText | string): LocalizedText => localized(typeof value === "string" ? { en: value } : value);
// Optional fields are left out when there is no value (exactOptionalPropertyTypes: an optional field cannot hold undefined).
const maybe = <K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } => (value === undefined ? {} : { [key]: value }) as { [P in K]?: V };

/** The Northside demo catalog in Arabic: the same products, prices, photos and sections as the English fixture. */
export const siteDataFixtureAr: SiteData = {
  ...siteDataFixture,
  currency: "ج.م",
  catalog: {
    ...siteDataFixture.catalog,
    categories: siteDataFixture.catalog.categories.map((category) => ({ ...category, title: localized(category.title) })),
    products: siteDataFixture.catalog.products.map((product) => ({
      ...product,
      title: localized(product.title),
      ...maybe("description", product.description && localized(product.description)),
      ...maybe("summary", product.summary && ar(product.summary)),
      ...maybe("details", product.details && {
        ...maybe("tags", product.details.tags?.map(detailText)),
        ...maybe("facts", product.details.facts?.map((fact) => ({ label: detailText(fact.label), value: detailText(fact.value) }))),
        ...maybe("includes", product.details.includes?.map(detailText)),
      }),
      options: product.options.map((group) => ({
        ...group,
        title: localized(group.title),
        values: group.values.map((value) => (typeof value === "string" ? localized({ en: value }) : "label" in value ? { ...value, label: detailText(value.label) } : value)),
        ...maybe("defaultValue", group.defaultValue && ar(group.defaultValue)),
      })),
    })),
  },
  liveOffers: siteDataFixture.liveOffers && {
    products: siteDataFixture.liveOffers.products,
    offers: siteDataFixture.liveOffers.offers.map((offer) => ({
      ...offer,
      ...maybe("title", offer.title && ar(offer.title)),
      ...maybe("description", offer.description && ar(offer.description)),
    })),
  },
  presentation: {
    ...maybe("chips", siteDataFixture.presentation.chips?.map((chip) => ({ ...chip, label: ar(chip.label) }))),
  },
  settings: {
    ...siteDataFixture.settings,
    business: { name: "مقهى نورثسايد", area: "شارع كوين ويست، القاهرة" },
  },
};

/** The Northside demo profile in Arabic: the English demo's data with Arabic text and the RTL language set. */
export const northsideDemoProfileAr: BusinessProfileViewModel = {
  ...northsideDemoProfile,
  language: "ar",
  direction: "rtl",
  catalogSearchLabel: "ابحث عن القهوة والمعجنات والمزيد",
  brandName: "مقهى نورثسايد",
  businessName: "مقهى نورثسايد",
  logo: { src: northsideDemoProfile.logo.src, alt: "شعار مقهى نورثسايد" },
  location: "شارع كوين ويست، تورنتو",
  openStatus: "مفتوح الآن · حتى 5:00 م",
  rating: "4.9",
  update: { label: "تحديث اليوم", age: "قبل 15 دقيقة", message: "المخبوزات الطازجة متاحة من 7:30 ص." },
  services: [
    { ...northsideDemoProfile.services[0]!, title: "قهوة مختارة", description: "إسبريسو وتحضير بالدفعات ومصادر أحادية متغيرة.", points: ["إسبريسو وتحضير بالدفعات", "مصادر أحادية متغيرة", "يُحضَّر عند الطلب"], price: "60.00 ج.م" },
    { ...northsideDemoProfile.services[1]!, title: "خدمة البار", description: "خدمة قهوة ومعجنات لمناسبتك القادمة.", points: ["بار باريستا وإسبريسو", "معجنات من مخبزنا", "تجهيز حتى 50 ضيفًا"], price: "2500.00 ج.م" },
    { ...northsideDemoProfile.services[2]!, title: "لحظة مميزة", description: "احجز غرفتنا المشمسة الخلفية لمناسبة صغيرة.", points: ["تتسع لـ 20 ضيفًا", "باقة قهوة ومعجنات", "حجز مسبق"], price: "1200.00 ج.م" },
  ],
  topPicks: [
    { ...northsideDemoProfile.topPicks[0]!, name: "نورثسايد\nفلات وايت", description: "إسبريسو مزدوج، حليب شوفان ناعم", price: "5.50 ج.م", image: { ...northsideDemoProfile.topPicks[0]!.image, alt: "فلات وايت نورثسايد" } },
    { ...northsideDemoProfile.topPicks[1]!, name: "بن الهال\nالصباحي", description: "معجون في المكان كل صباح", price: "4.25 ج.م", image: { ...northsideDemoProfile.topPicks[1]!.image, alt: "بن الهال الصباحي" } },
    { ...northsideDemoProfile.topPicks[2]!, name: "أحادي المصدر\nبور أوفر", description: "حبوب متغيرة، تُحضَّر عند الطلب", price: "6.00 ج.م", image: { ...northsideDemoProfile.topPicks[2]!.image, alt: "بور أوفر أحادي المصدر" } },
  ],
  testimonials: [
    { quote: "أفضل فلات وايت في الجهة الغربية، وبن الهال لا يُقاوَم.", author: "مايا ر.", rating: "5.0", note: "زبونة دائمة منذ 2022" },
    { quote: "مكان رائع لبداية اليوم. الفريق يتذكر طلبك.", author: "جيمس ت.", rating: "5.0", note: "من رواد الحي" },
    { quote: "دافئ وهادئ، وفنجانه دائمًا جيد.", author: "لينا ك.", rating: "5.0", note: "زرته الأسبوع الماضي" },
  ],
  about: {
    heading: "عن نورثسايد",
    body: "نورثسايد مقهى ومخبز في الحي، في شارع كوين ويست.\n\nنقدم قهوة من محامص محلية، ونخبز المعجنات في المكان.",
  },
  gallery: northsideDemoProfile.gallery.map((image) => ({ ...image, alt: "البار" })),
  socialLinks: [
    { ...northsideDemoProfile.socialLinks[0]!, label: "إنستغرام", handle: "@northside" },
    { ...northsideDemoProfile.socialLinks[1]!, label: "تيك توك", handle: "@northsidecoffee" },
    { ...northsideDemoProfile.socialLinks[2]!, label: "فيسبوك", handle: "مقهى نورثسايد" },
  ],
  openingHours: [
    { day: "الإثنين – الجمعة", hours: "7:00 ص – 6:00 م" },
    { day: "السبت", hours: "8:00 ص – 5:00 م" },
    { day: "الأحد", hours: "8:00 ص – 4:00 م" },
  ],
  branches: [
    { ...northsideDemoProfile.branches[0]!, name: "شارع كوين ويست", address: "1148 شارع كوين ويست" },
    { ...northsideDemoProfile.branches[1]!, name: "سوق كينزينغتون", address: "31 شارع بالدوين" },
    { ...northsideDemoProfile.branches[2]!, name: "ذا جانكشن", address: "2705 شارع داندس الغربي" },
  ],
  faqs: [
    { question: "هل عندكم حليب نباتي؟", answer: "نعم، حليب الشوفان وحليب اللوز متوفران دائمًا." },
    { question: "هل يمكنني حجز طاولة؟", answer: "الزيارة بدون حجز مرحب بها. اتصل بنا للمجموعات من ستة أشخاص أو أكثر." },
    { question: "هل الكلاب مرحب بها؟", answer: "الكلاب الودودة مرحب بها في الفناء." },
    { question: "هل أنتم مفتوحون أيام الأحد؟", answer: "نعم. أيام الأحد من 8:00 ص إلى 4:00 م." },
    { question: "كيف يمكنني الدفع؟", answer: "نقبل إنستاباي وفودافون كاش." },
  ],
  payments: [{ src: "/profile-assets/site/assets/icon-instapay.svg", alt: "إنستاباي" }, { src: "/profile-assets/site/assets/icon-vodafone.svg", alt: "فودافون كاش" }],
  ...maybe("wifi", northsideDemoProfile.wifi && {
    ...northsideDemoProfile.wifi,
    fields: [
      { name: "name", type: "text", required: true, label: "الاسم" },
      { name: "phone", type: "phone", required: true, label: "رقم الهاتف" },
      { name: "instagram", type: "text", required: false, label: "رابط إنستغرام (اختياري)" },
    ],
  }),
};
