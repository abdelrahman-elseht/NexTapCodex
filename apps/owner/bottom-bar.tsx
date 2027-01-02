// The owner app's menu on a phone (docs/specs/ui-refactor/MENUS.md): Home, Orders, Products, Your page and More, fixed to
// the bottom of every screen. Wider screens keep the side menu. It is gone while a field is being typed in, so it never
// sits on the keyboard. Its height is --nx-bar (phone.css): anything pinned to the bottom of a screen sits above it.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Ellipsis, FileText, House, Package, ReceiptText, type LucideIcon } from "lucide-react";
import { cn } from "@/apps/shared/utils";
import { offered, type Access } from "./destinations";
import { pathFor } from "./ui";
import { watchTyping } from "./quick-actions";

/** Room under the end of a screen on a phone for the bar. */
export const BAR_ROOM = "pb-[var(--nx-bar,0px)] md:pb-0";

type Tab = { screen: "overview" | "order-history" | "catalog" | "pages" | "more"; icon: LucideIcon; en: string; ar: string };
const tabs: Tab[] = [
  { screen: "overview", icon: House, en: "Home", ar: "الرئيسية" },
  { screen: "order-history", icon: ReceiptText, en: "Orders", ar: "الطلبات" },
  { screen: "catalog", icon: Package, en: "Products", ar: "المنتجات" },
  { screen: "pages", icon: FileText, en: "Your page", ar: "صفحتك" },
  { screen: "more", icon: Ellipsis, en: "More", ar: "المزيد" },
];

export const barTabs = (runsPager: boolean, access: Access): Tab[] => tabs.filter((tab) => tab.screen === "more" || offered(tab.screen, runsPager, access));

/** The tab that is open: a screen without one of its own belongs to More. */
export const openTab = (screen: string, shown: readonly Tab[]) => shown.some((tab) => tab.screen === screen) ? screen : "more";

/** True while a field is being typed in. The bar comes back a moment after focus leaves, never under a press that is still
 *  down: a pinned button (Done, Save) that moved between press and release would lose the tap. */
function useTyping(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    let down = false, waiting = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const back = () => { clearTimeout(timer); timer = setTimeout(() => setTyping(false), 120); };
    const press = () => { down = true; };
    const release = () => { down = false; if (waiting) { waiting = false; back(); } };
    const stop = watchTyping(document, (now) => {
      if (now) { waiting = false; clearTimeout(timer); setTyping(true); }
      else if (down) waiting = true;
      else back();
    });
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("pointerup", release, true);
    document.addEventListener("pointercancel", release, true);
    return () => {
      stop(); clearTimeout(timer);
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("pointerup", release, true);
      document.removeEventListener("pointercancel", release, true);
    };
  }, []);
  return typing;
}

export function BottomBar({ businessId, pageId, screen, locale, runsPager, access }: {
  businessId: string; pageId: string; screen: string; locale: "en" | "ar"; runsPager: boolean; access: Access;
}) {
  const typing = useTyping();
  if (typing) return null;
  const shown = barTabs(runsPager, access);
  const current = openTab(screen, shown);
  return (
    <nav data-owner-bar aria-label={locale === "en" ? "Main menu" : "القائمة الرئيسية"}
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-background px-1 pt-1.5 min-[360px]:px-2 pb-[calc(0.375rem+env(safe-area-inset-bottom))] md:hidden">
      <ul className="mx-auto flex max-w-lg gap-0.5 min-[360px]:gap-1">
        {shown.map((tab) => {
          const active = tab.screen === current;
          return (
            <li key={tab.screen} data-help={tab.screen === "more" ? "tour.home.more" : undefined} className="min-w-0 flex-1">
              <Link to={pathFor(businessId, pageId, tab.screen)} data-help={tab.screen === "more" ? "nav.menu" : `nav.${tab.screen}`}
                aria-current={active ? "page" : undefined}
                className={cn("grid min-h-13 place-content-center justify-items-center gap-0.5 rounded-xl px-0.5 text-center text-xs leading-tight font-medium transition-transform select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] motion-reduce:transform-none",
                  active ? "bg-foreground text-background" : "text-foreground active:bg-muted")}>
                <tab.icon aria-hidden="true" className="size-5" />
                <span className="max-w-full whitespace-nowrap">{locale === "en" ? tab.en : tab.ar}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
