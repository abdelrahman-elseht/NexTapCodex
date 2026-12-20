// Owns how many small page previews (the style cards, the page step's hero) load at once. Each one is a whole page of its own, so a screen
// of them started together queues behind the browser's connection limit and the Worker, and the last one waited without end. The gate lets
// `limit` start; the rest wait their turn and start as soon as one is done or has been given up on. Excludes the frames (site-frame.tsx). No DOM.
export type FrameGate = { acquire: () => Promise<() => void>; active: () => number; waiting: () => number };

export function createFrameGate(limit: number): FrameGate {
  let active = 0;
  const queue: Array<() => void> = [];
  const next = () => { while (active < limit && queue.length) { active += 1; queue.shift()!(); } };
  return {
    acquire: () => new Promise((resolve) => {
      queue.push(() => {
        let freed = false;
        resolve(() => { if (freed) return; freed = true; active -= 1; next(); });
      });
      next();
    }),
    active: () => active,
    waiting: () => queue.length,
  };
}

/** The thumbnails' gate: two page loads at a time. */
export const thumbnailGate = createFrameGate(2);
/** How long one load may take before it is started again, and how many starts a frame gets before it asks the owner to retry. */
export const FRAME_STALL_MS = 20_000;
export const FRAME_STARTS = 3;
