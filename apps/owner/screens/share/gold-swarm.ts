// Owns playing the Wi-Fi QR's gold "swarm" animation for a profile QR on the owner's own phone. The script is the same file
// the customer page uses (workers/.../vendor/gold-qr-swarm.js); Vite emits it as its own hashed file, so it is fetched only
// when the Share screen asks for it and never joins the owner app's first load or the phone's precache. The settled
// animation stays on screen as the code (like the Wi-Fi QR on the customer page); its logo is sized to the logo the static
// QR placed and checked for reading (branded-qr.ts), so it covers no more of the code. Excludes the static QR used for
// printing, downloads and sharing.
import swarmUrl from "@/workers/phase1-foundation/public/profile-assets/site/assets/vendor/gold-qr-swarm.js?url";
import type { QrSymbol } from "@/apps/shared/qr/branded-qr";
import type { QrStyle } from "@/workers/phase1-foundation/src/domain/qr-style";
import { N_LOGO } from "@/apps/shared/qr/n-logo";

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

/** Two dots of margin each side of the code, as the swarm draws it. */
const SWARM_MARGIN = 2;

/**
 * The animation only plays where it adds something, costs little and settles to a code as safe as the printed one: motion
 * allowed, no business photo to place, a plain ASCII link (the swarm encodes UTF-8 itself), and the static QR at the
 * smallest version, which is the one the swarm draws, so its logo covers the same checked area.
 */
export function swarmFits(style: QrStyle, value: string, symbol: QrSymbol, smallestVersion: number): boolean {
  if (style.logo === "business" || !/^[\x20-\x7e]+$/.test(value) || symbol.version !== smallestVersion) return false;
  return !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The swarm's logo width as a share of the canvas: a hair under the static QR's logo artwork in whole modules, at the
 * swarm's own module size. The swarm hides the dots under that box, so it never clears more than the checked pad.
 */
export function swarmLogoShare(symbol: QrSymbol, size: number): number {
  if (!symbol.logo) return 0;
  const cell = Math.max(2, Math.floor(size / (symbol.n + SWARM_MARGIN * 2)));
  const modules = symbol.logo.circle ? symbol.logo.size * N_LOGO.width / Math.hypot(N_LOGO.width, N_LOGO.height) : symbol.logo.size;
  return Math.max(0, modules * cell - 2) / size;
}

const ANGLES = { diagonal: Math.PI / 4, horizontal: 0, vertical: Math.PI / 2 } as const;

/** Plays the swarm on `canvas` at `size` CSS pixels and calls `onSettled` when the code has formed; the code then stays.
 * Rejects when the script cannot load; the caller then shows the static QR. */
export async function playSwarm(canvas: HTMLCanvasElement, value: string, size: number, style: QrStyle, symbol: QrSymbol,
  paper: string, label: string, onSettled: () => void): Promise<SwarmHandle> {
  const api = await loadSwarm();
  const logoSize = style.logo === "nextap" ? swarmLogoShare(symbol, size) : 0;
  const handle = api.mountGoldQrSwarm(canvas, {
    value, size, shown: false, paper, onSettled,
    showLogo: logoSize > 0,
    logoSize,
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
