// The owner app's side of orders that rang no phone: the owner is shown one when nobody answered it within 3 minutes, or at
// once when the page has no cashier phone set up (docs/specs/ui-refactor/UNRUNG_ORDERS.md). Loaded by workspace.tsx for the
// page on screen; mount it with that page as its key. The same connection brings the booked orders to start on (../later/).
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { currentRevision, ownerGet, ownerPath, ownerRequest, ownerRequestErrorCode } from "../api";
import { queueOf, useCounterRing } from "../counter-ring/store";
import { StartCards } from "../later/start-cards";
import { useLater } from "../later/use-later";
import { lockedTier, usePlanFeatures } from "../plan-features";
import { pagerOrderHash, readPagerOrder } from "../screens/pager-order";
import { keepOpened, openedOrders } from "./opened";
import { ownerDueAt } from "./state";
import { useUnrung } from "./use-unrung";
import { UnrungLine, UnrungWindow, useUnrungWindow } from "./window";
import { unrungWords } from "./words";

/** The Worker's short names for the revision fences a WebSocket address carries (routes/order-live-staff.ts). */
const FENCES = { g: "x-owner-grant-revision", s: "x-owner-service-revision", a: "x-owner-assignment-revision", m: "x-owner-module-revision", pg: "x-owner-page-grant-revision" };

export default function OwnerUnrung({ businessId, pageId, locale }: { businessId: string; pageId: string; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  const navigate = useNavigate();
  const location = useLocation();
  const plan = usePlanFeatures(businessId);
  const ring = useCounterRing();
  // booked orders: the owner sees "Time to start" too, and one press on any phone clears it on all; only the cashier's phone rings
  const laterCalls = useMemo(() => ({ pageId, read: () => ownerGet<unknown>(businessId, pageId, "/pager/orders/later"),
    start: (orderId: string) => ownerRequest<unknown>(ownerPath(businessId, pageId, `/pager/orders/${encodeURIComponent(orderId)}`), { method: "POST", body: JSON.stringify({ action: "start" }) })
      .then(() => null, (error: unknown) => ownerRequestErrorCode(error)) }), [businessId, pageId]);
  const later = useLater(laterCalls, { rings: false });
  const { unrung } = useUnrung({
    onLater: later.heard,
    // `d`: this phone's alerts (pager-devices.ts), so it rings here for the tables its push rings for
    path: () => `${ownerPath(businessId, pageId, "/pager/live")}?${new URLSearchParams([...Object.entries(FENCES).map(([short, name]) => [short!, currentRevision(name, businessId, pageId)]),
      ["d", localStorage.getItem(`nextap.pager.deviceId.${pageId}`) ?? ""]])}`,
    role: "owner", active: plan !== undefined && lockedTier(plan, "cashierRing") === null,
    // a changed grant or service is read again, so the next try carries the current fences
    onStale: () => void ownerRequest("/owner/discovery").catch(() => undefined),
  });
  const [, setTick] = useState(0);
  const now = Date.now();
  // an order whose card the owner opened does not come back: its card is on screen now, or was before
  const [opened, setOpened] = useState(openedOrders);
  const looking = readPagerOrder(location.hash)?.id;
  const known = unrung.waiting.filter((one) => !one.pending && one.id !== looking && !opened.includes(one.id));
  const due = known.filter((one) => ownerDueAt(unrung, one) <= now);
  // one timer to the next order's 3 minutes; nothing is asked of the server
  const next = Math.min(...known.map((one) => ownerDueAt(unrung, one)).filter((at) => at > now));
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setTick((tick) => tick + 1), Math.max(0, next - Date.now()) + 50);
    return () => window.clearTimeout(timer);
  }, [next]);
  const view = useUnrungWindow(due.map((one) => one.id), ring.ringing && queueOf(ring.orders).length > 0);

  const lookingAtOne = !!looking && unrung.waiting.some((one) => one.id === looking);
  useEffect(() => { if (lookingAtOne) setOpened((list) => keepOpened(list, looking)); }, [lookingAtOne, looking]);

  const t = unrungWords(ar);
  const first = due[0];
  const why = first?.failed ? t.notSaved : first && !first.order ? t.onCashier : unrung.cashierPhone ? t.unanswered : t.noCashier;
  const page = `/owner/businesses/${encodeURIComponent(businessId)}/pages/${encodeURIComponent(pageId)}`;
  const see = () => {
    view.see();
    const only = due.length === 1 ? due[0]!.order : null;
    navigate(only ? `${page}/pager-devices${pagerOrderHash(only)}` : `${page}/order-history`);
  };
  return (
    <>
      <StartCards due={later.due} now={later.now} ar={ar} />
      {view.line && <div className="mb-4 border-b pb-3"><UnrungLine ar={ar} count={view.count} onShow={view.show} /></div>}
      <UnrungWindow ar={ar} open={view.visible} count={view.count} why={why} onSee={see} onLater={view.later}
        oldest={first ? { order: first.order, since: first.since } : undefined}
        second={{ label: t.connect, onClick: () => { view.later(); navigate(`${page}/pager-devices`); } }} />
    </>
  );
}
