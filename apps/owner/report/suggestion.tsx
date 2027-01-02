// Owns how the report page draws an area's one suggestion, last and after a clear gap: what to do, why, and one button; or the
// quiet line that leads to the same one in Lost. What it suggests is ideas.ts.
import type { Locale } from "../order-history/sales-copy";
import type { Idea } from "./ideas";
import { ideasCopy } from "./ideas-copy";
import { Arrow, heading, Press, quiet, ring } from "./press";
import { openOwnerApp } from "./telegram";

export function Suggestion({ idea, locale }: { idea: Idea; locale: Locale }) {
  const { button } = idea;
  return (
    <section data-report-idea={idea.id} className="mt-12 rounded-[1.25rem] bg-muted p-5 @max-3xs:p-4">
      <h3 className={`mb-1 ${quiet}`}>{ideasCopy[locale].title}</h3>
      <p className={`${heading} text-balance`}>{idea.say}</p>
      <p className="mt-2">{idea.why}</p>
      {button && <Press className="mt-4.5" onClick={() => openOwnerApp(button.path)}>{button.name}</Press>}
      {idea.note && <p className={`mt-3 text-center ${quiet}`}>{idea.note}</p>}
    </section>
  );
}

export function ToLost({ idea, locale, onOpen }: { idea: Idea; locale: Locale; onOpen: () => void }) {
  const t = ideasCopy[locale];
  return (
    <section className="mt-12" data-report-to-lost>
      <h3 className={`mb-1 ${quiet}`}>{t.title}</h3>
      <button type="button" onClick={onOpen} className={`flex min-h-11 w-full items-center justify-between gap-3 text-start ${ring}`}>
        <span><span className="block underline decoration-foreground/35 underline-offset-6">{idea.short}</span><span className={`mt-1.5 block ${quiet}`}>{t.seeLost}</span></span>
        <Arrow to="on" />
      </button>
    </section>
  );
}
