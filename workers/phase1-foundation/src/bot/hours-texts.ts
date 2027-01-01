// Owns the words of the opening hours and of stopping orders (hours.ts, hours-preview.ts, hours-write.ts, order-stop-chat.ts), in Egyptian Arabic.
import { MAX_SPECIAL_DATES } from "../profile-ui/site/opening-schedule";
import { BEGUN_BEFORE_MS, type OrderStopType, type StopDuration } from "../domain/order-stops";
import type { DayHours } from "../domain/opening-hours-edit";
import { specialText } from "./special-menu-texts";
import { clock, counted, reportText } from "./texts";

const late = counted(BEGUN_BEFORE_MS / 60_000, "دقيقة", "دقيقتين", "دقايق", "دقيقة");
const types: Record<OrderStopType, string> = { dine_in: "الطلب في المكان", delivery: "الدليفري", pickup: "الاستلام" };
const typeName = (type: OrderStopType | "all", booking = false) => type === "all" ? "كل الطلبات" : type === "pickup" && booking ? "الحجز" : types[type];
/** "النهارده 10 ص", "بكرة 10 ص", "يوم الجمعة 10 ص": `at` is minutes from the start of today. */
const when = (at: number, weekday: number) => { const day = Math.floor(at / 1440); return `${day === 0 ? "" : day === 1 ? "بكرة " : `يوم ${specialText.weekday((weekday + day) % 7)} `}الساعة ${clock(((at % 1440) + 1440) % 1440)}`; };
const earlier = "الطلبات اللي وصلتك قبل كده، حتى المحجوز منها لبعدين، زي ما هي. كمّلها أو اعتذر عنها.";
const arriving = `ولو دليفري أو استلام كان بيتبعت وقتها، ممكن يوصل لحد ${late}.`;

