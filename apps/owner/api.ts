// Owns owner endpoint paths, revision fences and typed transport; excludes identity issuance and Worker policy.
import { ApiRequestError, createApiClient } from "@/apps/shared/api-client";
import { isAccessOff, noteAccessList, noteRefusedSave } from "./access-off/store";
import { noteCounterLocked } from "./counter-mode";
import { isSignedOut, noteOwnerAnswer, noteOwnerEmail, noteOwnerSave, ownerSignIns } from "./session";
import { noteDeviceSignedIn } from "./sign-out/device-data";
import { hasOwnerErrorText, ownerErrorText } from "./error-text";
import { batchingFetch, requestTally } from "./api-batch";
import { SAVED_EVENT } from "./saved";
import { overLine } from "./unrung/line";

export class OwnerAccessError extends Error {
  /** `code` carries the Worker error code, such as `catalog_not_entitled`, when screens need to tell denials apart. */
  constructor(readonly status: 401 | 403, message: string, readonly code = "forbidden") {
    super(message);
    this.name = "OwnerAccessError";
  }
}

export class OwnerConflictError extends Error {
  /** Worker conflict code, such as `revision_conflict` or `slug_reserved`, for screen-specific copy. */
  constructor(readonly code = "conflict") {
    super(ownerErrorText(hasOwnerErrorText(code) ? code : "revision_conflict", ""));
    this.name = "OwnerConflictError";
  }
}

/** Fence headers and their starting values. The Worker sends real values on responses; until one arrives a value stays at its default. */
const FENCE_DEFAULTS = new Map<string, string>([
  ["x-owner-grant-revision", "1"],
  ["x-owner-service-revision", "1"],
  ["x-owner-assignment-revision", "1"],
  ["x-owner-module-revision", "1"],
  ["x-owner-page-grant-revision", "0"],
  // Scoped module fences for routes that authorize a second capability, such as catalog publish
  // also checking `page:publish` (see `authorizeOwnerRoute` fenceScope in the Worker owner routes).
  ["x-owner-page-publish-module-revision", "1"],
  ["x-owner-schedule-page-publish-module-revision", "1"],
  ["x-owner-wifi-form-module-revision", "1"],
  // schedules opened by the Offers switch, which belongs to the catalog module
  ["x-owner-offers-module-revision", "1"],
]);
const VALID_REVISION = /^(0|[1-9]\d*)$/;
/** Fence values per business, learned from that business's own responses, so one business never sends another's fences. */
const fencesByBusiness = new Map<string, Map<string, string>>();
/** Fences from responses that name no business (discovery, sent only when the owner has one business). Used when a business has none of its own. */
const sharedFences = new Map<string, string>();
/** A collaborator's page fence, keyed by business and page: two pages of one business can differ. */
const pageFences = new Map<string, string>();
const PAGE_FENCE = "x-owner-page-grant-revision";
/** Module revisions keyed by business and module id. */
const moduleRevisions = new Map<string, string>();

function moduleKey(businessId: string | undefined, moduleId: string): string {
  return `${businessId ?? ""}|${moduleId}`;
}

function pathOf(input: RequestInfo | URL): string {
  return new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://owner.local").pathname;
}

function businessIdOf(path: string): string | undefined {
  const match = /\/owner\/businesses\/([^/]+)/.exec(path);
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
}

function pageIdOf(path: string): string | undefined {
  const match = /\/owner\/businesses\/[^/]+\/pages\/([^/?]+)/.exec(path);
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
}

function pageKey(businessId: string | undefined, pageId: string): string {
  return `${businessId ?? ""}|${pageId}`;
}

function fenceValues(businessId: string | undefined, pageId?: string): Map<string, string> {
  const values = new Map(FENCE_DEFAULTS);
  sharedFences.forEach((value, name) => values.set(name, value));
  if (businessId !== undefined) fencesByBusiness.get(businessId)?.forEach((value, name) => values.set(name, value));
  const pageFence = pageId === undefined ? undefined : pageFences.get(pageKey(businessId, pageId));
  if (pageFence !== undefined) values.set(PAGE_FENCE, pageFence);
  return values;
}

