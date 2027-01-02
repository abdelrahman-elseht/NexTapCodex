// Owns the report page's small parts: its levels of text, its main button, an arrow, a sentence with its number in red, and a
// group of aligned rows. Plain ones, as the shared Button brings a library with it and this page must stay small. Very large
// text: when the page is under 16 of its own rem wide (`@max-3xs`) things stack and wrap, so it never scrolls sideways.
import type { ButtonHTMLAttributes, ReactNode } from "react";

/** The one answer at the start of an area, the name of a group, and a quiet line. */
export const answer = "mt-7 text-[min(1.875rem,13cqi)] leading-[1.45] font-semibold text-balance break-words";
export const heading = "text-lg font-semibold";
export const quiet = "text-sm text-foreground/65";
export const group = "mt-10";
export const ring = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
/** The marks of a drawing: with very large text they stop growing where they would run into each other. */
export const mark = "text-sm @max-3xs:text-[min(0.875rem,4cqi)]";

/** The page's one filled button. */
export function Press({ className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...rest} className={`min-h-13 w-full rounded-[0.875rem] bg-primary px-3 py-2 text-lg font-semibold text-primary-foreground transition-transform active:scale-[0.98] motion-reduce:transition-none ${ring} ${className}`} />;
}

const TURN = { on: "rtl:rotate-180", back: "ltr:rotate-180", down: "rotate-90", up: "-rotate-90" };
/** An arrow: along the reading direction, back to where reading starts, down or up. */
export function Arrow({ to }: { to: keyof typeof TURN }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className={`size-5 shrink-0 fill-none stroke-current stroke-2 text-foreground/65 ${TURN[to]}`}>
      <path d="m8 5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A sentence with this number red, where it is written as a number. */
export function Say({ text, red }: { text: string; red: number }) {
  const number = String(red), at = text.search(new RegExp(`(?<!\\d)${number}(?!\\d)`));
  return at < 0 ? text : <>{text.slice(0, at)}<span className="text-destructive">{number}</span>{text.slice(at + number.length)}</>;
}

/** Rows whose columns line up, under their name; the last column ends the line. `heads` name the other columns. */
export function Rows({ title, heads = [], rows, after }: { title: string; heads?: readonly string[]; rows: ReadonlyArray<{ key: string; cells: readonly ReactNode[]; strong?: boolean; faint?: boolean }>; after?: string | undefined }) {
  const three = (rows[0]?.cells.length ?? 2) === 3, line = "col-span-full grid grid-cols-subgrid items-baseline @max-3xs:flex @max-3xs:flex-wrap @max-3xs:gap-x-4";
  const end = "text-end @max-3xs:ms-auto";
  return (
    <section className={group}>
      <div className={`grid gap-x-3 @max-3xs:block ${three ? "grid-cols-[minmax(4rem,1fr)_minmax(4.5rem,auto)_minmax(5.5rem,auto)]" : "grid-cols-[minmax(0,1fr)_auto]"}`}>
        <div className={`mb-1.5 ${line}`}>
          <h3 className={`${heading} ${heads.length ? "" : "col-span-full"}`}>{title}</h3>
          {heads.map((head, at) => <span key={head} aria-hidden="true" className={`${quiet} @max-3xs:hidden ${at === heads.length - 1 ? end : ""}`}>{head}</span>)}
        </div>
        <ul className="col-span-full grid grid-cols-subgrid @max-3xs:block">
          {rows.map(({ key, cells, strong, faint }) => (
            <li key={key} className={`py-1.5 ${line}`}>
              {cells.map((cell, at) => <span key={at} className={`min-w-0 break-words tabular-nums ${at === 0 ? `@max-3xs:basis-full ${strong ? "font-semibold" : ""}` : ""} ${at === cells.length - 1 ? `${end} ${faint ? "text-foreground/65" : ""}` : ""}`}><bdi>{cell}</bdi></span>)}
            </li>
          ))}
        </ul>
      </div>
      {after && <p className="pt-1.5 text-foreground/65">{after}</p>}
    </section>
  );
}
