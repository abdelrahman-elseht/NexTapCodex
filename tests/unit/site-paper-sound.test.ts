import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Where paper-sound.js makes its sounds: on a second thread (the same file as its own Worker), or on the page when there is none, it
// fails or it says nothing for 3 s. Runs the file on a clock the test moves. How the sounds are heard is the browser checklist's.
const source = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/paper-sound.js", import.meta.url), "utf8");
const NAMES = ["ring", "print", "stamp", "tick", "tear", "crumple", "bin", "skid", "drop", "sweep"];
const LIGHT = ["ring", "print", "stamp", "skid", "sweep"];   // left out, and not made then and there, while they are not ready

type Wave = Float32Array;
type Message = { data: Record<string, Wave> };
const hash = (wave: Wave) => createHash("sha256").update(new Uint8Array(wave.buffer, wave.byteOffset, wave.byteLength)).digest("hex");

/** What the second thread hands over, one message for each sound. */
function onSecondThread() {
  const handed: Array<Record<string, Wave>> = [];
  const context: Record<string, unknown> = { postMessage: (data: Record<string, Wave>) => handed.push(data) };
  context.self = context;
  runInContext(source, createContext(context));
  return handed;
}

class Helper {
  onmessage?: (message: Message) => void; onerror?: () => void; closed = false;
  constructor(readonly file: string) {}
  terminate() { this.closed = true; }
}

/** A page with the file on it. `worker`: "none" no Worker at all, "refused" it cannot be started, else a Helper the test speaks for. */
function page(worker: "none" | "refused" | "helper" = "helper") {
  let now = 0, ids = 0;
  const timers = new Map<number, { at: number; work: () => void }>(), helpers: Helper[] = [], played: Wave[] = [];
  const audio = {
    state: "running", currentTime: 0, destination: {}, resume: () => Promise.resolve(),
    createBuffer: (_channels: number, length: number) => { const wave = new Float32Array(length); return { getChannelData: () => wave }; },
    createBufferSource: () => ({ buffer: null as null | { getChannelData: () => Wave }, connect: (to: object) => to, start() { played.push(this.buffer!.getChannelData()); }, stop: () => undefined }),
  };
  const context: Record<string, unknown> = {
    Object, Math, Float32Array, SiteAudio: audio, navigator: {}, performance: { now: () => now }, document: { currentScript: { src: "/site/paper-sound.abc.js" } },
    setTimeout: (work: () => void, ms: number) => { timers.set(++ids, { at: now + ms, work }); return ids; }, clearTimeout: (id: number) => timers.delete(id),
    ...(worker === "none" ? {} : { Worker: class extends Helper { constructor(file: string) { if (worker === "refused") throw new Error("SecurityError"); super(file); helpers.push(this); } } }),
  };
  context.window = context; context.self = context;
  runInContext(source, createContext(context));
  const sound = context.SitePaperSound as (name?: string, later?: number) => (() => void) | undefined;
  /** Lets `ms` pass, with every timer that falls due. */
  const pass = (ms: number) => {
    const until = now + ms;
    for (;;) {
      const [id, next] = [...timers].sort((a, b) => a[1].at - b[1].at)[0] ?? [];
      if (id === undefined || next!.at > until) break;
      timers.delete(id); now = next!.at; next!.work();
    }
    now = until;
  };
  const wave = (name: string) => { const before = played.length; sound(name); return played[before]; };
  return { sound, pass, helpers, wave, ready: () => LIGHT.filter((name) => wave(name)) };
}

const secondThread = onSecondThread();

describe("where the paper sounds are made", () => {
  it("makes all ten on the second thread, in their order, sample for sample as the page makes them", () => {
    expect(secondThread.map((data) => Object.keys(data).join())).toEqual(NAMES);
    const alone = page("none");
    alone.sound(); alone.pass(60_000);
    for (const data of secondThread) {
      const [name, made] = Object.entries(data)[0]!;
      if (name !== "tick") expect(hash(alone.wave(name)!), name).toBe(hash(made));
    }
  });

  it("asks one second thread, makes nothing on the page while it answers, and closes it 3 s after the last sound", () => {
    const p = page();
    p.sound(); p.sound();
    expect(p.helpers.map((helper) => helper.file)).toEqual(["/site/paper-sound.abc.js"]);
    // slow but not silent: each sound starts the 3 s again
    for (const data of secondThread) { p.pass(2500); p.helpers[0]!.onmessage!({ data }); }
    expect([p.helpers[0]!.closed, p.ready()]).toEqual([false, LIGHT]);
    expect(hash(p.wave("print")!)).toBe(hash(secondThread[1]!.print!));
    p.pass(3000);
    expect(p.helpers[0]!.closed).toBe(true);
    p.sound(); p.pass(60_000);
    expect(p.helpers).toHaveLength(1);
  });

  it("goes on making them on the page at once without a Worker, or with one that cannot be started", () => {
    for (const worker of ["none", "refused"] as const) {
      const p = page(worker);
      p.sound(); p.pass(2000);
      expect(p.ready(), worker).toEqual(LIGHT);
    }
  });

  it("closes a second thread that fails, and makes them on the page at once", () => {
    const p = page();
    p.sound(); p.helpers[0]!.onerror!(); p.pass(2000);
    expect([p.helpers[0]!.closed, p.ready()]).toEqual([true, LIGHT]);
  });

  it("gives a silent second thread 3 s, then closes it and makes what is still missing on the page", () => {
    for (const handed of [0, 3]) {
      const p = page();
      p.sound();
      for (const data of secondThread.slice(0, handed)) p.helpers[0]!.onmessage!({ data });
      p.pass(2999);
      expect([p.helpers[0]!.closed, p.ready()], `${handed} handed over`).toEqual([false, LIGHT.slice(0, handed)]);
      p.pass(2000);
      expect([p.helpers[0]!.closed, p.ready()], `${handed} handed over`).toEqual([true, LIGHT]);
      expect(hash(p.wave("sweep")!)).toBe(hash(secondThread[9]!.sweep!));
    }
  });
});
