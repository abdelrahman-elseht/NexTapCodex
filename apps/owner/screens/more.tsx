// Owner route screen "More": on a phone, every screen the bottom bar does not name (docs/specs/ui-refactor/MENUS.md), two
// tiles across, with the team's editing link and Contact NexTap. Only what this person may use is listed.
import { Link } from "react-router-dom";
import { Check, Copy, MessageCircle, type LucideIcon } from "lucide-react";
import { contactName, contactUrl } from "../contact";
import { useCopyEditingLink } from "../copy-editing-link";
import { offered, screenIcons, screenName, type Access, type ScreenId } from "../destinations";
import { pathFor } from "../ui";
import type { ContextProps } from "../types";

const groups: Array<{ en: string; ar: string; screens: ScreenId[] }> = [
  { en: "", ar: "", screens: ["share", "schedules"] },
  { en: "Orders", ar: "الطلبات", screens: ["loyalty", "pager-devices"] },
  { en: "Customers", ar: "العملاء", screens: ["analytics", "leads"] },
  { en: "Settings", ar: "الإعدادات", screens: ["media", "wifi", "requests", "collaborators", "usage", "help"] },
];

export const moreScreens = (runsPager: boolean, access: Access) =>
  groups.map((group) => ({ ...group, screens: group.screens.filter((screen) => offered(screen, runsPager, access)) }));

const tile = "flex h-full min-h-14 w-full items-center gap-3 rounded-xl bg-muted px-3.5 py-2.5 text-start text-sm font-medium transition-transform select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] motion-reduce:transform-none";

function Inside({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return <><Icon aria-hidden="true" className="size-5 shrink-0" /><span className="min-w-0 break-words">{children}</span></>;
}

export default function More({ businessId, pageId, locale, runsPager, access }: ContextProps & { runsPager: boolean; access: Access }) {
  const en = locale === "en";
  const { copied, copy } = useCopyEditingLink(businessId, pageId);
  return (
    <div data-testid="owner-main" data-page="owner-more" className="mx-auto grid max-w-2xl gap-5">
      <h1 className="sr-only">{en ? "More" : "المزيد"}</h1>
      {moreScreens(runsPager, access).map((group) => {
        const settings = group.en === "Settings";
        if (!group.screens.length && !settings) return null;
        return (
          <section key={group.en} aria-label={en ? group.en || "More" : group.ar || "المزيد"}>
            {group.en && <h2 className="mb-2 text-sm text-muted-foreground">{en ? group.en : group.ar}</h2>}
            <ul className="grid grid-cols-2 gap-2.5">
              {group.screens.map((screen) => (
                <li key={screen}>
                  <Link to={pathFor(businessId, pageId, screen)} data-help={`nav.${screen}`} className={tile}>
                    <Inside icon={screenIcons[screen]}>{screenName(screen, locale)}</Inside>
                  </Link>
                </li>
              ))}
              {settings && (access === null || access.has("page:edit")) && (
                <li>
                  <button type="button" className={tile} data-quick-action="copy-link" onClick={copy}>
                    <Inside icon={copied ? Check : Copy}>
                      {copied ? (en ? "Copied" : "تم النسخ") : (en ? "Copy the editing link" : "نسخ رابط التعديل")}
                      <span className="block text-xs font-normal text-muted-foreground">{en ? "For your team" : "لفريقك"}</span>
                    </Inside>
                  </button>
                </li>
              )}
              {settings && (
                <li>
                  <a href={contactUrl("help", locale)} target="_blank" rel="noreferrer" className={tile}>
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
