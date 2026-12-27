// The words of the window and the small line about orders that rang no phone, in English and Arabic.
import { arCount, enCount } from "@/apps/shared/plural";

export const unrungWords = (ar: boolean) => (ar ? {
  title: (n: number) => (n === 1 ? "طلب واحد في الانتظار" : `${arCount(n, ["طلب واحد", "طلبان", "طلبات", "طلبًا"])} في الانتظار`),
  age: (minutes: number) => (minutes < 1 ? "الآن" : `منذ ${arCount(minutes, ["دقيقة", "دقيقتين", "دقائق", "دقيقة"])}`),
  see: "عرض الطلبات", show: "عرض",
  alertsOff: "التنبيهات متوقفة على هذا الهاتف، لذلك لم يرن.",
  notReached: "لم يصل التنبيه إلى أي هاتف.",
  noCashier: "لم يرن أي هاتف. لم يتم إعداد هاتف للكاشير.",
  unanswered: "لم يرن أي هاتف، ولم يرد أحد منذ 3 دقائق.",
  onCashier: "الطلب على هاتف الكاشير.",
  notSaved: "تعذر حفظه على هذا الهاتف. أغلق التطبيق وافتحه من جديد.",
  turnOn: "تشغيل التنبيهات", howAllow: "طريقة السماح", how: "طريقة تشغيل التنبيهات", connect: "توصيل هاتف",
} : {
  title: (n: number) => `${enCount(n, "order")} ${n === 1 ? "is" : "are"} waiting`,
  age: (minutes: number) => (minutes < 1 ? "now" : `${minutes} min ago`),
  see: "See the orders", show: "Show",
  alertsOff: "Alerts are off on this phone, so it did not ring.",
  notReached: "The alert did not reach any phone.",
  noCashier: "No phone rang. No cashier phone is set up.",
  unanswered: "No phone rang, and nobody has answered for 3 minutes.",
  onCashier: "The cashier phone has it.",
  notSaved: "Could not save it on this phone. Close the app and open it again.",
  turnOn: "Turn on alerts", howAllow: "How to allow", how: "How to turn on alerts", connect: "Connect a phone",
});
