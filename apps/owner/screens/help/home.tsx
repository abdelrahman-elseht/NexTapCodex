// Help home: search, the pictures of screens, "I want to..." and common questions (spec section 3). What is shown on top
// is only what this business certainly has; search and "See all" hold everything it may have (help/visible.ts).
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronUp, Search, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { lockedTier } from "../../plan-features";
import { ShowPage } from "../../ui";
import { mayUse } from "../../destinations";
import { CASHIER_PHONE, JOB_ORDER, SCREEN_NAMES, SCREEN_ORDER, WIFI_SIGNUPS } from "../../help/content";
import { startLesson } from "../../help/launcher";
import { picture, screenPicture } from "../../help/pictures";
import { search } from "../../help/search";
import type { HelpDoc, HelpScreen, Locale } from "../../help/types";
import { certain, type HelpContext } from "../../help/visible";
import { BackButton, Contact, Row, Shot } from "./parts";
import { helpWords } from "./words";

export interface HomeProps {
  docs: readonly HelpDoc[];
  /** Every topic there is: search says nothing found for what only a topic this business lacks is about. */
  all: readonly HelpDoc[];
  context: HelpContext;
  locale: Locale;
  /** The Help address, without a query. */
  base: string;
  onBack: () => void;
  headingRef: (node: HTMLHeadingElement | null) => void;
}

/** The person has the Wi-Fi sign-ups but not the Wi-Fi setup screen. */
const signupsOnly = (screen: HelpScreen, context: HelpContext) => screen === "wifi" && !mayUse("wifi", context.access ?? null);

export function screenName(screen: HelpScreen, context: HelpContext, locale: Locale, short = false) {
  if (signupsOnly(screen, context)) return WIFI_SIGNUPS[locale];
  if (screen === "loyalty" && context.plan && lockedTier(context.plan, "loyalty") !== null) return CASHIER_PHONE[locale];
  const name = SCREEN_NAMES[screen];
  return ((short && name.short) || name)[locale];
}

/** The screen's picture; a plan without stamps gets the Loyalty screen as it sees it. */
const pictureOf = (screen: HelpScreen, context: HelpContext) => signupsOnly(screen, context) ? picture(WIFI_SIGNUPS.picture)
  : screenPicture(screen === "loyalty" && context.plan && lockedTier(context.plan, "loyalty") !== null ? "cashier-phone" : screen);

