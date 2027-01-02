// Owns the report page's buttons. Plain ones, as the shared Button brings a library with it and this page must stay small.
import type { ButtonHTMLAttributes } from "react";

/** Very large text (the page is under 16 of its own rem wide): a name that is cut to one line is shown whole. */
export const whole = "truncate @max-3xs:overflow-visible @max-3xs:break-words @max-3xs:whitespace-normal";

/** The small marks of a drawing: with very large text they stop growing where they would run into each other. */
export const mark = "text-xs @max-3xs:text-[min(0.75rem,4.7cqi)]";

/** `strong`: the page's one main action, or the chosen one of a row. */
export function Press({ strong = false, className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { strong?: boolean }) {
  return <button type="button" {...rest} className={`min-h-11 rounded-lg px-3 py-2 text-sm font-semibold outline-none transition-transform focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-30 motion-reduce:transition-none ${strong ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"} ${className}`} />;
}

/** An arrow along the reading direction; `back` points to where reading starts. */
export function Arrow({ back = false, down = false, up = false }: { back?: boolean; down?: boolean; up?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={`size-4 shrink-0 fill-none stroke-current stroke-2 ${down ? "rotate-90" : up ? "-rotate-90" : back ? "ltr:rotate-180" : "rtl:rotate-180"}`}>
      <path d="M6 3.5 10.5 8 6 12.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
