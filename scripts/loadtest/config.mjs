// Owns the load test's names (every Cloudflare resource is nextap-loadtest*), the guard that refuses any other name, the
// run settings read from the environment (LT_*) and where a run keeps its files (.wrangler/loadtest, gitignored).
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(fileURLToPath(import.meta.url), "../../..");
export const outDir = resolve(root, ".wrangler/loadtest");
export const stateFile = resolve(outDir, "state.json");
export const reportDir = resolve(outDir, "report");
export const partsDir = resolve(outDir, "parts");   // one result file from each driver (merge.mjs)
export const PREFIX = "nextap-loadtest";
export const NAMES = { db: PREFIX, staff: `${PREFIX}-staff`, owner: `${PREFIX}-owner`, sink: `${PREFIX}-sink` };

/** Every create and delete passes its name through here. */
export function guardName(name) {
  if (typeof name !== "string" || !/^nextap-loadtest(-[a-z0-9-]+)?$/.test(name)) throw new Error(`loadtest: refusing a resource that is not ${PREFIX}*: ${name}`);
  return name;
}

const num = (env, name, fallback) => {
  const value = env[name] === undefined || env[name] === "" ? fallback : Number(env[name]);
  if (!Number.isFinite(value)) throw new Error(`loadtest: ${name} is not a number`);
  return value;
};
/** "rate:seconds,..." in orders a second. */
const steps = (text) => text.split(",").filter(Boolean).map((part) => {
  const [rate, seconds] = part.split(":").map(Number);
  if (!(rate > 0 && seconds > 0)) throw new Error(`loadtest: bad step ${part}`);
  return { rate, seconds };
});

export const PROFILES = {
  full: { LT_PAGES: "3", LT_DRIVERS: "16" },
  // why the app answers 500 under load, and from which rate: close steps, nothing else
  why: { LT_STEPS: "25:90,30:90,35:90,40:90,45:90,50:120", LT_RECOVER: "", LT_JUMP: "", LT_HOT: "", LT_PAGES: "0", LT_DRIVERS: "16" },
  // after the fixes: how far the steps go now, with the real pages; a failed step is the last one
  after: { LT_STEPS: "25:90,40:120,50:120,75:120,100:120,150:120", LT_RECOVER: "", LT_JUMP: "", LT_HOT: "", LT_PAGES: "3", LT_DRIVERS: "16", LT_STOP_AFTER_CUT: "1" },
  // proves the hosted path first
  small: { LT_CAFES: "6", LT_STEPS: "2:60", LT_RECOVER: "", LT_JUMP: "", LT_HOT: "", LT_METER_WAIT_S: "180", LT_PAGES: "3", LT_DRIVERS: "2",
    LT_PAGE_BURST: "6", LT_PAGE_LATE_ORDERS: "0", LT_PAGE_HIDDEN_ORDERS: "0" },
  // the local proof: about 60 orders with short waits
  local: { LT_CAFES: "3", LT_STEPS: "2:30", LT_RECOVER: "", LT_JUMP: "", LT_HOT: "", LT_CONFIRM_MS: "1000-4000", LT_READY_MS: "2000-5000",
    LT_PAGE_BURST: "12",
    // screens older than 60 s are told to sign in again (4001) by their next order, so the wait exercises that path too
    LT_SETTLE_MS: "200", LT_CANCEL_SHARE: "0.08", LT_DRAIN_S: "45", LT_WARMUP_S: "65" },
  smoke: { LT_CAFES: "3", LT_STEPS: "1:8", LT_RECOVER: "", LT_JUMP: "", LT_HOT: "", LT_CONFIRM_MS: "1000-2000", LT_READY_MS: "1000-2000",
    LT_SETTLE_MS: "100", LT_CANCEL_SHARE: "0.2", LT_DRAIN_S: "35", LT_WARMUP_S: "0",
    LT_PAGE_BURST: "6" },
};