export function HelpHome({ docs, all: every, context, locale, base, onBack, headingRef }: HomeProps) {
  const words = helpWords[locale];
  // Not useSearchParams: it would add to the app's first download.
  const { search: current, state: arrived } = useLocation();
  const params = new URLSearchParams(current);
  const navigate = useNavigate();
  const go = (next: URLSearchParams, replace: boolean) => navigate({ search: next.toString() }, { replace });
  const [query, setQuery] = useState(params.get("q") ?? "");
  const type = (next: string) => {
    setQuery(next);
    const out = new URLSearchParams(current);
    if (next) out.set("q", next); else out.delete("q");
    go(out, true);
  };

  const topics = docs.filter((doc) => !doc.answer);
  const questions = docs.filter((doc) => doc.answer);
  const sure = topics.filter((doc) => certain(doc.need, context));
  const order = SCREEN_ORDER[sure.some((doc) => doc.screen === "catalog") ? "menu" : "page"];
  const featured = order.filter((screen) => sure.some((doc) => doc.screen === screen && !doc.aside)).slice(0, 4);
  const screens = order.filter((screen) => topics.some((doc) => doc.screen === screen));
  const jobs = JOB_ORDER.flatMap((id) => sure.filter((doc) => doc.id === id)).slice(0, 6);
  const picked = screens.find((screen) => screen === params.get("screen"));
  const all = params.get("all");

  const open = (name: string, value: string, replace = false) => go(new URLSearchParams({ [name]: value }), replace);
  const rows = (list: readonly HelpDoc[], wanted = false) => (
    <ul className="grid">{list.map((doc) => <Row key={doc.id} to={`${base}/${doc.id}`}>{((wanted && doc.job) || doc.title)[locale]}</Row>)}</ul>
  );
  const want = (list: readonly HelpDoc[], more: boolean) => list.length > 0 && (
    <section className="grid gap-1" data-help="tour.help.jobs">
      <h2 className="text-lg font-semibold">{words.want}</h2>
      {rows(list, true)}
      {more && <Button type="button" variant="ghost" size="touch" onClick={() => open("all", "jobs")}>{words.allJobs}</Button>}
    </section>
  );
  const asked = (list: readonly HelpDoc[], heading: string) => list.length > 0 && (
    <section className="grid gap-1" data-help="tour.help.questions">
      <h2 className="text-sm font-semibold text-muted-foreground">{heading}</h2>
      {rows(list)}
    </section>
  );
  const pictures = (list: readonly HelpScreen[]) => (
    <ul className="grid grid-cols-2 gap-3">
      {list.map((screen) => (
        <li key={screen} className="min-w-0">
          <button type="button" className="grid min-h-11 w-full content-start gap-1.5 rounded-lg text-start text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => open("screen", screen)}>
            <Shot picture={pictureOf(screen, context)} locale={locale} />
            <span className="break-words">{screenName(screen, context, locale)}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  const heading = all === "jobs" ? words.jobsTitle : all === "screens" ? words.screensTitle : words.title;
  const inside = !query && (picked || all);
  return (
    <div className="mx-auto grid max-w-xl gap-5">
      {inside && <BackButton locale={locale} onClick={onBack} />}
      <h1 ref={headingRef} tabIndex={-1} className={`text-2xl font-bold tracking-tight focus:outline-none ${picked && !query ? "sr-only" : ""}`}>{heading}</h1>
      {!inside && !query && (arrived as { gone?: true } | null)?.gone && <p role="status" className="text-sm text-muted-foreground">{words.gone}</p>}
      {!inside && !query && <ShowPage />}
      {!all && (
        <div role="search" className="relative" data-help="tour.help.search">
          <Search aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted-foreground" />
          <Input type="search" className="min-h-13 bg-muted ps-10 pe-12 text-base [&::-webkit-search-cancel-button]:appearance-none" value={query}
            placeholder={words.search} aria-label={words.search} onChange={(event) => type(event.target.value)} />
          {query && <Button type="button" variant="ghost" size="touch-icon" className="absolute inset-y-0 end-1 my-auto" aria-label={words.clear} onClick={() => type("")}><X aria-hidden="true" /></Button>}
        </div>
      )}
      {query ? <Results docs={docs} all={every} query={query} locale={locale} base={base} />
        : all === "jobs" ? screens.map((screen) => (
          <section key={screen} className="grid gap-1">
            <h2 className="text-lg font-semibold">{screenName(screen, context, locale)}</h2>
            {rows(topics.filter((doc) => doc.screen === screen))}
          </section>
        ))
          : all === "screens" ? pictures(screens)
            : picked ? <>
              <div className="flex flex-wrap gap-2">
                {[...(featured.includes(picked) ? [] : [picked]), ...featured].map((screen) => (
                  <Button key={screen} type="button" size="touch" variant={screen === picked ? "default" : "secondary"} aria-pressed={screen === picked}
                    onClick={() => open("screen", screen, true)}>{screenName(screen, context, locale, true)}</Button>
                ))}
              </div>
              <Shot picture={pictureOf(picked, context)} locale={locale} />
              {want(topics.filter((doc) => doc.screen === picked), false)}
              {asked(questions.filter((doc) => doc.screen === picked), words.questions)}
            </> : <>
              <section className="grid gap-2" data-help="tour.help.screens">
                {pictures(featured)}
                {screens.length > featured.length && <Button type="button" variant="ghost" size="touch" onClick={() => open("all", "screens")}>{words.allScreens}</Button>}
              </section>
              {want(jobs, topics.length > jobs.length)}
              {asked(questions, words.questions)}
            </>}
      <div data-help="tour.help.contact"><Contact locale={locale} /></div>
    </div>
  );
}

function Results({ docs, all, query, locale, base }: { docs: readonly HelpDoc[]; all: readonly HelpDoc[]; query: string; locale: Locale; base: string }) {
  const words = helpWords[locale];
  const found = search(docs, query, all);
  const [first, ...rest] = found.filter((doc) => !doc.answer);
  const questions = found.filter((doc) => doc.answer);
  const [closed, setClosed] = useState<string | null>(null);
  const open = first && closed !== first.id;
  return (
    <div className="grid gap-4" aria-live="polite">
      {!found.length && <p className="text-base text-muted-foreground">{words.none}</p>}
      {first && (
        <section className="grid gap-3 border-b pb-3">
          <h2 className="text-lg font-semibold">
            <button type="button" aria-expanded={open} onClick={() => setClosed(open ? first.id : null)}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-sm text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="min-w-0 break-words">{first.title[locale]}</span>
              <ChevronUp aria-hidden="true" className={`size-4 shrink-0 ${open ? "" : "rotate-180"}`} />
            </button>
          </h2>
          {open && <>
            <p className="text-base">{first.steps.map((step) => `${step.title[locale].replace(/[.。]$/, "")}.`).join(" ")}</p>
            <Shot picture={first.steps[0]?.picture} locale={locale} />
            {first.lesson && <Button type="button" size="touch" className="min-h-13 w-full" onClick={() => startLesson(first.lesson!)}>{words.show}</Button>}
            <Link to={`${base}/${first.id}`} className="flex min-h-11 items-center justify-center text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{words.pictures}</Link>
          </>}
        </section>
      )}
      {rest.length > 0 && <ul className="grid">{rest.map((doc) => <Row key={doc.id} to={`${base}/${doc.id}`}>{doc.title[locale]}</Row>)}</ul>}
      {questions.length > 0 && (
        <section className="grid gap-1">
          <h2 className="text-sm font-semibold text-muted-foreground">{words.questionsAbout.replace("{q}", query.trim())}</h2>
          <ul className="grid">{questions.map((doc) => <Row key={doc.id} to={`${base}/${doc.id}`}>{doc.title[locale]}</Row>)}</ul>
        </section>
      )}
    </div>
  );
}
