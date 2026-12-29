// Owns which part of the Pages route is open, kept in the address so the phone's Back returns to the first screen and
// "Your page" in the menu always opens it.
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

/** home: "What do you want to change?". more, photos: its lists. contact, payments, saved-contact, page-bottom: ../contact/.
 *  services, reviews, branches, faq: a list of cards. identity: "Name, logo and cover". look to zone: "Page style and words"
 *  and what its rows open (../look/). checkout-offers: "Offers at checkout". about, wifi, wifi-ask, ordering and ordering-*: the screens that ask one question
 *  each. news: "Today's news" (../news/). edit, see: the page itself. */
export const PAGE_VIEWS = ["home", "more", "contact", "photos", "identity", "checkout-offers", "services", "reviews", "branches", "faq", "payments", "saved-contact", "page-bottom", "look", "style", "language", "words", "messages", "zone", "edit", "see",
  "news", "about", "wifi", "wifi-ask", "ordering", "ordering-delivery", "ordering-tax", "ordering-service", "ordering-times", "ordering-remote"] as const;
export type PageView = (typeof PAGE_VIEWS)[number];

export function pageViewOf(value: string | null): PageView {
  return (PAGE_VIEWS as readonly string[]).includes(value ?? "") ? value as PageView : "home";
}

export function usePageViewAddress(): { view: PageView; onView: (next: PageView | "back") => void } {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const view = pageViewOf(params.get("view"));
  return {
    view,
    onView(next) {
      const depth = (location.state as { pageDepth?: number } | null)?.pageDepth ?? 0;
      // One step back: the screen that led here, or the first screen when the address was opened directly.
      if (next === "back") {
        if (depth > 0) void navigate(-1);
        else setParams({}, { replace: true });
        return;
      }
      // Back to the first screen: undo the steps that led here, so the phone's own Back then leaves Pages.
      if (next === "home") {
        if (depth > 0) void navigate(-depth);
        else setParams({}, { replace: true });
        return;
      }
      // Edit and See are two looks at one screen: switching them adds no step.
      const swap = (view === "edit" || view === "see") && (next === "edit" || next === "see");
      setParams({ view: next }, { replace: swap, state: { pageDepth: swap ? depth : depth + 1 } });
    },
  };
}
