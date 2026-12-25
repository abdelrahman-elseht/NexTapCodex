// Owns owner-side Web Push device management; excludes UI and push delivery policy.
import { ownerGet, ownerPost, ownerPath, ownerRequest } from "@/apps/owner/api";

export type PagerSupport = "ok" | "unsupported" | "ios-needs-home-screen" | "denied";

// `tables` is the phone's waiter section ("1-5,8"); null means it rings for every table.
// `quiet` is a phone the Worker never rings: below tier 4 only one phone rings (domain/pager-push.ts phonesForTier).
export type PagerDevice = { id: string; createdAt: string; label: string | null; tables: string | null; thisDevice: boolean; quiet?: boolean };
type PagerListResponse = { subscriptions: Array<Omit<PagerDevice, "thisDevice">>; tableCount: number | null; counterRingRemote?: boolean; vapidPublicKey: string | null };
const storageKey = (pageId: string) => `nextap.pager.deviceId.${pageId}`;

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function pagerSupport(): PagerSupport {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "unsupported";
  // iPhone Safari offers notifications only to a site added to the Home Screen, so a Safari tab has no Notification at all;
  // check that first, or the owner is told to switch browsers instead of adding the app.
  if (isIos() && !("standalone" in navigator && (navigator as Navigator & { standalone?: boolean }).standalone)) return "ios-needs-home-screen";
  if (!("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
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

/** An error with a code, so the screen can say it in the owner's language (screens/pager-devices.tsx errorText). */
const pagerError = (code: string, message: string) => Object.assign(new Error(message), { code });

async function withPagerApiErrors<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    const status = error && typeof error === "object" ? (error as { status?: unknown }).status : undefined;
    if (status === 404 || status === 409) throw pagerError("pager_branch_pages", "This business has branches, so the pager runs on each branch page. Open a branch to connect devices.");
    if (status === 403) throw pagerError("pager_edit_access", "You need edit access to this page.");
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
      else if (worker.state === "redundant") { worker.removeEventListener("statechange", check); reject(pagerError("pager_worker_failed", "The pager service worker could not start. Reload the page and try again.")); }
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

export async function listPagerDevices(businessId: string, pageId: string): Promise<{ vapidPublicKey: string; tableCount: number | null; counterRingRemote: boolean; devices: PagerDevice[]; lost: boolean }> {
  const result = await withPagerApiErrors(() => ownerGet<PagerListResponse>(businessId, pageId, "/pager/subscriptions"));
  const localId = endpointFor(pageId);
  return { vapidPublicKey: result.vapidPublicKey ?? "", tableCount: result.tableCount ?? null, counterRingRemote: result.counterRingRemote !== false,
    devices: result.subscriptions.map((device) => ({ ...device, label: device.label ?? null, tables: device.tables ?? null, thisDevice: device.id === localId })),
    // this phone was connected and the server no longer has it: removed from another phone, or the push service gave it up
    lost: localId !== null && !result.subscriptions.some((device) => device.id === localId) };
}

/** Sets how many tables the page has (guests can order for 1 to this number); null removes the limit. */
export async function saveTableCount(businessId: string, pageId: string, tableCount: number | null): Promise<{ clipped: number }> {
  return withPagerApiErrors(() => ownerRequest<{ clipped: number }>(ownerPath(businessId, pageId, "/pager/settings"),
    { method: "PUT", body: JSON.stringify({ tableCount }), headers: { "content-type": "application/json" } }));
}

/** Counter mode on this page rings for delivery and pickup orders too (true) or only for table orders (false). */
export async function saveCounterRingRemote(businessId: string, pageId: string, ringRemote: boolean): Promise<void> {
  await withPagerApiErrors(() => ownerRequest<{ counterRingRemote: boolean }>(ownerPath(businessId, pageId, "/pager/counter-settings"),
    { method: "PUT", body: JSON.stringify({ ringRemote }), headers: { "content-type": "application/json" } }));
}

/** Names a phone and sets the tables it rings for; tables null means every table. */
export async function savePagerDevice(businessId: string, pageId: string, id: string, value: { label: string | null; tables?: string | null }): Promise<void> {
  await withPagerApiErrors(() => ownerRequest<unknown>(ownerPath(businessId, pageId, `/pager/subscriptions/${encodeURIComponent(id)}`),
    { method: "PATCH", body: JSON.stringify(value), headers: { "content-type": "application/json" } }));
}

/** This phone's push subscription for the pager (the service worker and its keys); asks nothing of the server. */
export async function subscribeThisPhone(vapidPublicKey: string): Promise<{ endpoint: string; keys: { p256dh: string; auth: string } }> {
  const registration = await activeRegistration(await navigator.serviceWorker.register("/pager-sw.js", { scope: "/owner/" }));
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeApplicationServerKey(vapidPublicKey) });
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw pagerError("pager_subscription_incomplete", "The browser returned an incomplete push subscription.");
  return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } };
}

/** Whether this browser still holds its push subscription; asks nothing of the server. False means it will not ring. */
export async function thisPhoneHasPush(): Promise<boolean> {
  try {
    const registration = await navigator.serviceWorker.getRegistration("/owner/");
    return Boolean(await registration?.pushManager.getSubscription());
  } catch {
    return true;
  }
}

export async function connectThisDevice(businessId: string, pageId: string): Promise<{ id: string }> {
  if (pagerSupport() === "denied") throw pagerError("pager_permission_denied", "Notification permission is denied.");
  if (pagerSupport() !== "ok") throw pagerError("pager_push_unavailable", "Web Push is unavailable in this browser.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw pagerError("pager_permission_denied", "Notification permission was not granted.");
  const listed = await withPagerApiErrors(() => ownerGet<PagerListResponse>(businessId, pageId, "/pager/subscriptions"));
  if (!listed.vapidPublicKey) throw Object.assign(new Error("Web Push is not configured."), { code: "pager_not_configured" });
  const json = await subscribeThisPhone(listed.vapidPublicKey);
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
  try {
    const result = await withPagerApiErrors(() => ownerPost<{ accepted?: boolean }>(businessId, pageId, "/pager/test-ring", {}));
    return { delivered: result.accepted ? 1 : 0 };
  } catch (error) {
    if (pagerErrorCode(error) === "no_devices") return { delivered: 0 };
    throw error;
  }
}

/** The Worker's error code (such as `pager_not_configured` or `ring_failed`), so the screen can show readable copy. */
export function pagerErrorCode(error: unknown): string | undefined {
  const code = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : undefined;
}
