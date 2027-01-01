// Owns the words of special menus: making one (special-menu.ts, special-menu-items.ts, special-menu-preview.ts, special-menu-save.ts), then the
// ones there are (special-menu-manage.ts, special-menu-days.ts), in Egyptian Arabic, and the names a menu starts with. Names typed by the owner and names in the menu are data: they are only ever put between quotes.
import type { Occasion } from "./special-menu-draft";
import type { MenuTime } from "../domain/menu-times";
import { clock, counted } from "./texts";

const format = (options: Intl.DateTimeFormatOptions) => { const made = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "UTC", ...options }); return (date: string) => made.format(new Date(date)); };
const day = format({ weekday: "long", day: "numeric", month: "long" }), shortDay = format({ day: "numeric", month: "long" }), year = (date: string) => date.slice(0, 4);
/** 2027-01-03 is a Sunday. */
const weekday = (index: number) => format({ weekday: "long" })(`2027-01-0${3 + index}`);
const ENGLISH = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const days = (n: number) => counted(n, "يوم واحد", "يومين", "أيام", "يوم");
const dates = (from: string, to: string) => from === to ? `${day(from)} ${year(from)}` : `من ${day(from)} لـ ${day(to)} ${year(to)}`;
const range = (from: string, to: string) => from === to ? day(from) : `من ${shortDay(from)} لـ ${shortDay(to)}`;
const everyWeek = (on: readonly number[]) => `كل ${on.map((index) => weekday(index).replace(/^ال/, "")).join(" و")}`;
const pairOfHours = ([from, to]: readonly [number, number], opens?: number) => from === to ? "اليوم كله لحد ما تقفل" : `من ${clock(from)} ${to === opens ? "لحد ما تقفل" : `لـ ${clock(to)}`}`;
/** A line of the confirmation; with what it was, both. */
const line = (label: string) => (now: string, old?: string) => `• ${label}: ${old === undefined ? now : `كانت ${old}، وهتبقى ${now}`}`;
const NAMES: Partial<Record<Occasion, { ar: string; en: string }>> = { ramadan: { ar: "منيو رمضان", en: "Ramadan menu" }, last_ten: { ar: "منيو العشر الأواخر", en: "Last ten days menu" },
  fitr: { ar: "منيو عيد الفطر", en: "Eid al-Fitr menu" }, adha: { ar: "منيو عيد الأضحى", en: "Eid al-Adha menu" }, christmas: { ar: "منيو الكريسماس", en: "Christmas menu" } };

