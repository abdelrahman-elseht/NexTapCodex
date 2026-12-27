// Owns what "Keep my change" saves after another phone or tab saved the page first: this phone's own changes laid on top of
// that save. Only what this phone changed since it last had the page from the server is taken; where both changed the same
// thing, this phone wins. Excludes when the question is asked and the saving itself (use-profile-draft.ts).

type Bag = Record<string, unknown>;
const isBag = (value: unknown): value is Bag => Boolean(value) && typeof value === "object" && !Array.isArray(value);

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((value, at) => same(value, b[at]));
  if (!isBag(a) || !isBag(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => same(a[key], b[key]));
}

/** One photo: these are only true together, so they are taken from one side as a whole. */
const PICTURE = ["src", "mediaAssetId", "mediaContentType"];
/** What tells one card of a list from another, first that is there. */
const NAMES = ["id", "mediaAssetId", "title", "name", "question", "author", "label", "value", "href", "alt", "src"];
const nameOf = (item: unknown): string | null => {
  if (!isBag(item)) return null;
  const key = NAMES.find((one) => typeof item[one] === "string" && item[one]);
  return key ? `${key}:${item[key] as string}` : null;
};
const alike = (a: unknown, b: unknown): boolean => (isBag(a) && isBag(b)
  ? Object.keys(a).some((key) => a[key] !== "" && same(a[key], b[key]))
  : !isBag(a) && !isBag(b));

/** For each item of `base`, where it is in `side`; -1 when that side removed it. */
function places(base: unknown[], side: unknown[]): number[] {
  const found = base.map(() => -1);
  const taken = new Set<number>();
  const pass = (fits: (item: unknown, other: unknown, at: number, to: number) => boolean) => base.forEach((item, at) => {
    if (found[at]! >= 0) return;
    const to = side.findIndex((other, index) => !taken.has(index) && fits(item, other, at, index));
    if (to >= 0) { found[at] = to; taken.add(to); }
  });
  // As it was; else under the same name; else renamed where it stood.
  pass((item, other) => same(item, other));
  pass((item, other) => nameOf(item) !== null && nameOf(item) === nameOf(other));
  pass((item, other, at, to) => at === to && alike(item, other));
  return found;
}

function mergeList(base: unknown[], mine: unknown[], theirs: unknown[]): unknown[] {
  const inMine = places(base, mine), inTheirs = places(base, theirs);
  const kept = inMine.filter((to) => to >= 0);
  const iMoved = kept.some((to, at) => at > 0 && to < kept[at - 1]!);
  // Each side as keys: "b2" is the third item both started from, "m0" or "t0" one that side added.
  const keys = (side: unknown[], found: number[], letter: string) => side.map((_, index) => {
    const at = found.indexOf(index);
    return at >= 0 ? `b${at}` : `${letter}${index}`;
  });
  const mineKeys = keys(mine, inMine, "m"), theirKeys = keys(theirs, inTheirs, "t");

  const values = new Map<string, unknown>();
  base.forEach((item, at) => {
    const m = inMine[at]!, t = inTheirs[at]!;
    if (m < 0) return;
    if (t >= 0) values.set(`b${at}`, merge(item, mine[m], theirs[t]));
    else if (!same(item, mine[m])) values.set(`b${at}`, mine[m]);
  });
  mine.forEach((item, index) => { if (mineKeys[index]!.startsWith("m")) values.set(mineKeys[index]!, item); });
  theirs.forEach((item, index) => {
    // The same photo or card added on both phones is one.
    if (theirKeys[index]!.startsWith("t") && !mine.some((other, at) => mineKeys[at]!.startsWith("m") && same(item, other))) values.set(theirKeys[index]!, item);
  });

  // The order is the other phone's, unless this one moved something.
  const [first, second] = iMoved ? [mineKeys, theirKeys] : [theirKeys, mineKeys];
  const order = first.filter((key) => values.has(key));
  second.forEach((key, index) => {
    if (!values.has(key) || order.includes(key)) return;
    const before = second.slice(0, index).reverse().find((one) => order.includes(one));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, key);
  });
  return order.map((key) => values.get(key));
}

function merge(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (same(mine, base)) return theirs;
  if (same(theirs, base) || same(mine, theirs)) return mine;
  if (Array.isArray(mine) && Array.isArray(theirs)) return mergeList(Array.isArray(base) ? base : [], mine, theirs);
  if (!isBag(mine) || !isBag(theirs)) return mine;
  const from = isBag(base) ? base : {};
  const out: Bag = {};
  const picture = (side: Bag) => PICTURE.map((key) => side[key]);
  const photo = "src" in mine || "mediaAssetId" in mine ? (same(picture(mine), picture(from)) ? theirs : mine) : null;
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const value = photo && PICTURE.includes(key) ? photo[key] : merge(from[key], mine[key], theirs[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/** `base` is the page as this phone last had it from the server, `mine` with its changes, `theirs` what is saved now. */
export const mergeDraft = <T>(base: T, mine: T, theirs: T): T => merge(base, mine, theirs) as T;
