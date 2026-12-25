// Suggestion: a checkout offer that is on and barely used: 3 times or fewer in 30 days. Meal offers are sold as items and are
// not counted here. An offer's age is its first day, or else its first use; with neither it is left out. No amount.
import { dealSentence, draftOf } from "../../screens/live-editor/editors/order-deal-builder";
import { addDays } from "../sales";
import { currencyLabel } from "../../screens/live-editor/editors/currency";
import { adviceCopy } from "./copy";
import type { Suggestion } from "./types";

const DAYS = 30, FEW = 3, OLD = 14;

const offer: Suggestion = ({ advice, data, currency, locale, itemName }) => {
  const t = adviceCopy[locale], since = addDays(data.today, -OLD);
  let found: { id: string; name: string; uses: number } | null = null;
  for (const deal of advice.offers) {
    let first = "", name = "", uses = 0;
    for (const day of data.days) {
      const used = day.sales?.offers.find(([key]) => key === deal.id);
      if (!used) continue;
      first ||= day.day;
      name = used[1];
      if (day.day >= addDays(data.today, -DAYS)) uses += used[2];
    }
    const start = deal.from ?? first;
    if (!start || start > since || uses > FEW || (found && found.uses <= uses)) continue;
    const menu = new Map(data.menu.map(([id, en, ar]) => [id, locale === "ar" ? ar : en]));
    found = { id: deal.id, uses, name: deal.name ?? (name || dealSentence(draftOf(deal), locale, (id) => itemName({ id, name: menu.get(id) ?? id }), currencyLabel(currency as Parameters<typeof currencyLabel>[0], locale))) };
  }
  if (!found) return null;
  return { kind: "do", id: "offer", tone: "watch", sign: 0, tip: t.offerTip, amount: 0, unit: "", title: t.offerName(found.name),
    line: t.offerLine(found.name, found.uses), button: t.changeOffer, go: "offers", start: { kind: "deal", id: found.id } };
};
export default offer;
