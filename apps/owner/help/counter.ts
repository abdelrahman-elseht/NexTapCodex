// Which documents Help on the cashier phone shows: only those marked `counter`, and of those only what the signed-in
// person can do on this phone. Nothing of the owner's is in the list, so no link or address can reach it. Pure.
import type { HelpDoc } from "./types";
import { visibleDocs } from "./visible";

export interface CounterHelp { stamps: boolean; manager: boolean; camera: boolean }

export function counterDocs(docs: readonly HelpDoc[], can: CounterHelp): HelpDoc[] {
  const mine = docs.filter((doc) => doc.counter && (!doc.counter.stamps || can.stamps) && (!doc.counter.manager || can.manager) && (!doc.counter.camera || can.camera));
  // The same line-by-line rules as the owner's Help: no stamp lines without stamps. A cashier phone takes orders.
  return visibleDocs(mine, { plan: null, store: true, role: "staff", loyaltyOn: can.stamps, delivery: null });
}