/** Stores the fence and module values a response carries, under the business named in its path. */
function learnFences(input: RequestInfo | URL, response: Response) {
  const businessId = businessIdOf(pathOf(input));
  let target = sharedFences;
  if (businessId !== undefined) {
    target = fencesByBusiness.get(businessId) ?? new Map<string, string>();
    fencesByBusiness.set(businessId, target);
  }
  const pageId = pageIdOf(pathOf(input));
  for (const name of FENCE_DEFAULTS.keys()) {
    const value = response.headers.get(name);
    if (!value || !VALID_REVISION.test(value)) continue;
    if (name === PAGE_FENCE && pageId !== undefined) pageFences.set(pageKey(businessId, pageId), value);
    else target.set(name, value);
  }
  const businessGrant = response.headers.get("x-owner-business-grant-revision");
  if (businessId !== undefined && businessGrant && VALID_REVISION.test(businessGrant)) businessGrantRevisions.set(businessId, businessGrant);
  const moduleId = ownerModuleForPath(input);
  const moduleRevision = response.headers.get("x-owner-module-revision");
  if (moduleId && moduleRevision && VALID_REVISION.test(moduleRevision)) moduleRevisions.set(moduleKey(businessId, moduleId), moduleRevision);
}

// People and invitation changes are fenced on the business-wide grant revision, which the collaborator routes send back.
const businessGrantRevisions = new Map<string, string>();

/** The revision to send as x-expected-grant-revision for a people or invitation change in this business. */
export function expectedBusinessGrantRevision(businessId: string | undefined): string {
  return (businessId !== undefined ? businessGrantRevisions.get(businessId) : undefined) ?? currentRevision("x-owner-grant-revision", businessId);
}

/** Stores each business's grant and service fences from the discovery body, so an owner of several businesses sends current values. */
export function learnDiscoveryFences(businesses: ReadonlyArray<{ businessId: string; fences?: { grantRevision: number; serviceRevision: number; pageGrantRevisions?: Record<string, number> } }>) {
  for (const business of businesses) {
    if (!business.fences) continue;
    const target = fencesByBusiness.get(business.businessId) ?? new Map<string, string>();
    fencesByBusiness.set(business.businessId, target);
    target.set("x-owner-grant-revision", String(business.fences.grantRevision));
    target.set("x-owner-service-revision", String(business.fences.serviceRevision));
    for (const [pageId, value] of Object.entries(business.fences.pageGrantRevisions ?? {})) pageFences.set(pageKey(business.businessId, pageId), String(value));
  }
}

/** Sets the fence headers for one request from its business's stored values. */
function applyFences(headers: Headers, path: string) {
  const businessId = businessIdOf(path);
  fenceValues(businessId, pageIdOf(path)).forEach((value, name) => headers.set(name, value));
  const moduleId = ownerModuleForPath(path);
  if (moduleId) headers.set("x-owner-module-revision", moduleRevisions.get(moduleKey(businessId, moduleId)) ?? "1");
}

function ownerModuleForPath(input: RequestInfo | URL): string | undefined {
  const pathname = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://owner.local").pathname;
  if (/\/catalog(?:\/|$)/.test(pathname)) return "catalog";
  if (/\/(?:tracking)(?:\/|$)/.test(pathname)) return "analytics";
  if (/\/(?:leads|wifi-form)(?:\/|$)/.test(pathname)) return "wifi_leads";
  if (/\/schedules?(?:\/|$)/.test(pathname)) return "schedule";
  if (/\/pages\/[^/]+\/(?:draft|sections|section-order|publish|media|slug-change-requests|order-modes|wifi-network)(?:\/|$)/.test(pathname)) return "profile";
  return undefined;
}

