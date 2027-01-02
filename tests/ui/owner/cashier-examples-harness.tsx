// The cashier phone's example orders, drawn in a browser for cashier-examples.test.tsx. Everything an example must not touch is
// watched: requests, beacons, the phone's storage and what this app holds of real orders.
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { getCounterState } from "@/apps/owner/counter-ring/store";
import { giftsReconnected } from "@/apps/owner/order-gift/store";
import ExamplesPage from "@/apps/owner/screens/counter/examples/page";
import { answers } from "@/apps/owner/screens/counter/orders/answers";
import { sessionState } from "@/apps/owner/screens/counter/orders/session";

type Mount = { id?: string; ar?: boolean; stamps?: boolean; lateMinutes?: number };
type Fake = Window & { touched: string[]; mount: (mount: Mount) => void; held: () => unknown; reconnect: () => void };
const fake = window as unknown as Fake;
fake.touched = [];
const note = (what: string) => { fake.touched.push(what); };
window.fetch = async (input) => { note(`fetch ${String(input)}`); return new Response("{}"); };
navigator.sendBeacon = (url) => { note(`beacon ${String(url)}`); return true; };
window.open = (url) => { note(`open ${String(url)}`); return null; };
for (const name of ["setItem", "removeItem", "clear"] as const) {
  Object.defineProperty(Storage.prototype, name, { value: (key?: string) => note(`storage ${name} ${key ?? ""}`) });
}
for (const name of ["put", "add", "delete", "clear"] as const) {
  const real = IDBObjectStore.prototype[name] as (...args: unknown[]) => IDBRequest;
  Object.defineProperty(IDBObjectStore.prototype, name, { value(this: IDBObjectStore, ...args: unknown[]) { note(`history ${name}`); return real.apply(this, args); } });
}
Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => note(`copy ${text}`) } });

fake.held = () => ({ records: [...sessionState().records.keys()], notices: sessionState().notices.length, answers: answers.get(), ring: getCounterState().orders.length, handled: getCounterState().handled.length });
fake.reconnect = () => { giftsReconnected(); window.dispatchEvent(new Event("online")); document.dispatchEvent(new Event("visibilitychange")); };

let root: ReturnType<typeof createRoot> | null = null;
fake.mount = ({ id, ar = false, stamps = true, lateMinutes = 5 }) => {
  root?.unmount();
  document.documentElement.dir = ar ? "rtl" : "ltr";
  root = createRoot(document.getElementById("root")!);
  root.render(<MemoryRouter initialEntries={["/owner/help/examples"]}><ExamplesPage ar={ar} id={id} stamps={stamps} lateMinutes={lateMinutes} manager={false} pageTitle="Cafe" finished={null} /></MemoryRouter>);
};
