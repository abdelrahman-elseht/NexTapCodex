// Builds counter mode's ring as a small WAV in memory, so no sound file is downloaded or cached. One 2 s loop: two
// short bursts of a fast two-tone trill (in the range phone speakers play loudest), then a pause. Pure function.

export const RING_LOOP_SECONDS = 2;
const BURSTS: Array<[number, number]> = [[0, 0.45], [0.6, 1.05]];
const TONES = [1320, 1760];
const TRILL_SECONDS = 0.04;
const FADE_SECONDS = 0.008;

/** 16-bit mono PCM WAV bytes for one loop of the ring. */
export function ringWav(sampleRate = 16000): Uint8Array {
  const samples = Math.round(sampleRate * RING_LOOP_SECONDS);
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i); };
  ascii(0, "RIFF"); view.setUint32(4, 36 + samples * 2, true); ascii(8, "WAVE");
  ascii(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  ascii(36, "data"); view.setUint32(40, samples * 2, true);
  let phase = 0;
  for (let i = 0; i < samples; i++) {
    const t = i / sampleRate;
    const burst = BURSTS.find(([start, end]) => t >= start && t < end);
    let value = 0;
    if (burst) {
      // One running phase while the pitch switches, so the trill has no clicks.
      phase += (2 * Math.PI * TONES[Math.floor((t - burst[0]) / TRILL_SECONDS) % 2]!) / sampleRate;
      const edge = Math.min(t - burst[0], burst[1] - t);
      const envelope = edge < FADE_SECONDS ? edge / FADE_SECONDS : 1;
      // A little third harmonic makes it sound brighter and louder on a small speaker.
      value = envelope * 0.92 * Math.tanh(1.6 * (Math.sin(phase) + 0.25 * Math.sin(3 * phase)));
    } else phase = 0;
    view.setInt16(44 + i * 2, Math.round(value * 32767), true);
  }
  return bytes;
}
