// Owns the words of the message about orders nobody confirmed yet (order-waiting.ts).
import { clock, counted, reportText } from "./texts";

export const waitingText = {
  title: (n: number) => `⏰ ${counted(n, "طلب واحد مستني", "طلبين مستنيين", "طلبات مستنية", "طلب مستني")} التأكيد من 5 دقايق أو أكتر:`,
  table: (table: string) => `ترابيزة ${table}`,
  delivery: reportText.modes.delivery,
  pickup: reportText.modes.pickup,
  clock,
  money: reportText.money,
  more: reportText.more,
} as const;