export const hoursText = {
  when, typeName,
  hours: (hours: DayHours) => hours.map(([start, end]) => end - start === 1440 || start === end ? "24 ساعة" : reportText.hoursOf(start, end)).join("، و") || "مقفول",
  list: (day: string, hours: string) => `• ${day}: ${hours}`,
  change: (before: string, after: string) => `${before} ← ${after}`,
  today: "النهارده",
  onDate: (date: string, today: string) => date === today ? `النهارده (${specialText.day(date)})` : specialText.day(date),

  yours: "مواعيدك:",
  notSet: "لسه مفيش مواعيد على صفحتك. ابعتها، زي: \"نفتح من 10 الصبح لـ 2 بالليل كل يوم\".",
  openUntil: (until: string | null) => until ? `دلوقتي فاتحين، وبنقفل ${until}.` : "دلوقتي فاتحين.",
  closedUntil: (until: string | null) => until ? `دلوقتي مقفولين، وبنفتح ${until}.` : "دلوقتي مقفولين.",
  special: "أيام مواعيدها مختلفة:",
  override: (open: boolean, until: string | null) => `فيه جدول من التطبيق مخلّي الصفحة ${open ? "مفتوحة" : "مقفولة"} ${until ? `لحد ${until}` : "لحد ما توقفه"}.`,
  stopped: (name: string, until: string | null) => `• ${name}: واقف ${until ? `لحد ${until}، وبيرجع لوحده` : "لحد ما تفتحه"}`,
  stops: "طلبات واقفة:",

  what: "عايز إيه في المواعيد؟",
  acts: { show: "أعرف المواعيد", week: "أغيّر مواعيد الأسبوع", date: "يوم واحد بس", today: "قافلين النهارده", stop: "أوقف الطلبات بس", open: "أفتح تاني" },
  closeWhat: "تقفل الكافيه كله النهارده، ولا توقف الطلبات بس والصفحة تفضل مفتوحة؟",
  whichDays: "أنهي أيام؟ اختار، أو اكتبها زي \"من الحد للخميس\".",
  everyDay: "كل يوم",
  whichDate: "أنهي يوم؟ اختار، أو اكتب التاريخ زي \"5/3\".",
  tomorrow: "بكرة",
  whichTimes: "من الساعة كام لكام؟ اكتبها زي \"من 10 الصبح لـ 2 بالليل\"، ولو فترتين اكتب الاتنين.",
  closedDay: "مقفول",
  allDay: "24 ساعة",
  morningOrNight: (hour: string) => `الساعة ${hour} الصبح ولا بالليل؟`,
  closesWhen: "وبتقفل الساعة كام؟ اكتبها زي \"2 بالليل\".",
  opensWhen: "وبتفتح الساعة كام؟ اكتبها زي \"10 الصبح\".",

  confirmWeek: "تعديل مواعيدك، كل أسبوع:",
  confirmDate: (date: string) => `${date} بس:`,
  thenUsual: "وبعد اليوم ده المواعيد العادية بترجع لوحدها.",
  ask: "أعدّل؟",
  menuOutside: (name: string, hours: string, all: boolean) => `خد بالك: "${name}" (${hours}) ${all ? "هيبقى كله" : "جزء منه هيبقى"} بره المواعيد الجديدة.`,
  closedNow: (until: string | null) => `خد بالك: كده الكافيه هيبقى مقفول دلوقتي${until ? `، وهيفتح ${until}` : ""}.`,
  ownTimes: (names: string[]) => `${names.join(" و")} ليه مواعيد طلب لوحده من التطبيق، ومش هتتغيّر.`,
  draftWaits: "عندك مواعيد متعدّلة في التطبيق ولسه متنشرتش. مش هتتنشر مع ده.",
  overridden: "وفيه جدول مواعيد شغال من التطبيق دلوقتي، وهو اللي بيحكم لحد ما يخلص.",
  changedMeanwhile: "المواعيد اتغيّرت بعد ما سألتك، فراجع تاني:",
  already: "مفيش حاجة تتغيّر، المواعيد كده فعلًا.",
  done: (lines: string) => `تمام، عدّلت المواعيد:\n${lines}`,
  undone: "رجّعت اللي فات: المواعيد زي ما كانت.",
  changedSince: "المواعيد اتغيّرت بعد كده، فمش هرجّعها من غير ما تشوفها. غيّرها بنفسك.",

  confirmToday: (date: string) => `هقفل الكافيه ${date}:`,
  noNewOrders: "الصفحة هتقول مقفول، ومفيش طلبات جديدة لحد ما تفتح.",
  noNewOrdersOnly: "مفيش طلبات جديدة النهارده.",
  reopens: (at: string | null) => at ? `هيفتح لوحده ${at}.` : "وبكرة بيرجع زي العادة لوحده.",
  earlier, arriving,
  askClose: "أقفل؟",
  closed: (date: string, back: string) => `تمام، الكافيه مقفول ${date}. ${back}`,
  alreadyClosed: "الكافيه مقفول النهارده فعلًا.",
  confirmOpen: (date: string) => `هفتح الكافيه تاني ${date}:`,
  askOpen: "أفتح؟",
  opened: (hours: string) => `تمام، الكافيه رجع لمواعيد النهارده: ${hours}.`,
  notClosed: "مفيش حاجة مقفولة أو طلبات واقفة.",
  openWhat: "أفتح إيه؟",
  openDay: "الكافيه النهارده",
  openOrders: "الطلبات الواقفة",

  whichType: "أوقف أنهي طلبات؟",
  howLong: "لحد إمتى؟",
  onlyThese: "المدة دي مش متاحة. المتاح دول:",
  durations: { "30_minutes": "نص ساعة", today: "بقية النهارده", until_on: "لحد ما أفتحها" } satisfies Record<StopDuration, string>,
  confirmStop: (name: string) => `هوقف ${name}، والصفحة والمنيو هيفضلوا مفتوحين.`,
  stopBack: (duration: StopDuration, until: string) => duration === "30_minutes" ? "هترجع لوحدها بعد نص ساعة." : duration === "today" ? `هترجع لوحدها ${until}.` : "مش هترجع لوحدها: ابعت \"افتح الطلبات\" لما تجهز.",
  askStop: "أوقف؟",
  stoppedNow: (name: string, until: string | null) => `تمام، وقفت ${name}${until ? ` لحد ${until}، وبترجع لوحدها` : " لحد ما تفتحها"}.`,
  confirmResume: (names: string) => `هرجّع ${names} دلوقتي. أفتح؟`,
  resumed: (names: string) => `تمام، رجّعت ${names}.`,
  stillClosed: "بس المواعيد بتقول مقفول دلوقتي، فالطلبات هتبدأ مع الفتح.",
  stopUndone: "رجّعت اللي فات: الطلبات زي ما كانت.",
  stopsChangedSince: "وقف الطلبات اتغيّر أو خلص بعد كده، فمش هرجّعه. لو محتاج، ابعت \"وقف الطلبات\" أو \"افتح الطلبات\".",
  stopsChanged: "حالة الطلبات اتغيّرت بعد ما سألتك، فراجع تاني:",

  publishFirst: "انشر صفحتك من التطبيق الأول، وبعدها أقدر أعمل ده من هنا.",
  noOrders: "صفحتك مش بتاخد النوع ده من الطلبات.",
  notInPlan: "وقف الطلبات مش ضمن باقتك.",
  notOperating: "الطلبات بتتوقف من صفحة فرع، والبوت مربوط بالصفحة الرئيسية. اربطه بصفحة الفرع من التطبيق.",
  scheduled: "مواعيد الأسبوع عندك جاية من جدول في التطبيق، فغيّرها من شاشة الجداول هناك.",
  overrideOpen: "فيه جدول من التطبيق مخلّي الكافيه مفتوح دلوقتي، فلازم توقفه من التطبيق الأول. من هنا أقدر أوقف الطلبات بس.",
  unreadable: "مواعيدك مكتوبة في التطبيق بطريقة مقدرش أقراها. ابعت مواعيد كل الأيام مرة واحدة، أو عدّلها من التطبيق.",
  allClosed: "مينفعش كل أيام الأسبوع تبقى مقفولة: الصفحة هتفهم إن مفيش مواعيد وتفضل تاخد طلبات. لو عايز توقف، ابعت \"وقف الطلبات\".",
  overlap: "المواعيد دي داخلة في بعض أو في مواعيد اليوم اللي بعده. ابعتها تاني من غير تداخل.",
  tooMany: `وصلت لأقصى عدد أيام خاصة (${MAX_SPECIAL_DATES}). امسح القديم من التطبيق وجرّب تاني.`,
  inApp: "التعديل ده كبير على البوت. اعمله من التطبيق.",
  oneDate: "من هنا بغيّر يوم واحد في المرة (زي \"بكرة هنفتح من 4 العصر\")، والتاريخ لازم يكون لسه جاي. لفترة أطول استخدم التطبيق.",
} as const;