// Error bodies are read from a clone so screens can show extra detail (for example missing profile fields) that the shared client drops.
let lastFailureBody: unknown = null;
const missingFieldsByError = new WeakMap<ApiRequestError, string[]>();

function missingFieldsFrom(body: unknown): string[] {
  const candidates = [body, (body as { error?: unknown })?.error];
  for (const value of candidates) {
    const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    const direct = Array.isArray(record.missing) ? record.missing : Array.isArray((record.details as { missing?: unknown } | undefined)?.missing) ? (record.details as { missing: unknown[] }).missing : null;
    if (direct) return direct.filter((item): item is string => typeof item === "string");
  }
  return [];
}

/** The Worker's error code for a refused ownerRequest (a 409 arrives as OwnerConflictError, a 401 or 403 as
 *  OwnerAccessError), or "offline" when the request itself failed. A refusal never reads as a lost connection. */
export function ownerRequestErrorCode(error: unknown): string {
  return error instanceof ApiRequestError || error instanceof OwnerConflictError || error instanceof OwnerAccessError ? error.code : "offline";
}

/** Fields the Worker reported as missing for the failed request, or an empty list. */
export function ownerErrorMissingFields(error: unknown): string[] {
  return error instanceof ApiRequestError ? missingFieldsByError.get(error) ?? [] : [];
}

// Quick reads and saves made in the same moment share one Worker request (api-batch.ts).
// An order tap goes over the open staff connection when there is one (unrung/line.ts).
const send = batchingFetch((input, init) => overLine(input, init, () => fetch(input, init)));
if (typeof window !== "undefined" && import.meta.env?.DEV) (window as unknown as { __nextapRequests?: typeof requestTally }).__nextapRequests = requestTally;

const api = createApiClient({
  fetcher: async (input, init) => {
    const method = init?.method ?? "GET", sentIn = ownerSignIns();
    // While signed out nothing is sent: what was typed must not leave by itself, nor on the session of someone who has
    // since signed in from another tab. Each request is answered as the Worker would answer it.
    if (isSignedOut()) {
      noteOwnerAnswer(401, { error: "unauthorized" }, sentIn, method);
      lastFailureBody = { error: "unauthorized" };
      return Response.json(lastFailureBody, { status: 401 });
    }
    if (method !== "GET") noteOwnerSave();
    const response = await send(input, init);
    lastFailureBody = response.ok ? null : await response.clone().json().catch(() => null);
    learnFences(input, response);
    noteCounterLocked(response.status);
    noteOwnerAnswer(response.status, lastFailureBody, sentIn, method);
    if (response.ok && !isSignedOut()) noteDeviceSignedIn();
    return response;
  },
});

export function ownerPath(
  businessId: string,
  pageId: string,
  suffix = "",
): string {
  return `/owner/businesses/${encodeURIComponent(businessId)}/pages/${encodeURIComponent(pageId)}${suffix}`;
}

// The discovery request in flight, if any. A page request for a business whose fences are not known yet waits for it, so
// the editor's first GET draft no longer goes out with the default fences, gets 403 stale_revision and retries (job 5 and 6
// test run, Dec 15). The workspace starts discovery in a layout effect, before any screen's own effects run.
let discoveryInFlight: Promise<unknown> | null = null;

/** Starts discovery for a screen that opens outside the workspace shell (the setup wizard), whose first requests would otherwise leave with the default fences,
 * get 403 stale_revision and retry. Does nothing once this business's fences are known; later requests for it wait for the answer (ownerRequest). */
export function primeOwnerFences(businessId: string): void {
  if (fencesByBusiness.get(businessId)?.has("x-owner-grant-revision")) return;
  void ownerRequest("/owner/discovery").catch(() => undefined);
}

