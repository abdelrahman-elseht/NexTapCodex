import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// The guest page's one sound output (window.SiteAudio), woken by order-ready.js in the first tap after the load and after each
// return: an iPhone may say "running" and stay silent, or be "interrupted". Runs the three sound files together on a stand-in
// AudioContext and a clock the test moves. Whether a real iPhone is heard can only be tried on one.
const read = (name: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${name}`, import.meta.url), "utf8");
const FILES = { ready: read("order-ready.js"), paper: read("paper-sound.js"), stamp: read("stamp-sound.js") };
type Handler = (event: unknown) => void;
type Options = { files?: Array<keyof typeof FILES>; audio?: "none"; resumeTakes?: number; never?: boolean; tapped?: boolean };

function page(options: Options = {}) {
  let now = 1000, ids = 0, active = true;
  const timers = new Map<number, { at: number; every: number; work: () => void }>();
  const set = (work: () => void, ms = 0, every = 0) => { timers.set(++ids, { at: now + ms, every, work }); return ids; };
  const calls: string[] = [], contexts: Audio[] = [];
  /** `still`: says "running" and is silent, its clock standing, until it is suspended and resumed. */
  class Audio {
    state = "suspended"; still = false; destination = {}; private at = 0; private from = now;
    constructor() { contexts.push(this); }
    get currentTime() { if (this.state === "running" && !this.still) this.at += (now - this.from) / 1000; this.from = now; return this.at; }
    set(state: string) { void this.currentTime; this.state = state; }
    suspend() { calls.push("suspend"); return Promise.resolve().then(() => { this.set("suspended"); this.still = false; }); }
    resume() {
      calls.push("resume");
      if (options.never) return new Promise<void>(() => undefined);
      if (!options.resumeTakes) return Promise.resolve().then(() => this.set("running"));
      return new Promise<void>((done) => { set(() => { this.set("running"); done(); }, options.resumeTakes); });
    }
    createBuffer(_channels: number, length: number) { const wave = new Float32Array(length); return { length, getChannelData: () => wave }; }
    createBufferSource() {
      return { buffer: null as null | { length: number }, loop: false, connect: (to: object) => to,
        stop() { if (this.loop) calls.push("tick stopped"); },
        start() { calls.push(this.buffer!.length === 1 ? "soundless" : this.loop ? "tick" : "sound"); } };
    }
    createGain() { const gain = { setValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}, exponentialRampToValueAtTime() {} }; return { gain, connect: (to: object) => to }; }
    createOscillator() { return { frequency: {}, connect: (to: object) => to, start: () => { calls.push("tune"); }, stop: () => undefined }; }
  }
  const listeners: Record<string, Handler[]> = {};
  const listen = (type: string, handler: Handler) => { (listeners[type] ??= []).push(handler); };
  const element = () => ({ innerHTML: "", className: "", textContent: "", style: {}, addEventListener() {}, append() {}, remove() {}, querySelector: () => null });
  const documentStub = { documentElement: { lang: "en", dataset: {} }, title: "Cafe", visibilityState: "visible", head: element(), body: element(),
    currentScript: { src: "/site/sound.js" }, addEventListener: listen, createElement: element, getElementById: () => null, querySelector: () => null };
  class Clock extends Date { static override now() { return now; } }
  const context: Record<string, unknown> = {
    document: documentStub, addEventListener: listen, location: { pathname: "/b/cafe" }, Date: Clock, performance: { now: () => now },
    navigator: { userActivation: { get isActive() { return active; }, hasBeenActive: options.tapped === true } },
    __nextapSiteData: { publicPageSlug: "cafe", settings: {} }, SiteEscape: { html: String }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setTimeout: (work: () => void, ms?: number) => set(work, ms), clearTimeout: (id: number) => timers.delete(id),
    setInterval: (work: () => void, ms: number) => set(work, ms, ms), clearInterval: (id: number) => timers.delete(id),
    Object, Math, JSON, Promise, Float32Array, Float64Array,
    ...(options.audio === "none" ? {} : { AudioContext: Audio }),
  };
  context.window = context; context.self = context;
  const vm = createContext(context);
  for (const file of options.files ?? ["ready", "paper", "stamp"]) runInContext(FILES[file], vm);
  const settle = async () => { for (let turn = 0; turn < 6; turn += 1) await new Promise((resolve) => setImmediate(resolve)); };
  const fire = (type: string) => { for (const handler of listeners[type] ?? []) handler({}); };
  const pass = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      await settle();
      const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      const [id, timer] = next;
      now = timer.at;
      if (timer.every) timer.at = now + timer.every; else timers.delete(id);
      timer.work();
    }
    now = end; await settle();
  };
  const tap = async (type: "click" | "touchend" = "click") => { calls.length = 0; fire(type); const during = [...calls]; await settle(); return during; };
  /** Away (another app, the lock screen) for a moment, then back. */
  const away = async (leave: (audio: Audio) => void = () => undefined) => {
    documentStub.visibilityState = "hidden"; fire("visibilitychange"); const audio = contexts[0]; if (audio) leave(audio);
    await pass(5000); documentStub.visibilityState = "visible"; fire("visibilitychange"); fire("pageshow"); await settle();
  };
  const paper = () => context.SitePaperSound as ((name?: string) => () => void) & { clock: (since: number | null) => void };
  const stamp = () => context.SiteStampSound as { play: (name: string) => () => void };
  return { tap, away, pass, calls, contexts, paper, stamp, audio: () => contexts[0]!, swipe: () => { active = false; }, touch: () => { active = true; } };
}

const WOKEN = expect.arrayContaining(["suspend", "resume", "soundless"]);   // all of it inside the tap

describe("the page's sound is woken by a tap", () => {
  it("wakes it inside the first tap after the load, once", async () => {
    const p = page();
    expect(await p.tap("touchend")).toEqual(WOKEN);
    expect(p.audio().state).toBe("running");
    expect(await p.tap()).not.toContain("suspend");
    expect(p.calls).not.toContain("soundless");
    expect(p.contexts).toHaveLength(1);
  });

  it("wakes it again in the first tap after each return, not on a swipe", async () => {
    const p = page();
    await p.tap(); await p.pass(1000);
    for (let turn = 0; turn < 2; turn += 1) {
      await p.away();
      p.swipe();
      expect(await p.tap("touchend")).not.toContain("suspend");
      p.touch();
      expect(await p.tap("touchend")).toEqual(WOKEN);
      expect(await p.tap()).not.toContain("suspend");
    }
  });

  it("starts a clock that stands still while the context says running, a tick on it or not", async () => {
    for (const ticking of [false, true]) {
      const p = page();
      await p.tap();
      p.paper()("tick"); await p.pass(5000);
      if (ticking) p.paper().clock(0);
      await p.away((audio) => { void audio.currentTime; audio.still = true; });
      const stood = p.audio().currentTime;
      expect(await p.tap(), `tick ${ticking}`).toEqual(WOKEN);
      await p.pass(1000);
      expect(p.audio().currentTime, `tick ${ticking}`).toBeGreaterThan(stood);
    }
  });

  it("resumes an interrupted context", async () => {
    const p = page();
    await p.tap(); await p.pass(1000);
    await p.away((audio) => audio.set("interrupted"));
    expect(await p.tap()).toContain("resume");
    expect(p.audio().state).toBe("running");
  });

  it("never suspends under a sound that is playing, and wakes at the next tap after it", async () => {
    const sounds: Array<[string, (p: ReturnType<typeof page>) => void]> = [
      ["a paper sound", (p) => { p.paper()("tear"); }],
      ["a stamp sound", (p) => { p.swipe(); p.stamp().play("land"); p.touch(); }],   // started by a film, not by a tap
    ];
    for (const [what, start] of sounds) {
      const p = page();
      await p.tap(); await p.away(); start(p); await p.pass(100);
      expect(p.calls, what).toContain("sound");
      expect(await p.tap(), what).not.toContain("suspend");
      await p.pass(10_000);
      expect(await p.tap(), what).toEqual(WOKEN);
    }
  });

  it("wakes it under the clock's tick too, once per return: the same tick goes on, and another sound still comes first", async () => {
    const p = page();
    await p.tap(); p.paper()("tick"); await p.pass(5000);
    p.paper().clock(0);
    expect(p.calls).toContain("tick");
    await p.away();
    await p.pass(1000);
    expect(await p.tap()).toEqual(WOKEN);
    expect(await p.tap()).not.toContain("suspend");   // one gap for one return
    p.calls.length = 0; p.paper().clock(0); await p.pass(1000);
    expect([p.calls, p.audio().state]).toEqual([[], "running"]);   // the pager asks again: no second clock, the first never stopped
    await p.away(); p.paper()("tear"); await p.pass(100);
    expect(await p.tap()).not.toContain("suspend");
    await p.pass(10_000);
    expect(await p.tap()).toEqual(WOKEN);
  });

  it("has a film's sound ready after a slow first resume, and still leaves out one asked while it is under way", async () => {
    const p = page({ resumeTakes: 600 });
    await p.tap();
    p.calls.length = 0; p.paper()("tear"); await p.pass(1000);
    expect(p.calls).not.toContain("sound");   // 600 ms late would be out of step
    p.calls.length = 0; p.paper()("tear");
    expect(p.calls).toEqual(["sound"]);
  });

  it("goes on when a resume never settles, and without any AudioContext", async () => {
    for (const options of [{ never: true }, { audio: "none" as const }]) {
      const p = page(options);
      await p.tap(); await p.away(); await p.tap();
      expect(() => { p.paper()("tear")(); p.paper().clock(0); p.stamp().play("land")(); }).not.toThrow();
      expect(p.calls).not.toContain("sound");
    }
  });

  it("opens the sound on a page without order-ready.js, with a soundless sample from the receipt's tap", async () => {
    for (const files of [["paper"], ["stamp"], ["paper", "stamp"]] as const) {
      const p = page({ files: [...files] });
      if (files[0] === "paper") p.paper()(); else await p.tap();
      await p.pass(100);
      expect(p.audio().state, files.join()).toBe("running");
      expect(p.calls.includes("soundless"), files.join()).toBe(files[0] === "paper");
      expect(p.calls).not.toContain("suspend");
    }
  });

  it("is woken once, by order-ready.js, when stamp-sound.js is on the page too, and only by a tap", async () => {
    // stamp-sound.js opens the sound as it loads on a page already tapped: that must not use up the wake of the next tap
    const p = page({ files: ["ready", "stamp"], tapped: true });
    expect(p.calls).not.toContain("suspend");
    const during = await p.tap();
    expect([during.filter((call) => call === "suspend").length, p.contexts.length]).toEqual([1, 1]);
  });
});
