// The screens of a customer's gift, drawn in a browser for cashier-gift.test.tsx: the cashier's Orders page with a real order,
// the Stamps page, the owner's order page and one history row, over a fake Worker (window.answers, window.calls) and a
// played live connection (window.live).
import { StrictMode, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { OrdersPage, type OrdersView } from "@/apps/owner/screens/counter/orders/orders-page";
import { sessionState, subscribeSession } from "@/apps/owner/screens/counter/orders/session";
import { buildTabs, collect } from "@/apps/owner/screens/counter/orders/tabs";
import type { CounterState } from "@/apps/owner/screens/counter/counter-api";
import { StampsPage } from "@/apps/owner/screens/counter/stamps-page";
import { useStamps } from "@/apps/owner/screens/counter/use-stamps";
import { OrderPage } from "@/apps/owner/screens/order-page";
import { OrderRow } from "@/apps/owner/screens/order-history";
import { pagerOrderHash, type PagerOrder } from "@/apps/owner/screens/pager-order";
import { useUnrung } from "@/apps/owner/unrung/use-unrung";

export type Mount = { screen: "orders" | "stamps" | "owner" | "history"; ar?: boolean; manager?: boolean; order?: PagerOrder; marks?: Record<string, unknown> };
export type Reply = { status?: number; body?: unknown; lost?: boolean; hold?: boolean };
type Fake = Window & { answers: Record<string, Reply[]>; calls: Array<{ path: string; body: unknown }>; live?: { onmessage?: (event: { data: string }) => void }; mount: (mount: Mount) => void; release?: () => void };
const fake = window as unknown as Fake;

fake.answers = {};
fake.calls = [];
/** A route's replies, used in order; the last one stays. */
window.fetch = async (input, init) => {
  const path = String(input).replace(/^.*\/counter\//, "").replace(/\?.*$/, "");
  const body = init?.body ? JSON.parse(String(init.body)) as { action?: string } : undefined;
  const key = body?.action === "check" ? "check" : path.replace(/^orders\/[0-9a-f-]{36}\//, "");
  fake.calls.push({ path: key, body });
  const list = fake.answers[key] ?? [];
  const reply = (list.length > 1 ? list.shift() : list[0]) ?? { status: 404, body: {} };
  if (reply.hold) await new Promise<void>((done) => { fake.release = done; });
  if (reply.lost) throw new TypeError("Failed to fetch");
  return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status ?? 200, headers: { "content-type": "application/json" } });
};
(window as unknown as { WebSocket: unknown }).WebSocket = class { readyState = 1; onmessage?: (event: { data: string }) => void; constructor() { fake.live = this; } send() {} close() {} };

const base = "/owner/businesses/b/pages/p/counter";
const state = (manager: boolean): CounterState => ({ program: { enabled: true, stampsNeeded: 8, rewardEn: "a free coffee", rewardAr: "قهوة مجانية", cooldownMinutes: 0, cashierDailyCap: 50, undoMinutes: 10, lineMode: "default", lineEn: "", lineAr: "" },
  label: null, pageTitle: "Cafe", cashiers: [{ id: "s1", name: "Sara", role: manager ? "manager" : "cashier" }], signedIn: { id: "s1", name: "Sara" }, lockedUntil: null });

function Orders({ ar, manager, order, marks }: { ar: boolean; manager: boolean; order: PagerOrder; marks: Record<string, unknown> }) {
  const session = useSyncExternalStore(subscribeSession, sessionState);
  const [view, setView] = useState<OrdersView>({ tab: null, open: {} });
  useUnrung({ path: () => `${base}/live`, role: "cashier", active: true });
  const entries = collect({ ring: [], handled: [], history: [{ ...order, key: order.id!, pageId: "p", ...marks } as never], records: [...session.records.values()], held: [], linked: null });
  const orders = { ready: true, entries, tabs: buildTabs(entries, Date.now()), now: Date.now(), lateMinutes: 30, holding: { held: null, sending: [], failed: [] }, session, moreLater: 0 };
  return <OrdersPage orders={orders} place={{ base, ar, manager, pageTitle: "Cafe", loyalty: true, onSignedOut: () => { fake.calls.push({ path: "signed-out", body: null }); } }}
    view={view} setView={setView} show={null} onShown={() => undefined} again={0} />;
}

function Stamps({ ar, manager }: { ar: boolean; manager: boolean }) {
  const stamps = useStamps({ ar, base, state: state(manager), order: null, onSignedOut: () => undefined });
  return <StampsPage ar={ar} state={state(manager)} stamps={stamps} />;
}

let root: ReturnType<typeof createRoot> | null = null;
fake.mount = ({ screen, ar = false, manager = false, order, marks = {} }) => {
  document.documentElement.dir = ar ? "rtl" : "ltr";
  root?.unmount();
  root = createRoot(document.getElementById("root")!);
  root.render(<StrictMode><MemoryRouter initialEntries={[screen === "owner" ? `/owner/businesses/b/pages/p/order-history${pagerOrderHash(order!)}` : "/owner/"]}>
    <main className="mx-auto w-full max-w-md px-4 py-3">
      {screen === "orders" ? <Orders ar={ar} manager={manager} order={order!} marks={marks} />
        : screen === "stamps" ? <Stamps ar={ar} manager={manager} />
        : screen === "owner" ? <OrderPage locale={ar ? "ar" : "en"} onMark={() => Promise.resolve(false)} />
        : <ul><OrderRow order={{ ...order!, key: order!.id!, pageId: "p", day: "2026-12-30", ...marks } as never} locale={ar ? "ar" : "en"} open onToggle={() => undefined} /></ul>}
    </main>
  </MemoryRouter></StrictMode>);
};
