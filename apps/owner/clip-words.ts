// Owns cutting staff-facing text to a limit at a word boundary with "…" (never mid-word, never through an emoji).
// public/pager-sw.js keeps its own copy of this function (a service worker cannot import); tests/unit/order-text-cut.test.ts
// runs both against the same cases. Excludes the limits themselves: the server owns them (routes/pager.ts, owner-counter.ts).

/** `value` unchanged when it fits in `max` letters; otherwise cut at the last space that leaves room for "…", with "…" added. A single word longer than `max` is cut by letters. */
export function clipWords(value: string, max: number): string {
  const letters = Array.from(value);
  if (letters.length <= max) return value;
  const room = letters.slice(0, Math.max(1, max - 1));
  let space = /\s/.test(letters[room.length]!) ? room.length : room.length - 1;
  while (space > 0 && !/\s/.test(letters[space]!)) space--;
  const cut = space > 0 ? room.slice(0, space) : room;
  return `${cut.join("").replace(/[\s,;:،]+$/u, "")}…`;
}
