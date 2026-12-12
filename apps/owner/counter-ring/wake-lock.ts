// Keeps the counter phone's screen on while counter mode is on (Screen Wake Lock API). The browser drops the lock
// whenever the app is hidden, so it is asked for again each time the app is shown. Where the API is missing or refused,
// the owner is asked to set the phone's auto-lock to Never instead.
export type WakeState = "on" | "unsupported" | "failed" | "off";

type Sentinel = { release: () => Promise<void>; addEventListener: (type: "release", cb: () => void) => void };
type WakeLockApi = { request: (type: "screen") => Promise<Sentinel> };

export class ScreenAwake {
  private sentinel: Sentinel | null = null;
  private wanted = false;
  state: WakeState = "off";

  constructor(private readonly onChange: (state: WakeState) => void) {}

  private set(state: WakeState) { if (state !== this.state) { this.state = state; this.onChange(state); } }

  private readonly onVisible = () => { if (this.wanted && document.visibilityState === "visible" && !this.sentinel) void this.acquire(); };

  private async acquire(): Promise<void> {
    const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
    if (!api) { this.set("unsupported"); return; }
    try {
      const sentinel = await api.request("screen");
      if (!this.wanted) { void sentinel.release().catch(() => undefined); return; }
      this.sentinel = sentinel;
      sentinel.addEventListener("release", () => { if (this.sentinel === sentinel) this.sentinel = null; });
      this.set("on");
    } catch {
      this.set("failed");
    }
  }

  async keep(): Promise<void> {
    if (!this.wanted) { this.wanted = true; document.addEventListener("visibilitychange", this.onVisible); }
    if (!this.sentinel) await this.acquire();
  }

  release(): void {
    this.wanted = false;
    document.removeEventListener("visibilitychange", this.onVisible);
    const sentinel = this.sentinel;
    this.sentinel = null;
    void sentinel?.release().catch(() => undefined);
    this.set("off");
  }
}
