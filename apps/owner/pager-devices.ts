// Owns owner-side Web Push device management; excludes UI and push delivery policy.
import { ownerGet, ownerPost, ownerPath, ownerRequest } from "@/apps/owner/api";

export type PagerSupport = "ok" | "unsupported" | "ios-needs-home-screen" | "denied";

type PagerDevice = { id: string; createdAt: string; thisDevice: boolean };
type PagerListResponse = { subscriptions: Array<{ id: string; createdAt: string }>; vapidPublicKey: string | null };
const storageKey = (pageId: string) => `nextap.pager.deviceId.${pageId}`;

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function pagerSupport(): PagerSupport {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "unsupported";
  if (!("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (isIos() && !("standalone" in navigator && (navigator as Navigator & { standalone?: boolean }).standalone)) return "ios-needs-home-screen";
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported";
  return "ok";
}

export function decodeApplicationServerKey(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const bytes = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  const result = new Uint8Array(new ArrayBuffer(bytes.length));
  for (let index = 0; index < bytes.length; index++) result[index] = bytes.charCodeAt(index);
  return result;
}

async function withPagerApiErrors<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    const status = error && typeof error === "object" ? (error as { status?: unknown }).status : undefined;
    if (status === 404 || status === 409) throw new Error("This business has branches, so the pager runs on each branch page. Open a branch to connect devices.");
    if (status === 403) throw new Error("You need edit access to this page.");
    throw error;
  }
}

/** pushManager.subscribe fails with "no active Service Worker" until the worker installed by register() has activated, which is
 * always the case on a device's first connect. Resolves once the registration has an active worker. */
async function activeRegistration(registration: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  if (registration.active) return registration;
  const worker = registration.installing ?? registration.waiting;
  if (!worker) return registration;
  await new Promise<void>((resolve, reject) => {
    const check = () => {
      if (worker.state === "activated") { worker.removeEventListener("statechange", check); resolve(); }
      else if (worker.state === "redundant") { worker.removeEventListener("statechange", check); reject(new Error("The pager service worker could not start. Reload the page and try again.")); }
    };
    worker.addEventListener("statechange", check);
    check();
  });
  return registration;
}

function endpointFor(pageId: string): string | null {
  const id = localStorage.getItem(storageKey(pageId));
  return id ? id : null;
}

export async function listPagerDevices(businessId: string, pageId: string): Promise<{ vapidPublicKey: string; devices: PagerDevice[] }> {
  const result = await withPagerApiErrors(() => ownerGet<PagerListResponse>(businessId, pageId, "/pager/subscriptions"));
  const localId = endpointFor(pageId);
  return { vapidPublicKey: result.vapidPublicKey ?? "", devices: result.subscriptions.map((device) => ({ ...device, thisDevice: device.id === localId })) };
}

export async function connectThisDevice(businessId: string, pageId: string): Promise<{ id: string }> {
  if (pagerSupport() === "denied") throw new Error("Notification permission is denied.");
  if (pagerSupport() !== "ok") throw new Error("Web Push is unavailable in this browser.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notification permission was not granted.");
  const listed = await withPagerApiErrors(() => ownerGet<PagerListResponse>(businessId, pageId, "/pager/subscriptions"));
  if (!listed.vapidPublicKey) throw new Error("Web Push is not configured.");
  const registration = await activeRegistration(await navigator.serviceWorker.register("/pager-sw.js", { scope: "/owner/" }));
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeApplicationServerKey(listed.vapidPublicKey) });
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error("The browser returned an incomplete push subscription.");
  const result = await withPagerApiErrors(() => ownerPost<{ id: string }>(businessId, pageId, "/pager/subscriptions", { endpoint: json.endpoint, keys: json.keys }));
  localStorage.setItem(storageKey(pageId), result.id);
  return result;
}

export async function removePagerDevice(businessId: string, pageId: string, id: string): Promise<void> {
  const localId = localStorage.getItem(storageKey(pageId));
  await withPagerApiErrors(() => ownerRequest<void>(ownerPath(businessId, pageId, `/pager/subscriptions/${encodeURIComponent(id)}`), { method: "DELETE" }));
  if (localId === id) {
    const registration = await navigator.serviceWorker.getRegistration("/owner/");
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe();
    localStorage.removeItem(storageKey(pageId));
  }
}

export async function testRing(businessId: string, pageId: string): Promise<{ delivered: number }> {
  const result = await withPagerApiErrors(() => ownerPost<{ accepted?: boolean }>(businessId, pageId, "/pager/test-ring", {}));
  return { delivered: result.accepted ? 1 : 0 };
}