export function settings(profile = process.env.LT_PROFILE || "full", base = process.env) {
  if (!PROFILES[profile]) throw new Error(`loadtest: unknown profile ${profile}`);
  const env = { ...PROFILES[profile], ...Object.fromEntries(Object.entries(base).filter(([k]) => k.startsWith("LT_"))) };
  const range = (name, fallback) => (env[name] || fallback).split("-").map(Number);
  const text = (name, fallback) => (env[name] === undefined ? fallback : env[name]);
  const jump = text("LT_JUMP", "3>50:60:180"), hot = text("LT_HOT", "90:120");
  return {
    profile,
    cafes: num(env, "LT_CAFES", 500),
    // how many test machines share the load, and which one this process is (spread.mjs)
    drivers: num(env, "LT_DRIVERS", 1),
    driver: num(env, "LT_DRIVER", 0),
    // hosted: how long after the setup every driver starts its first step
    startInS: num(env, "LT_START_IN_S", 420),
    // the agreed start of the first step (epoch ms), from the setup; 0: after this driver's own warmup
    startAt: num(env, "LT_START_AT", 0),
    // one driver's bounds on connections: keep-alive sockets per address for the requests, and open guest sockets
    pool: num(env, "LT_POOL", 30),
    guestSockets: num(env, "LT_GUEST_SOCKETS", 200),
    // over this share of requests or socket openings that never got a connection, a step proves nothing about the system
    netShare: num(env, "LT_NET_SHARE", 0.005),
    // debug only: "connect:10" sends every 10th order to a closed port, "503:10" answers it with a 503
    fake: env.LT_FAKE || "",
    // debug only, local copy only: makes a binding throw (lab-why.ts), to prove the report says why
    fakeThrow: env.LT_FAKE_THROW || "",
    seed: num(env, "LT_SEED", Math.floor(Math.random() * 1e9)),
    steps: steps(text("LT_STEPS", "12:300,25:240,50:240,100:240,200:180")),
    recover: steps(text("LT_RECOVER", "3:60")),
    // from>to : seconds to climb : seconds to hold
    jump: jump ? (([from, rest]) => { const [to, ramp, hold] = rest.split(":").map(Number); return { from: Number(from), to, ramp, hold }; })(jump.split(">")) : null,
    // orders a minute on one cafe : seconds, while the others run at LT_HOT_BASE a second
    hot: hot ? (([perMinute, seconds]) => ({ perMinute, seconds, base: num(env, "LT_HOT_BASE", 12) }))(hot.split(":").map(Number)) : null,
    mix: { table: 0.7, pickup: 0.15, delivery: 0.15 },
    confirmMs: range("LT_CONFIRM_MS", "3000-15000"),
    readyMs: range("LT_READY_MS", "10000-40000"),
    settleMs: num(env, "LT_SETTLE_MS", 8000),
    liveShare: num(env, "LT_LIVE_SHARE", 0.7),
    cancelShare: num(env, "LT_CANCEL_SHARE", 0.02),
    stampShare: num(env, "LT_STAMP_SHARE", 0.3),
    wifiShare: num(env, "LT_WIFI_SHARE", 0.3),
    missingMs: num(env, "LT_MISSING_S", 30) * 1000,
    drainS: num(env, "LT_DRAIN_S", 75),
    warmupS: num(env, "LT_WARMUP_S", 20),
    maxOrders: num(env, "LT_MAX_ORDERS", 150_000),
    maxMinutes: num(env, "LT_MAX_MINUTES", 50),
    failShare: num(env, "LT_FAIL_SHARE", 0.01),
    slowShare: num(env, "LT_SLOW_SHARE", 0.05),
    slowMs: num(env, "LT_SLOW_MS", 2000),
    // a step is not cut short, and the storm stop does not act, before it has run this long
    minStepS: num(env, "LT_MIN_STEP_S", 30),
    stopAfterCut: env.LT_STOP_AFTER_CUT === "1",
    // debug only: "after:seconds", the biggest cafe's screen loses its connection that long after the start; LT_CATCHUP=0
    // makes the screens ignore the Worker's list of waiting orders, to prove that those orders are then reported missing
    away: env.LT_AWAY ? (([after, seconds]) => ({ after, seconds }))(env.LT_AWAY.split(":").map(Number)) : null,
    catchUp: env.LT_CATCHUP !== "0",
    // debug only: the driver throws away every push and socket message of the Nth accepted order, to prove the checker sees a loss
    dropNth: num(env, "LT_DROP_NTH", 0),
    meterWaitS: num(env, "LT_METER_WAIT_S", 240),
    // real cashier pages (screens.mjs): how many of the biggest cafes; 0 is none
    pages: num(env, "LT_PAGES", 0),
    pageLateMin: num(env, "LT_PAGE_LATE_MIN", 1),
    pageLateOrders: num(env, "LT_PAGE_LATE_ORDERS", 3),
    pageOfflineS: num(env, "LT_PAGE_OFFLINE_S", 90),
    pageBurst: num(env, "LT_PAGE_BURST", 40),
    // the first this many pages are desktop size; on those, a background-tab check
    pageDesktop: num(env, "LT_PAGE_DESKTOP", 1),
    pageHiddenS: num(env, "LT_PAGE_HIDDEN_S", 60),
    pageHiddenOrders: num(env, "LT_PAGE_HIDDEN_ORDERS", 3),
    // debug only: the page never gets the Nth order sent to a page cafe, to prove a card that never appears is reported
    pageDropNth: num(env, "LT_PAGE_DROP_NTH", 0),
    // the hosted run's cost guard (guard.mjs)
    maxExtraUsd: num(env, "LT_MAX_EXTRA_USD", 1),
    allowUnknownUsage: env.LT_ALLOW_UNKNOWN_USAGE === "1",
    // this machine's ports for a local run
    appPort: num(env, "LT_PORT_APP", 8790),
    sinkPort: num(env, "LT_PORT_SINK", 8791),
  };
}
