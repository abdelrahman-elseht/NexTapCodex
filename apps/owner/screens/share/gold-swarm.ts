// Owns playing the Wi-Fi QR's gold "swarm" animation for a profile QR on the owner's own phone. The script is the same file
// the customer page uses (workers/.../vendor/gold-qr-swarm.js); Vite emits it as its own hashed file, so it is fetched only
// when the Share screen asks for it and never joins the owner app's first load or the phone's precache. Excludes the static
// QR, which is drawn by apps/shared/qr/branded-qr.ts and shown once the animation settles.
import swarmUrl from "@/workers/phase1-foundation/public/profile-assets/site/assets/vendor/gold-qr-swarm.js?url";
import { QR_LOGO_SIZE_STEPS, type QrStyle } from "@/workers/phase1-foundation/src/domain/qr-style";

type SwarmHandle = { update(options: { shown?: boolean }): void; destroy?: () => void };
type SwarmApi = { mountGoldQrSwarm(canvas: HTMLCanvasElement, options: Record<string, unknown>): SwarmHandle };

let loading: Promise<SwarmApi> | null = null;

function loadSwarm(): Promise<SwarmApi> {
  const ready = (globalThis as { GoldQrSwarm?: SwarmApi }).GoldQrSwarm;
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<SwarmApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = swarmUrl;
    script.onload = () => {
      const api = (globalThis as { GoldQrSwarm?: SwarmApi }).GoldQrSwarm;
      if (api) resolve(api); else reject(new Error("swarm_missing"));
    };
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("swarm_failed"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** The animation only plays where it adds something and costs little: motion allowed and no business photo to place. */
export function swarmFits(style: QrStyle): boolean {
  if (style.logo === "business") return false;
  return !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

const ANGLES = { diagonal: Math.PI / 4, horizontal: 0, vertical: Math.PI / 2 } as const;

/** Plays the swarm on `canvas` at `size` CSS pixels and calls `onSettled` when the code has formed. Rejects when the
 * script cannot load; the caller then shows the static QR. */
export async function playSwarm(canvas: HTMLCanvasElement, value: string, size: number, style: QrStyle, paper: string,
  label: string, onSettled: () => void): Promise<SwarmHandle> {
  const api = await loadSwarm();
  const handle = api.mountGoldQrSwarm(canvas, {
    value, size, shown: false, paper, onSettled,
    showLogo: style.logo === "nextap",
    // The swarm's logo size is the logo's side as a share of the drawing; the static QR's steps are shares of its area.
    logoSize: Math.sqrt(QR_LOGO_SIZE_STEPS[style.logoSize - 1] ?? 0.09),
    gradient: { angle: ANGLES[style.direction], stops: [[0, style.colors[0]], [0.5, style.colors[1]], [1, style.colors[2]]] },
    labels: { label },
  });
  // The swarm sets its backing store to size x devicePixelRatio and then the width back to size; on a 3x phone that blurs.
  const dpr = Math.max(1, globalThis.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(size * dpr);
  canvas.style.width = canvas.style.height = `${size}px`;
  handle.update({ shown: true });
  return handle;
}
