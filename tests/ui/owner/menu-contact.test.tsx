// The link at the bottom of the side menu: in the owner app it is Contact NexTap, the same WhatsApp chat as Help's button;
// in the staff app, which passes no contact of its own, it stays the email link.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/apps/shared/app-shell";
import { LocaleProvider } from "@/apps/shared/locale";
import { contactUrl } from "@/apps/owner/contact";
import { Contact } from "@/apps/owner/screens/help/parts";
import { OwnerApplication } from "@/apps/owner/workspace";

/** Each link's address, new-tab attributes and words, read from the markup (the tests have no browser). */
const linksIn = (html: string) => [...html.matchAll(/<a ([^>]*)>(.*?)<\/a>/g)].map(([, attributes, inner]) => {
  const read = (name: string) => new RegExp(`(?:^| )${name}="([^"]*)"`).exec(attributes!)?.[1]?.replaceAll("&amp;", "&") ?? null;
  return { href: read("href"), target: read("target"), rel: read("rel"), name: inner!.replace(/<svg.*?<\/svg>|<[^>]+>/g, "") };
});
/** The last link of the page is the side menu's: the page's own content comes after the menu and has none here. */
const staffMenuLink = (locale: "en" | "ar") => linksIn(renderToStaticMarkup(<MemoryRouter><LocaleProvider locale={locale}>
  <AppShell applicationName="NexTap Staff" navigation={[]} identity={null}><p /></AppShell>
</LocaleProvider></MemoryRouter>)).at(-1);

describe("the link at the bottom of the side menu", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([["en", "Contact NexTap"], ["ar", "تواصل مع NexTap"]] as const)("opens the chat of Help's contact button in the owner app (%s)", (locale, words) => {
    vi.stubGlobal("window", { localStorage: { getItem: (key: string) => (key === "nextap.owner.locale" ? locale : null), setItem: () => undefined } });
    const links = linksIn(renderToStaticMarkup(<MemoryRouter initialEntries={["/owner/businesses/b1/pages/p1/overview"]}><OwnerApplication /></MemoryRouter>));
    const button = linksIn(renderToStaticMarkup(<Contact locale={locale} />))[0]!;
    expect(button).toMatchObject({ href: contactUrl("help", locale), name: words });
    expect(links.filter((link) => link.name === words)).toEqual([button]);
    expect(links.some((link) => link.href?.startsWith("mailto:"))).toBe(false);
  });

  it.each([["en", "Help"], ["ar", "المساعدة"]] as const)("stays the email link in an app that passes no contact, like the staff app (%s)", (locale, words) => {
    expect(staffMenuLink(locale)).toEqual({ href: "mailto:support@nextap.com", target: null, rel: null, name: words });
  });
});
