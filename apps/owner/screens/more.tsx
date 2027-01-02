// Owner route screen "More": on a phone, every screen the bottom bar does not name (docs/specs/ui-refactor/MENUS.md), two
// tiles across, with the team's editing link and Contact NexTap. Only what this person may use is listed.
import { Link } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, Copy, MessageCircle, type LucideIcon } from "lucide-react";
import type { Anchor } from "../help/anchors";
import { contactName, contactUrl } from "../contact";
import { useCopyEditingLink } from "../copy-editing-link";
import { offered, screenIcons, screenName, type Access, type ScreenId } from "../destinations";
import { pathFor, TourButton } from "../ui";
import type { ContextProps, Me } from "../types";

const groups: Array<{ en: string; ar: string; help: Anchor; screens: ScreenId[] }> = [
  { en: "", ar: "", help: "tour.more.page", screens: ["share", "schedules"] },
  { en: "Orders", ar: "الطلبات", help: "tour.more.orders", screens: ["loyalty", "pager-devices"] },
  { en: "Customers", ar: "العملاء", help: "tour.more.customers", screens: ["analytics", "leads"] },
  { en: "Settings", ar: "الإعدادات", help: "tour.more.settings", screens: ["media", "wifi", "requests", "collaborators", "telegram", "usage", "help"] },
];

export const moreScreens = (runsPager: boolean, access: Access) =>
  groups.map((group) => ({ ...group, screens: group.screens.filter((screen) => offered(screen, runsPager, access)) }));

const tile = "flex h-full min-h-14 w-full items-center gap-3 rounded-xl bg-muted px-3.5 py-2.5 text-start text-sm font-medium transition-transform select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] motion-reduce:transform-none";

function Inside({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return <><Icon aria-hidden="true" className="size-5 shrink-0" /><span className="min-w-0 break-words">{children}</span></>;
}

/** The first line: who is signed in, and the way to "Your account". It keeps its height while that is still being read. */
function AccountLine({ me, to, en }: { me: Me | null; to: string; en: boolean }) {
  if (!me) return <div className="min-h-18 flex-1" />;
  const Forward = en ? ChevronRight : ChevronLeft;
  return (
    <Link to={to} data-testid="more-account" data-help="tour.more.account" className="flex min-h-18 min-w-0 flex-1 items-center gap-3 py-3 outline-none transition-transform select-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99] motion-reduce:transform-none">
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-foreground text-base font-semibold text-background">
        {[...(me.name ?? me.email)][0]?.toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold [overflow-wrap:anywhere]"><bdi>{me.name ?? me.email}</bdi></span>
        {me.name && <span className="block text-sm text-muted-foreground [overflow-wrap:anywhere]"><bdi dir="ltr">{me.email}</bdi></span>}
      </span>
      <Forward aria-hidden="true" className="size-5 shrink-0" />
    </Link>
  );
}

export default function More({ businessId, pageId, locale, runsPager, access, me }: ContextProps & { runsPager: boolean; access: Access; me: Me | null }) {
  const en = locale === "en";
  const { copied, copy } = useCopyEditingLink(businessId, pageId);
  return (
    <div data-testid="owner-main" data-page="owner-more" className="mx-auto grid max-w-2xl gap-5">
      <h1 className="sr-only">{en ? "More" : "المزيد"}</h1>
      <div className="flex items-center gap-2 border-b">
        <AccountLine me={me} to={pathFor(businessId, pageId, "account")} en={en} />
        <TourButton sub="more" />
      </div>
      {moreScreens(runsPager, access).map((group) => {
        const settings = group.en === "Settings";
        if (!group.screens.length && !settings) return null;
        return (
          <section key={group.en} aria-label={en ? group.en || "More" : group.ar || "المزيد"}>
            {group.en && <h2 className="mb-2 text-sm text-muted-foreground">{en ? group.en : group.ar}</h2>}
            <ul data-help={group.screens.length ? group.help : undefined} className="grid grid-cols-2 gap-2.5">
              {group.screens.map((screen) => (
                <li key={screen}>
                  <Link to={pathFor(businessId, pageId, screen)} data-help={`nav.${screen}`} className={tile}>
                    <Inside icon={screenIcons[screen]}>{screenName(screen, locale)}</Inside>
                  </Link>
                </li>
              ))}
              {settings && (access === null || access.has("page:edit")) && (
                <li>
                  <button type="button" className={tile} data-quick-action="copy-link" data-help="tour.more.copy" onClick={copy}>
                    <Inside icon={copied ? Check : Copy}>
                      {copied ? (en ? "Copied" : "تم النسخ") : (en ? "Copy the editing link" : "نسخ رابط التعديل")}
                      <span className="block text-xs font-normal text-muted-foreground">{en ? "For your team" : "لفريقك"}</span>
                    </Inside>
                  </button>
                </li>
              )}
              {settings && (
                <li>
                  <a href={contactUrl("help", locale)} target="_blank" rel="noreferrer" data-help="tour.more.contact" className={tile}>
                    <Inside icon={MessageCircle}>{contactName[locale]}</Inside>
                  </a>
                </li>
              )}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
