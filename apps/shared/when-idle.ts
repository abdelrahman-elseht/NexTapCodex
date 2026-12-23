// Schedules low-priority work (loading code the first screen does not need) for after the page has loaded.
/** Runs `run` once the page has loaded and the browser has a quiet moment. Returns a cancel function. */
export function whenIdleAfterLoad(run: () => void, delayMs = 1500): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idle: number | undefined;
  const schedule = () => {
    timer = setTimeout(() => {
      if (typeof window.requestIdleCallback === "function")
        idle = window.requestIdleCallback(run, { timeout: 3000 });
      else run();
    }, delayMs);
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => {
    window.removeEventListener("load", schedule);
    if (timer !== undefined) clearTimeout(timer);
    if (idle !== undefined && typeof window.cancelIdleCallback === "function")
      window.cancelIdleCallback(idle);
  };
}