export async function ownerRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  if (path === "/owner/discovery" && (init.method ?? "GET") === "GET" && init.body === undefined) {
    // Two screens asking at once share one request.
    if (!discoveryInFlight) discoveryInFlight = sendOwnerRequest<T>(path, init).finally(() => { discoveryInFlight = null; });
    return discoveryInFlight as Promise<T>;
  }
  const businessId = businessIdOf(path);
  if (discoveryInFlight && businessId !== undefined && !fencesByBusiness.get(businessId)?.has("x-owner-grant-revision")) {
    await discoveryInFlight.catch(() => undefined);
  }
  return sendOwnerRequest<T>(path, init);
}

async function sendOwnerRequest<T>(
  path: string,
  init: RequestInit,
): Promise<T> {
  let retried = false;
  const requestWithCurrentFences = () => {
    const headers = new Headers(init.headers);
    applyFences(headers, path);
    // A people or invitation change sends the grant revision it was based on; after a refresh, send the refreshed one.
    if (retried && headers.has("x-expected-grant-revision")) headers.set("x-expected-grant-revision", expectedBusinessGrantRevision(businessIdOf(path)));
    return api.request<T>(path, { ...init, headers });
  };
  try {
    let response: Awaited<ReturnType<typeof api.request<T>>>;
    try {
      response = await requestWithCurrentFences();
    } catch (error) {
      if (!(error instanceof ApiRequestError) || error.status !== 403 || error.code !== "stale_revision" || path === "/owner/discovery") throw error;
      const refreshed = await api.request<{ businesses?: unknown; email?: unknown }>("/owner/discovery");
      const businesses = "data" in refreshed ? refreshed.data?.businesses : undefined;
      if (Array.isArray(businesses)) learnDiscoveryFences(businesses as Parameters<typeof learnDiscoveryFences>[0]);
      if ("data" in refreshed) noteAccessList(refreshed.data?.email, businesses);
      retried = true;
      response = await requestWithCurrentFences();
    }
    if (!("data" in response)) throw new Error(response.message);
    if (path === "/owner/discovery") {
      noteOwnerEmail((response.data as { email?: unknown } | null)?.email);
      const businesses = (response.data as { businesses?: unknown } | null)?.businesses;
      if (Array.isArray(businesses)) learnDiscoveryFences(businesses as Parameters<typeof learnDiscoveryFences>[0]);
      noteAccessList((response.data as { email?: unknown } | null)?.email, businesses);
    }
    if ((init.method ?? "GET") !== "GET" && typeof window !== "undefined") window.dispatchEvent(new Event(SAVED_EVENT));
    return response.data;
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 403) {
      const businessId = businessIdOf(path), pageId = /\/pages\/([^/?]+)/.exec(path)?.[1];
      if (businessId && pageId && isAccessOff(businessId, decodeURIComponent(pageId))) {
        const saving = (init.method ?? "GET") !== "GET";
        if (saving) noteRefusedSave(businessId, decodeURIComponent(pageId));
        // One code, so no screen words it its own way. The bar already says why (access-off/cover.tsx): a refused save
        // only says what became of it.
        throw new OwnerAccessError(403, ownerErrorText(saving ? "access_off_save" : "access_off", ""), "access_off");
      }
      throw new OwnerAccessError(403, ownerErrorText(error.code === "stale_revision" || error.code === "feature_not_entitled" || error.code.startsWith("needs_publish_") ? error.code : "forbidden", ""), error.code);
    }
    if (error instanceof ApiRequestError && error.status === 401) {
      throw new OwnerAccessError(401, ownerErrorText("unauthorized", ""));
    }
    if (error instanceof ApiRequestError) missingFieldsByError.set(error, missingFieldsFrom(lastFailureBody));
    if (error instanceof ApiRequestError && error.status === 409) {
      throw new OwnerConflictError(error.code);
    }
    if (error instanceof ApiRequestError) {
      // Same code and status for screens that branch on them; only the words change from a code to a sentence.
      const plain = new ApiRequestError({ code: error.code, message: ownerErrorText(error.code, error.message), ...(error.requestId ? { requestId: error.requestId } : {}) }, error.status);
      const missing = missingFieldsByError.get(error);
      if (missing) missingFieldsByError.set(plain, missing);
      throw plain;
    }
    // The request never reached the Worker (no connection, or it dropped): plain words, not the browser's "Failed to
    // fetch" (job 7). Still not an ApiRequestError, so ownerRequestErrorCode keeps calling it "offline".
    if (error instanceof TypeError) throw new Error(ownerErrorText("offline", ""));
    throw error;
  }
}

