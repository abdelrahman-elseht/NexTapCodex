// Owns the Customers place of the report page: how many people left their number and how many of them came back, drawn as people,
// what those who came back did, and the stamp card. Its words are customers-copy.ts; the suggestion after it is ideas.ts.
import type { Locale } from "../order-history/sales-copy";
import { reportCopy, sums } from "./copy";
import { customersCopy } from "./customers-copy";
import { spanOf, type View } from "./numbers";
import { answer, group, quiet, Rows } from "./press";

type Shown = { view: View; locale: Locale };
/** More people than this are a bar. */
const DRAWN = 20;

export function Customers({ view, locale }: Shown) {
  const t = customersCopy[locale], { count } = view.customers!, span = spanOf(view), paid = count ? sums(count.money, view.currency, locale) : "";
  const say = !view.sum.orders ? reportCopy[locale].noSales(span) : !count ? t.notKept : count.left ? t.left(count.left, count.back, span) : t.nobody(span);
  return (
    <>
      <h2 className={answer}>{say}</h2>
      {view.sum.orders > 0 && count && !count.left && <p className="mt-3.5">{t.onlyByNumber}</p>}
      {count && count.left > 0 && <People {...count} locale={locale} />}
      {count && count.back > 0 && (
        <div data-report-back>
          <Rows title={t.who} rows={[{ key: "more", cells: [t.more, count.more] }, { key: "second", cells: [t.second, count.second] }, ...(paid ? [{ key: "paid", cells: [t.paid(span), paid] }] : [])]} />
        </div>
      )}
      <Stamps view={view} locale={locale} />
    </>
  );
}

/** Those who came back are dark, the others light: one shape each, or a bar in two parts. */
function People({ left, back, looked, locale }: { left: number; back: number; looked?: number; locale: Locale }) {
  const t = customersCopy[locale];
  return (
    <section className="mt-7" data-report-people={left > DRAWN ? "bar" : left}>
      <p className={quiet}>{[back > 0 && t.black, back < left && t.grey(looked)].filter(Boolean).join(" ")}</p>
      <div role="img" aria-label={t.drawing(left, back)} className={`mt-4 ${left > DRAWN ? "flex h-7.5 gap-0.5 overflow-hidden rounded-md" : "grid grid-cols-9 gap-y-3"}`}>
        {left > DRAWN ? <><span className="bg-primary" style={{ width: `${back / left * 100}%` }} /><span className="flex-1 bg-foreground/22" /></>
          : Array.from({ length: left }, (_, at) => (
            <svg key={at} viewBox="0 0 26 30" className={`w-full max-w-6.5 justify-self-center ${at < back ? "fill-primary" : "fill-foreground/22"}`}><circle cx="13" cy="7.5" r="6.5" /><path d="M1 30v-3a12 10.5 0 0 1 24 0v3z" /></svg>
          ))}
      </div>
    </section>
  );
}

function Stamps({ view, locale }: Shown) {
  const t = customersCopy[locale], { stamps } = view.customers!, span = spanOf(view);
  if (!stamps) return null;
  if (!stamps.on) return <p className={`${group} text-foreground/65`} data-report-stamps="off">{t.noCard}</p>;
  const rows = [...(stamps.used ? [{ key: "stamps", cells: [t.stamps(span), stamps.used[0]] }, { key: "gifts", cells: [t.gifts(span), stamps.used[1]] }] : []),
    ...(stamps.near === null ? [] : [{ key: "near", cells: [t.near, stamps.near] }])];
  return rows.length ? <div data-report-stamps="on"><Rows title={t.card} rows={rows} /></div> : null;
}
