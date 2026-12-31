// How one run is split over several test machines. Nothing secret passes between them: every machine derives the same
// keys and tokens from a secret they all already hold (the API token with the run's id, by HMAC), and the same share of
// the cafes from the seed's fixed sizes.
import { createHmac, randomBytes } from "node:crypto";
import { pageCafes } from "./cafes.mjs";
import { SHARDS } from "./shards.mjs";

/** The secret everything else is derived from. LT_RUN_SECRET is set by local.mjs for its own driver processes. */
export function runSecret(env = process.env) {
  if (env.LT_RUN_SECRET) return env.LT_RUN_SECRET;
  if (env.CLOUDFLARE_API_TOKEN && env.GITHUB_RUN_ID) return createHmac("sha256", env.CLOUDFLARE_API_TOKEN).update(`nextap-loadtest:${env.GITHUB_RUN_ID}`).digest("base64url");
  if (Number(env.LT_DRIVERS ?? 1) > 1) throw new Error("loadtest: several drivers need GITHUB_RUN_ID and CLOUDFLARE_API_TOKEN, or LT_RUN_SECRET");
  return randomBytes(32).toString("base64url");
}
export const derive = (secret, label) => createHmac("sha256", secret).update(label).digest();

/** The one cafe of the hot phase: the biggest without a real page. */
export function hotCafeOf(cafes, pages) {
  const taken = new Set(pageCafes(cafes, pages).map((cafe) => cafe.i));
  const free = cafes.filter((cafe) => !taken.has(cafe.i));
  return (free.length ? free : cafes).reduce((best, cafe) => cafe.weight > best.weight ? cafe : best);
}

/** Which driver has each cafe (by cafe number). The real pages go together on one driver and the hot cafe on another,
 * each with a quarter of a usual driver's weight besides; every cafe then goes to whoever is emptiest. */
export function assign(cafes, drivers, pages) {
  const owner = new Array(cafes.length).fill(0);
  if (drivers <= 1) return owner;
  const special = [pageCafes(cafes, pages)];
  const hot = hotCafeOf(cafes, pages);
  if (!special[0].some((cafe) => cafe.i === hot.i)) special.push([hot]);
  const groups = special.filter((group) => group.length);
  // with very few drivers (the small run) the special cafes share one, so that another is left for the rest
  const own = Math.min(groups.length, drivers - 1);
  const load = new Array(drivers).fill(0), capacity = load.map((_, d) => d < own ? 0.25 : 1), done = new Set();
  groups.forEach((group, i) => { for (const cafe of group) { owner[cafe.i] = i % own; load[i % own] += cafe.weight; done.add(cafe.i); } });
  for (const cafe of [...cafes].sort((a, b) => b.weight - a.weight || a.i - b.i)) {
    if (done.has(cafe.i)) continue;
    let best = 0;
    for (let d = 1; d < drivers; d++) if ((load[d] + cafe.weight) / capacity[d] < (load[best] + cafe.weight) / capacity[best]) best = d;
    owner[cafe.i] = best;
    load[best] += cafe.weight;
  }
  return owner;
}

/** The sink's inboxes: with one driver a few of them, with several one each, so a driver gets only its own cafes' pushes. */
export const shardOf = (i, owner, drivers) => drivers <= 1 ? i % SHARDS : owner[i];
export const shardsOf = (driver, drivers) => drivers <= 1 ? [...Array(SHARDS).keys()] : [driver];

/** The load's phases with their start, in seconds after the agreed start: the same on every driver. */
export function planPhases(s) {
  const phases = [];
  let at = 0;
  const add = (name, kind, planned, seconds) => { phases.push({ name, kind, planned, seconds, at }); at += seconds; };
  for (const step of s.steps) add(`step ${step.rate}/s`, "step", step.rate, step.seconds);
  for (const step of s.recover) add(`recover ${step.rate}/s`, "recover", step.rate, step.seconds);
  if (s.jump) add(`jump ${s.jump.from}->${s.jump.to}/s`, "jump", s.jump.to, s.jump.ramp + s.jump.hold);
  if (s.hot) add(`hot cafe ${s.hot.perMinute}/min`, "hot", s.hot.base, s.hot.seconds);
  return phases;
}