export function ownerGet<T>(
  businessId: string,
  pageId: string,
  suffix: string,
): Promise<T> {
  return ownerRequest<T>(ownerPath(businessId, pageId, suffix));
}

export function ownerPut<T>(
  businessId: string,
  pageId: string,
  suffix: string,
  value: unknown,
  init: { keepalive?: boolean } = {},
): Promise<T> {
  // `keepalive` lets a save started as the page is hidden or closed finish (auto-save; the body must stay under 64 KB, see autosave.ts).
  return ownerRequest<T>(ownerPath(businessId, pageId, suffix), {
    method: "PUT",
    body: JSON.stringify(value),
    ...(init.keepalive ? { keepalive: true } : {}),
  });
}

export function ownerPost<T>(
  businessId: string,
  pageId: string,
  suffix: string,
  value: unknown,
): Promise<T> {
  return ownerRequest<T>(ownerPath(businessId, pageId, suffix), {
    method: "POST",
    body: JSON.stringify(value),
  });
}

export function ownerBusinessPath(businessId: string, suffix = ""): string {
  return `/owner/businesses/${encodeURIComponent(businessId)}${suffix}`;
}

export async function ownerBusinessRequest<T>(
  businessId: string,
  suffix: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("x-expected-grant-revision", expectedBusinessGrantRevision(businessId));
  if (
    init.method === "POST" ||
    init.method === "PUT" ||
    init.method === "DELETE"
  )
    headers.set("idempotency-key", crypto.randomUUID());
  return ownerRequest<T>(ownerBusinessPath(businessId, suffix), {
    ...init,
    headers,
  });
}

/** The brand fields returned with /profile-palettes, including the owner's one time template decision. */
export interface OwnerBusinessBrand {
  paletteId: string;
  revision: number;
  siteTemplateId: string | null;
  ownerTemplateChosenAt: string | null;
}

export interface OwnerProfilePalettes {
  palettes: Array<{ id: string; nameEn: string; nameAr: string; primaryColor: string; secondaryColor: string; status: "active" | "archived" }>;
  brand: OwnerBusinessBrand;
  canChoose?: boolean;
  canChooseTemplate: boolean;
}

export function chooseOwnerTemplate(businessId: string, siteTemplateId: string, expectedRevision: number) {
  return ownerBusinessRequest<OwnerBusinessBrand>(businessId, "/site-template", {
    method: "PUT",
    body: JSON.stringify({ expectedRevision, siteTemplateId }),
  });
}

export async function ownerRaw(
  businessId: string,
  pageId: string,
  suffix: string,
): Promise<Blob> {
  const headers = new Headers();
  const path = ownerPath(businessId, pageId, suffix);
  applyFences(headers, path);
  const response = await fetch(path, {
    headers,
    credentials: "same-origin",
  });
  learnFences(path, response);
  if (!response.ok)
    throw new Error(
      response.status === 403
        ? "Export is outside your current grant."
        : `Export unavailable (${response.status}).`,
    );
  return response.blob();
}

/** Current fence value for one business (or the shared value when the business has none yet). */
export function currentRevision(name: string, businessId?: string, pageId?: string): string {
  return fenceValues(businessId, pageId).get(name) ?? "1";
}
