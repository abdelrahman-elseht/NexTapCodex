// Plays counter mode's ring on loop through one <audio> element. On iPhone an <audio> element plays even with the
// silent switch on (Web Audio does not) and at the phone's media volume. Browsers only let a page start sound after a
// tap, so unlock() must run inside the tap that turns counter mode on; later start() calls reuse that same element.
import { ringWav, RING_LOOP_SECONDS } from "./ring-sound";

export type RingStart = "ringing" | "blocked";

export class Ringer {
  private audio: HTMLAudioElement | null = null;
  private buzz: ReturnType<typeof setInterval> | undefined;
  private preview: ReturnType<typeof setTimeout> | undefined;
  ringing = false;

  private element(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const url = URL.createObjectURL(new Blob([ringWav() as BlobPart], { type: "audio/wav" }));
    const audio = new Audio(url);
    audio.loop = true;
    audio.preload = "auto";
    audio.setAttribute("playsinline", "");
    this.audio = audio;
    return audio;
  }

  /** Call inside a tap. Plays one ring so the owner hears the volume; resolves false if the browser refused sound.
   * `quiet` plays it muted and stops at once: used for any tap after the app reopened, which unlocks sound for this
   * element (the browser counts the tap) without a ring on every tap. */
  async unlock(quiet = false): Promise<boolean> {
    const audio = this.element();
    if (quiet && this.ringing) return true;
    try {
      audio.currentTime = 0;
      audio.muted = quiet;
      await audio.play();
    } catch {
      audio.muted = false;
      return false;
    }
    clearTimeout(this.preview);
    if (quiet) {
      if (!this.ringing) audio.pause();
      audio.muted = false;
      return true;
    }
    this.preview = setTimeout(() => { if (!this.ringing) audio.pause(); }, RING_LOOP_SECONDS * 550);
    return true;
  }

  async start(): Promise<RingStart> {
    const audio = this.element();
    this.ringing = true;
    clearTimeout(this.preview);
    // Android also buzzes with each ring; iPhone has no vibration API, so this does nothing there.
    if (this.buzz === undefined && typeof navigator.vibrate === "function") {
      navigator.vibrate([400, 150, 400]);
      this.buzz = setInterval(() => navigator.vibrate?.([400, 150, 400]), RING_LOOP_SECONDS * 1000);
    }
    try {
      audio.muted = false;
      if (audio.paused) { audio.currentTime = 0; await audio.play(); }
      return "ringing";
    } catch {
      return "blocked";
    }
  }

  stop(): void {
    this.ringing = false;
    clearTimeout(this.preview);
    if (this.buzz !== undefined) { clearInterval(this.buzz); this.buzz = undefined; navigator.vibrate?.(0); }
    this.audio?.pause();
  }
}
