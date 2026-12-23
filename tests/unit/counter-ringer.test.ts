// Counter mode ring timing (apps/owner/counter-ring/ringer.ts) with a stand-in <audio> element: the ring is loaded
// before any order and starts in the same task that receives one. Excludes real playback, which needs a phone.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Ringer } from "../../apps/owner/counter-ring/ringer";

class FakeAudio {
  static last: FakeAudio;
  paused = true; muted = false; currentTime = 0; loop = false; preload = "";
  plays = 0; loads = 0; refuse = false;
  private pauseListeners: Array<() => void> = [];
  constructor(readonly src: string) { FakeAudio.last = this; }
  setAttribute(): void {}
  addEventListener(name: string, listener: () => void): void { if (name === "pause") this.pauseListeners.push(listener); }
  load(): void { this.loads += 1; }
  play(): Promise<void> {
    this.plays += 1;
    if (this.refuse) return Promise.reject(new Error("NotAllowedError"));
    this.paused = false;
    return Promise.resolve();
  }
  pause(): void { if (this.paused) return; this.paused = true; this.pauseListeners.forEach((listener) => listener()); }
}

const page = { visibilityState: "visible" };

describe("counter mode ring timing", () => {
  beforeEach(() => {
    page.visibilityState = "visible";
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("document", page);
    vi.stubGlobal("navigator", { vibrate: vi.fn(() => true) });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:ring");
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it("builds and loads the ring before the first order, without playing it", () => {
    const ringer = new Ringer();
    ringer.prepare();
    expect(FakeAudio.last.loads).toBe(1);
    expect(FakeAudio.last.plays).toBe(0);
    expect(FakeAudio.last.loop).toBe(true);
  });

  it("keeps the unlocked ring playing muted, so an order rings in the same task from the loop's first burst", async () => {
    const ringer = new Ringer();
    expect(await ringer.unlock(true)).toBe(true);
    const audio = FakeAudio.last;
    expect(audio.paused).toBe(false);
    expect(audio.muted).toBe(true);
    audio.currentTime = 1.4;
    const plays = audio.plays;
    const started = ringer.start();
    // Before any await: the sound is already on, from the start of the loop, with no new play() to wait for.
    expect(audio.muted).toBe(false);
    expect(audio.currentTime).toBe(0);
    expect(audio.plays).toBe(plays);
    expect(await started).toBe("ringing");
  });

  it("goes back to a muted loop after the ring stops, pauses it off screen and resumes it on screen", async () => {
    const ringer = new Ringer();
    await ringer.unlock(true);
    await ringer.start();
    ringer.stop();
    const audio = FakeAudio.last;
    expect(audio.paused).toBe(false);
    expect(audio.muted).toBe(true);
    ringer.shown(false);
    expect(audio.paused).toBe(true);
    ringer.shown(true);
    expect(audio.paused).toBe(false);
    expect(audio.muted).toBe(true);
  });

  it("returns to the muted loop after the volume check ring, not to a paused element", async () => {
    vi.useFakeTimers();
    const ringer = new Ringer();
    await ringer.unlock();
    const audio = FakeAudio.last;
    expect(audio.muted).toBe(false);
    vi.advanceTimersByTime(1200);
    expect(audio.paused).toBe(false);
    expect(audio.muted).toBe(true);
  });

  it("keeps no loop before sound was allowed or after counter mode is turned off", async () => {
    const ringer = new Ringer();
    ringer.prepare();
    ringer.stop();
    expect(FakeAudio.last.paused).toBe(true);
    await ringer.unlock(true);
    ringer.off();
    expect(FakeAudio.last.paused).toBe(true);
    ringer.shown(true);
    expect(FakeAudio.last.paused).toBe(true);
  });

  it("answers blocked when the browser refuses sound, so the notification keeps its own", async () => {
    const ringer = new Ringer();
    ringer.prepare();
    FakeAudio.last.refuse = true;
    expect(await ringer.start()).toBe("blocked");
  });

  it("answers blocked when the phone pauses the ring right after the unmute (iPhone), so the notification keeps its sound", async () => {
    const ringer = new Ringer();
    await ringer.unlock(true);
    const audio = FakeAudio.last;
    const started = ringer.start();
    audio.refuse = true;
    audio.pause();
    expect(await started).toBe("blocked");
  });

  it("does not call a ring that staff stopped during the check a refusal", async () => {
    const ringer = new Ringer();
    await ringer.unlock(true);
    const started = ringer.start();
    ringer.stop();
    expect(await started).toBe("ringing");
  });

  it("tries once more when the browser pauses a ring by itself, and reports a refusal", async () => {
    const ringer = new Ringer();
    const blocked = vi.fn();
    ringer.onBlocked = blocked;
    await ringer.unlock(true);
    await ringer.start();
    const audio = FakeAudio.last;
    audio.refuse = true;
    audio.pause();
    await Promise.resolve(); await Promise.resolve();
    expect(blocked).toHaveBeenCalledTimes(1);
  });
});