export const specialText = {
  day, weekday, dates, range,
  /** The name until the owner types another. */
  nameOf: (occasion: Occasion | undefined, on: readonly number[] = []): { ar: string; en: string } => NAMES[occasion!] ?? (on.join() === "5,6" ? { ar: "منيو الويكند", en: "Weekend menu" }
    : on.length === 1 ? { ar: `منيو ${weekday(on[0]!)}`, en: `${ENGLISH[on[0]!]} menu` } : { ar: "منيو خاص", en: "Special menu" }),
  quoted: (name: string) => `"${name}"`,

  whichOccasion: "المنيو الخاص ده لإيه؟ اختار، أو اكتب الأيام أو التاريخ زي \"من الحد للأربع\" أو \"من 5/3 لـ 10/3\".",
  occasions: { weekend: "الويكند", days: "أيام في الأسبوع", ramadan: "رمضان", last_ten: "العشر الأواخر", fitr: "عيد الفطر", adha: "عيد الأضحى", christmas: "الكريسماس", dates: "تاريخ معيّن" },
  whichEid: "أنهي عيد؟",
  whichChristmas: "الكريسماس عندك يوم كام؟",
  whichDays: "اختار الأيام، وبعدين دوس تمام.",
  pickDay: "اختار يوم واحد على الأقل.",
  repeat: (on: readonly number[]) => `المنيو ده لأيام: ${on.map(weekday).join("، ")}. كل أسبوع، ولا المرة الجاية بس؟`,
  everyWeek: "كل أسبوع",
  once: (from: string, to: string) => `الجاي بس (${range(from, to)})`,
  propose: (name: string, from: string, to: string, moon: boolean) => `"${name}": ${dates(from, to)}.${moon ? "\nده حسب التقويم، والهلال ممكن يفرّق يوم. قدّمه أو أخّره، أو اكتب تاريخ تاني." : ""}`,
  whichDates: "اكتب التاريخ، يوم واحد زي \"5/3\" أو من يوم ليوم زي \"من 5/3 لـ 10/3\".",
  badDates: "التاريخ ده عدّى أو مش واضح. اكتبه زي \"5/3\" أو \"من 5/3 لـ 10/3\" (اليوم وبعده الشهر).",
  whichMode: (name: string) => `في وقت "${name}"، الزباين يطلبوا منه هو بس، ولا الأصناف دي زيادة على المنيو العادي؟`,
  nothingToAdd: "\n(الزيادة للأصناف اللي ليها مواعيد، وكل أصنافك شغالة طول اليوم.)",
  only: "المنيو ده بس",
  added: "زيادة على العادي",

  otherItems: "أصناف تانية",
  section: (at: number, of: number, title: string, name: string, chosen: number) => `"${name}" - قسم ${at} من ${of}: ${title}\nدوس على الصنف تختاره أو تشيله، أو اكتب أسماء الأصناف.\nاخترت لحد دلوقتي: ${chosen}`,
  ticked: (names: readonly string[]) => `ضفت: ${names.join("، ")}`,
  noSuchItem: "ملقتش الاسم ده في الأصناف. اكتبه زي ما هو في المنيو، أو دوس على الأصناف.",
  pickFirst: "لسه ما اخترتش ولا صنف. اختار صنف واحد على الأقل.",

  whichHours: "المنيو يشتغل من الساعة كام لكام؟ اكتبها زي \"من 6 المغرب لـ 2 بالليل\".",
  badHours: "مش واضح صباحًا ولا مساءً. اكتبها زي \"من 6 المغرب لـ 2 بالليل\" أو \"18:00 - 02:00\".",
  whichName: (most: number) => `اكتب اسم المنيو، لحد ${most} حرف. الزباين هيشوفوه.`,
  badName: (most: number) => `الاسم طويل. اكتبه في ${most} حرف أو أقل.`,

  confirm: (name: string) => `منيو جديد: "${name}"`,
  changing: (old: string, name: string) => `تعديل "${old}"${old === name ? "" : `، واسمه هيبقى "${name}"`}`,
  again: (name: string) => `"${name}" من تاني`,
  /** The days of a menu, or its dates. */
  when: ({ from, to, days: on }: Pick<MenuTime, "from" | "to" | "days">): string => !from && !to ? on ? everyWeek(on) : "كل يوم"
    : `${from && to ? dates(from, to) : from ? `من ${day(from)} ${year(from)}` : `لحد ${day(to!)} ${year(to!)}`}${on ? ` (${on.map(weekday).join(" و")} بس)` : ""}`,
  hoursOf: (hours: MenuTime["hours"], opens?: number): string => hours.map((pair) => pairOfHours(pair, opens)).join("، و"),
  days: line("الأيام"),
  hours: line("الساعات"),
  /** Names, and how many more there are. */
  some: (names: readonly string[], more: number): string => `${names.join("، ")}${more > 0 ? ` وكمان ${more}` : ""}`,
  items: (names: readonly string[], more: number): string => `• الأصناف (${names.length + more}): ${specialText.some(names, more)}`,
  adding: (names: string) => `• هيتضاف: ${names}`,
  removing: (names: string) => `• هيتشال: ${names}`,
  staysOn: (names: string) => `• هيفضل فيه: ${names}. موجود في المنيو ده بس، فلو اتشال منه هيبقى شغال كل يوم. لو مش عايزه اخفيه.`,
  hiddenNow: (names: string) => `• مخفي دلوقتي ومش هيظهر: ${names}`,
  gone: (names: string) => `• كان فيه واتمسح من المنيو: ${names}`,
  onlyThis: "• وقتها مفيش غير الأصناف دي تتطلب، وباقي المنيو بيقف.",
  addedToUsual: "• الأصناف دي زيادة، والمنيو العادي شغال زي ما هو.",
  unaffected: (n: number) => `• ${counted(n, "صنف من اللي اخترتهم شغال", "صنفين من اللي اخترتهم شغالين", "أصناف من اللي اخترتهم شغالة", "صنف من اللي اخترتهم شغال")} طول اليوم أصلًا، فمش محتاج يتضاف.`,
  cannotJoin: (names: readonly string[]) => `• مش هيدخل: ${names.join("، ")}. ده شغال طول اليوم جوه قسم ليه مواعيد. غيّر مواعيده من التطبيق الأول.`,
  onDays: (on: readonly number[]) => `أيام ${on.map(weekday).join(" و")}`,
  forDays: (n: number, from: string, to: string) => `${n === 1 ? "" : `${days(n)} `}${range(from, to)}`,
  replaces: (name: string, when: string, back: string | null) => `• بدل "${name}" ${when}${back ? `، وبيرجع ${day(back)}` : ""}`,
  givesWay: (name: string, when: string) => `• "${name}" هو اللي هيشتغل ${when}`,
  after: (date: string, name: string | null) => `• بعده، من ${day(date)}: ${name ? `"${name}"` : "المنيو العادي"}`,
  otherDays: "• باقي الأيام: من غير تغيير",
  ask: "أعمله؟",
  askChange: "أنفّذ التعديل؟",
  askAgain: "أشغّله؟",
  whatToChange: "عايز تغيّر إيه؟",
  changedMeanwhile: "المنيو اتغيّر من التطبيق بعد ما سألتك، فراجع تاني:",
  clash: (name: string, old: string, when: string) => `"${name}" و"${old}" على نفس الأيام (${when}). أنهي فيهم يشتغل؟`,

  done: (name: string) => `تمام، عملت "${name}"`,
  changed: (name: string) => `تمام، عدّلت "${name}"`,
  usedAgain: (name: string) => `تمام، "${name}" رجع في مواعيده الجديدة`,
  restored: (name: string) => `رجّعت اللي فات: "${name}" زي ما كان`,
  undone: (name: string) => `رجّعت اللي فات: "${name}" اتشال والمنيو زي ما كان`,
  changedSince: "مواعيد المنيو اتغيّرت بعد كده، فمش هرجّعها من غير ما تشوفها. غيّرها من التطبيق.",
  tooBigToUndo: "التعديل ده كبير على التراجع. غيّره من التطبيق.",
  menuGone: (name: string) => `"${name}" اتمسح من التطبيق، فمفيش حاجة تتعدّل.`,
  notInPlan: "مواعيد المنيو مش ضمن باقتك.",
  linked: "المنيو ده جاي من صفحة تانية، فبيتعدّل من هناك.",
  tooMany: (most: number) => `عندك ${most} مواعيد في المنيو، وده الحد. امسح واحد قديم من التطبيق وجرّب تاني.`,
  noItems: "مفيش أصناف ظاهرة في المنيو لسه. ضيفها الأول.",
  typeIt: "اكتب المنيو الخاص عايزه لإيه، زي \"منيو رمضان\" أو \"منيو خاص بالجمعة\".",

  named: (name: string, hours = "") => `"${name}"${hours ? ` ${hours}` : ""}`,
  /** What guests get on a day: the menus that run alone, the usual one where it shows, and what is added to it. */
  onThatDay: (alone: readonly string[], usual: boolean, added: readonly string[]) => [[...alone, ...(usual ? ["المنيو العادي"] : [])].join("، و"), ...(added.length ? [`وزيادة عليه ${added.join("، و")}`] : [])].join(" "),
  todayRuns: (date: string, what: string) => `النهارده (${day(date)}): ${what}`,
  dayRuns: (date: string, what: string) => `${day(date)}: ${what}`,
  nextDays: (n: number) => `الـ${n} يوم الجايين:`,
  runs: (when: string, what: string) => `• ${when}: ${what}`,
  later: "وبعد كده:",
  ended: (names: readonly string[]) => `خلصت ومحفوظة: ${names.map((name) => `"${name}"`).join("، ")}`,
  over: (name: string) => `"${name}" خلص، ومحفوظ لو عايز تشغّله تاني.`,
  noneYet: "مفيش منيوهات خاصة عندك لسه، والمنيو العادي شغال كل يوم.",
  noneToEnd: "مفيش منيو خاص شغال أو جاي عشان يقف.",
  noneToChange: "مفيش منيو خاص شغال أو جاي عشان يتعدّل.",
  noneOver: "مفيش منيو خاص خلص ومحفوظ عشان يشتغل تاني.",
  notFound: "ملقتش منيو خاص بالاسم ده.",
  which: { end: "أنهي منيو يقف؟", again: "أنهي منيو يشتغل تاني؟", change: "أنهي منيو تعدّله؟" },
  alreadyOn: (name: string, when: string) => `"${name}" شغال أو جاي أصلًا: ${when}.`,
  deleteInApp: "المسح النهائي من التطبيق بس. من هنا أقدر أوقفه، ويفضل محفوظ.",

  whenToEnd: (name: string, when: string) => `"${name}" (${when}). يقف إمتى؟`,
  ending: { now: (name: string) => `"${name}" هيقف دلوقتي.`, after: (name: string) => `"${name}" هيقف بعد النهارده.`, off: (name: string) => `"${name}" هيقف خالص.`, cancel: (name: string) => `"${name}" هيتلغي قبل ما يبدأ.` },
  skipping: (name: string, when: string) => `"${name}" مش هيشتغل ${when} بس.`,
  insteadNow: (what: string) => `• بداله من دلوقتي: ${what}`,
  insteadFrom: (date: string, what: string) => `• بداله، ${day(date)}: ${what}`,
  backOn: (date: string) => `• وبيرجع ${day(date)}`,
  stopsToo: (names: string) => `• مش هتتطلب من غيره: ${names}`,
  keeps: "• هيفضل محفوظ بأصنافه لو عايز تشغّله تاني.",
  askEnd: "أنفّذ؟",
  endDone: { now: (name: string) => `تمام، وقفت "${name}"`, after: (name: string) => `تمام، "${name}" هيقف بعد النهارده`, skip: (name: string) => `تمام، "${name}" مش هيشتغل المرة دي` },
  skipName: (name: string, most: number) => ({ ar: `إجازة ${name}`.slice(0, most), en: "Special menu day off" }),
  oneDayName: (name: string, date: string, most: number) => `${name} ${shortDay(date)}`.slice(0, most),

  buttons: { now: "دلوقتي", after: "بعد النهارده", off: "خالص", offNow: "خالص من دلوقتي", offAfter: "خالص بعد النهارده", skip: (when: string) => `المرة دي بس (${when})`, end: "وقف منيو", change: "عدّل منيو", again: "شغّل منيو محفوظ", make: "منيو جديد",
    ok: "تمام", earlier: "يوم قبل", later: "يوم بعد", otherDates: "تاريخ تاني", otherDays: "غيّر الأيام", back: "رجوع", all: "الكل", none: "ولا حاجة", next: "القسم اللي بعده", last: "خلصت",
    finish: "كفاية كده", more: (page: number, of: number) => `باقي القسم (${page}/${of})`, wholeDay: "اليوم كله", theNew: (name: string) => `الجديد: ${name}`,
    oneDay: "يوم واحد بس", items: "غيّر الأصناف", when: "غيّر الأيام", hours: "غيّر الساعات", name: "غيّر الاسم" },
} as const;
