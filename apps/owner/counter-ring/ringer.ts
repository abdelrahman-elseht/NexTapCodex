// Plays counter mode's ring on loop through one <audio> element. On iPhone an <audio> element plays even with the
// silent switch on (Web Audio does not) and at the phone's media volume. Browsers only let a page start sound after a
// tap, so unlock() must run inside the tap that turns counter mode on; later start() calls reuse that same element.
// Zero delay: the ring is built and loaded before the first order (prepare), and between orders the element keeps
// playing muted while the app is on screen ("warm"). A paused element is unloaded by Chrome and Safari after a while,
// and starting it again took long enough that the order notification beeped first; a warm ring starts by unmuting it
// at the loop's first burst, in the same task that receives the order. Muted media takes no audio focus, so it never
// stops the phone's music or shows a media player. Hidden, it pauses (a hidden app does not ring; the notification does).
import { ringWav, RING_LOOP_SECONDS } from "./ring-sound";

export type RingStart = "ringing" | "blocked";
/** How long start() watches a started ring before saying it really plays (the worker waits up to 500 ms in all). */
export const RING_CONFIRM_MS = 150;

export class Ringer {
  private audio: HTMLAudioElement | null = null;
  private buzz: ReturnType<typeof setInterval> | undefined;
  private preview: ReturnType<typeof setTimeout> | undefined;
  /** Sound was allowed by a tap, so the element may keep playing muted between orders. */
  private warm = false;
  ringing = false;
  /** Called when the browser stopped a ring that had started and would not let it play again (a tap fixes it). */
  onBlocked: (() => void) | null = null;

  private element(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const url = URL.createObjectURL(new Blob([ringWav() as BlobPart], { type: "audio/wav" }));
    const audio = new Audio(url);
    audio.loop = true;
    audio.preload = "auto";
    audio.setAttribute("playsinline", "");
    // A browser that pauses the ring by itself (iPhone can, when sound is turned on without a tap) gets one more try.
    audio.addEventListener("pause", () => {
      if (this.ringing) audio.play().catch(() => { this.warm = false; this.onBlocked?.(); });
    });
    this.audio = audio;
    return audio;
  }

  /** Builds and loads the ring before any order, so the first one has nothing to wait for. */
  prepare(): void {
    try { this.element().load(); } catch { /* loaded on first use instead */ }
  }

  private visible(): boolean {
    return typeof document === "undefined" || document.visibilityState === "visible";
  }

  /** Between orders: muted and still playing while on screen (warm), paused otherwise. */
  private idle(): void {
    const audio = this.audio;
    if (!audio || this.ringing) return;
    audio.muted = true;
    if (this.warm && this.visible()) {
      if (audio.paused) audio.play().catch(() => { this.warm = false; });
    } else audio.pause();
  }

  /** The app went off screen or came back: pause the warm loop, or start it again. */
  shown(visible: boolean): void {
    if (!this.audio || this.ringing) return;
    if (visible) this.idle(); else this.audio.pause();
  }

  /** Call inside a tap. Plays one ring so the owner hears the volume; resolves false if the browser refused sound.
   * `quiet` plays it muted: used for any tap after the app reopened, which unlocks sound for this element (the browser
   * counts the tap) without a ring on every tap. */
  async unlock(quiet = false): Promise<boolean> {
    const audio = this.element();
    if (quiet && this.ringing) return true;
    try {
      if (!quiet || audio.paused) audio.currentTime = 0;
      audio.muted = quiet;
      await audio.play();
    } catch {
      audio.muted = false;
      return false;
    }
    this.warm = true;
    clearTimeout(this.preview);
    if (quiet) { this.idle(); return true; }
    this.preview = setTimeout(() => this.idle(), RING_LOOP_SECONDS * 550);
    return true;
  }

  async start(): Promise<RingStart> {
    const audio = this.element();
    this.ringing = true;
    clearTimeout(this.preview);
    // Sound first: a warm element rings from here, before anything else runs. It starts at the loop's first burst, so
    // there is no silent part of the loop to wait through.
    try {
      audio.currentTime = 0;
      audio.muted = false;
    } catch { /* a fresh element: play() below */ }
    // Android also buzzes with each ring; iPhone has no vibration API, so this does nothing there.
    if (this.buzz === undefined && typeof navigator.vibrate === "function") {
      navigator.vibrate([400, 150, 400]);
      this.buzz = setInterval(() => navigator.vibrate?.([400, 150, 400]), RING_LOOP_SECONDS * 1000);
    }
    try {
      if (audio.paused) await audio.play();
    } catch {
      return "blocked";
    }
    // iPhone can take the unmute and then pause the element a moment later, which left an order on screen with no sound
    // while the notification had already been made silent. One short look before answering "ringing" catches that, and
    // the notification then keeps its own sound. Stopped meanwhile (staff tapped): that is not a refusal.
    await new Promise((settled) => setTimeout(settled, RING_CONFIRM_MS));
    if (this.ringing && (audio.paused || audio.muted)) return "blocked";
    this.warm = true;
    return "ringing";
  }

  stop(): void {
    this.ringing = false;
    clearTimeout(this.preview);
    if (this.buzz !== undefined) { clearInterval(this.buzz); this.buzz = undefined; navigator.vibrate?.(0); }
    this.idle();
  }

  /** Counter mode turned off: no sound and no warm loop until the next unlock. */
  off(): void {
    this.warm = false;
    this.stop();
  }
}
