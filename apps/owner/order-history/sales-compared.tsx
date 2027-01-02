// Owns the lines under the Sales page's money that compare it with the same days one range earlier: how much more or less,
// coloured by what it means, and why (more or fewer orders, and what each one paid).
import { Chip, moneyTone } from "./change";
import { change, moneySum, type Money, type Summary } from "./sales";
import { salesCopy, type Locale } from "./sales-copy";
import { money } from "./sales-money";

/** `digits`: how the page writes numbers in Arabic (the report page in Telegram writes them all as 1 2 3). */
export function Compared({ sum, before, range, currency, locale, digits = (text) => text }: {
  sum: Summary; before: Summary; range: "7" | "30"; currency: string; locale: Locale; digits?: (text: string) => string;
}) {
  const t = salesCopy[locale];
  const percent = change(sum.money, before.money);
  if (percent === null) return null;
  const tone = moneyTone(percent);
  const code = Object.keys(before.money)[0] ?? currency;
  return (
    <div className="mt-2 grid justify-items-start gap-1" data-sales-compared>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        {tone === "same" ? <Chip tone="same">{t.sameMoney(range)}</Chip> : (
          <>
            <Chip tone={tone} up={percent > 0}><bdi>{digits(money(moneySum(sum.money) - moneySum(before.money), code, locale, true))}</bdi> · <bdi>{Math.abs(percent)}%</bdi></Chip>
            <span className="text-muted-foreground">{t.than(range, percent > 0)}</span>
          </>
        )}
      </p>
      <Why sum={sum} before={before} code={code} locale={locale} digits={digits} />
    </div>
  );
}

/** Only when every order in both has its price: an order with none would make what each paid wrong. */
function Why({ sum, before, code, locale, digits }: { sum: Summary; before: Summary; code: string; locale: Locale; digits: (text: string) => string }) {
  if (sum.unpriced || before.unpriced || !sum.priced || !before.priced) return null;
  const each = (money: Money, orders: number) => moneySum(money) / orders;
  const was = each(before.money, before.priced), now = each(sum.money, sum.priced);
  // less than 3% either way is "about the same"
  const moved = (from: number, to: number) => Math.abs(to - from) / from >= 0.03;
  const orders = moved(before.orders, sum.orders) ? sum.orders - before.orders : 0;
  const paid = moved(was, now) ? Math.round(Math.abs(now - was)) : 0;
  return <p className="text-sm">{digits(salesCopy[locale].why(Math.abs(orders), orders > 0, paid ? money(paid, code, locale) : "", now > was))}</p>;
}
