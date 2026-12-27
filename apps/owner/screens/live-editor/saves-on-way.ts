// Owns knowing which of this phone's saves may or may not be on the server yet: sent and not answered, or cut off with no
// answer (a closing page aborts the request's promise, and the Worker still saves it). The next save names the revision the
// first of them was sent from and a print of each, so the Worker takes it whether or not they landed, and still refuses it
// after anyone else's save (domain/drafts.ts). Excludes sending.
import { contentPrint } from "@/workers/phase1-foundation/src/domain/content-print";

/** The most prints the Worker takes (routes/owner.ts). */
const MOST = 16;

type Chain = { from: number; sent: unknown[]; newest: Promise<boolean> };

export function createSavesOnWay() {
  let chain: Chain | null = null;
  const forget = () => { chain = null; };
  return {
    /** A save is out and nothing has said what became of it. */
    unknown: () => chain !== null,
    /** What those saves carry, oldest first. */
    sent: (): unknown[] => chain?.sent ?? [],
    /** Notes a save about to leave. `revision` is the one it would name with nothing else out. */
    start(content: unknown, revision: number) {
      const own = (chain ??= { from: revision, sent: [], newest: Promise.resolve(false) });
      const place = own.sent.push(content);
      return {
        expectedRevision: own.from,
        ...(place > 1 ? { after: own.sent.slice(Math.max(0, place - 1 - MOST), place - 1).map(contentPrint) } : {}),
        /** A save that left after this one and carries its change: its answer is the one that counts. */
        newer: () => (own.sent.length > place ? own.newest : null),
        /** The server took this one, or says someone else saved: nothing is in doubt any more, unless a newer one is out. */
        settled: () => { if (chain === own && own.sent.length === place) forget(); },
      };
    },
    /** The answer of the save that just left ahead of its turn. */
    newest(outcome: Promise<boolean>) { if (chain) chain.newest = outcome; },
    /** The screen now holds a version read from, or written to, the server another way. */
    forget,
  };
}
