/** Staff API boundary. It describes supported Worker endpoints and leaves authorization to the server. */
import { ApiRequestError, createApiClient, type ApiError, type ApiResult } from "@/apps/shared";
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import type { PageRefreshView } from "@/workers/phase1-foundation/src/domain/page-refresh-run";
import type { QrStyle } from "@/workers/phase1-foundation/src/domain/qr-style";
import type { TapDay, TapNameOptions } from "./analytics-export";

const api = createApiClient({ fetcher: (...args) => globalThis.fetch(...args) });
const businessPath = (businessId: string) => `/admin/businesses/${encodeURIComponent(businessId)}`;
const pagePath = (businessId: string, pageId: string) => `${businessPath(businessId)}/pages/${encodeURIComponent(pageId)}`;
const invalidDirectoryResponse = () => new ApiRequestError({ code: "invalid_response", message: "The staff service returned an invalid business directory response. Retry, and contact support if the problem continues." }, 502);
function unwrap<T>(result: ApiResult<T>) {
  if ("data" in result) return result;
  throw new ApiRequestError(result as ApiError, 0);
}
const requestOptions = (signal?: AbortSignal) => signal ? { signal } : {};

export interface StaffBusiness {
  businessId: string;
  name: string;
  status?: string;
  branchCount?: number;
  ownerEmail?: string | null;
  templateId?: string;
  updatedAt?: string;
}

export type StaffMe = { role: StaffAccessRecord["role"]; capabilities: string[]; addressRequests: boolean };
export type StaffAccessRecord = { subject: string; role: "administrator" | "publisher" | "editor" | "inventory" | "auditor"; active: number; updatedAt: string; capabilities: string[] };

export interface StaffBranch {
  pageId: string;
  title: string;
  slug: string;
  pageKind: string;
  timezone?: string;
  draftRevision?: number;
  revision?: number;
  archivedAt?: string | null;
}

export interface StaffPage {
  id: string;
  businessId: string;
  parentPageId: string | null;
  pageKind: string;
  title: string;
  slug: string;
  language: "en" | "ar";
  templateId: string;
  draftRevision: number;
  publicationVersion: number;
  availabilityState: string;
  catalogEnabled: boolean;
  cartEnabled: boolean;
  businessTypePresetId?: string;
  quickActionsPerRow?: number | null;
}

export interface StaffOverview {
  business: { businessId: string; name: string; status: string; planTier: string | null; planPro?: number; revision: number; updatedAt: string };
  pages: Array<{ pageId: string; parentPageId: string | null; pageKind: string; title: string; slug: string; templateId: string; availabilityState: string; draftRevision: number; revision: number; archivedAt: string | null; publicationVersion: number; updatedAt: string; activeScheduleCount: number; publishedPublicationId: string | null; hasUnpublishedChanges: boolean; timezone?: string }>;
  recentActivity: Array<{ id: string; actorId: string; operation: string; entityType: string; entityId: string; outcome: string; createdAt: string }>;
  cardsByState: Array<{ state: string; count: number }>;
}

/** A run that brings an update to every live page (domain/page-refresh-run.ts). */
export type StaffPageRefresh = PageRefreshView;
export type StaffPageRefreshRun = NonNullable<PageRefreshView["run"]>;

/** A business's profile QR look and every page's canonical /b/ address, for the staff style editor and downloads. */
export interface StaffQrShare {
  businessName: string;
  style: QrStyle;
  revision: number;
  logoFile: string | null;
  pages: Array<{ pageId: string; pageKind: string; title: string; slug: string; url: string | null; live: boolean }>;
}

export interface StaffBrandSettings {
  businessId: string;
  revision: number;
  paletteId: string;
  logoAssetId: string | null;
  coverAssetId: string | null;
  updatedAt: string;
  siteTemplateId: string | null;
  ownerTemplateChosenAt: string | null;
}

export interface StaffPalette {
  id: string; nameEn: string; nameAr: string; primaryColor: string; secondaryColor: string;
  status: "active" | "archived"; revision: number; updatedAt: string;
}

export interface StaffBusinessTypePreset {
  id: string;
  vocabulary: { catalog: { en: string; ar: string }; item: { en: string; ar: string }; cart: { en: string; ar: string } };
  sections: { profile: boolean; catalog: boolean; cart: boolean };
  fulfilmentModes: Array<"dine_in" | "pickup" | "delivery">;
  fieldSuggestions: Array<{ fieldKey: string; label: { en: string; ar: string } }>;
  /** The tier a new business of this type starts on in the create form (tier 1 with no catalog and no cart). */
  suggestedPlanTier?: "T1" | "T2" | "T3";
}

export interface StaffPlanTier {
  tier: number | null;
  pro: boolean;
  revision: number;
  imageUsage: number;
  imageLimit: number | null;
  entitlements: { catalog: boolean; cart: boolean; maxPageImages: number | null } | null;
  /** On a tier with menu times: the sections served only at set times, which a move below tier 3 makes all day. */
  timedSections?: Array<{ page: string; title: { en?: string; ar?: string } }>;
  /** After a change: each live page republished for the new tier, or the error that kept its old version. */
  republished?: Array<{ pageId: string; republished: boolean; error?: string }>;
}

export interface StaffCard {
  cardId: string;
  serial: string;
  state: "inactive" | "active" | "disabled" | "retired";
  assignedPageId: string | null;
  assignedPageTitle?: string | null;
  revision: number;
  batchId: string;
  batchCode: string;
  createdAt: string;
}

export interface StaffManufacturingBatch {
  batchId: string;
  batchCode: string;
  quantity: number;
  createdBy: string;
  createdAt: string;
  stateCounts: { inactive: number; active: number; disabled: number; retired: number };
}

export interface StaffMediaAsset {
  id: string; contentType: string; byteLength: number; sha256: string; width: number | null; height: number | null;
  createdAt: string; referencesCount: number;
}

export interface StaffBusinessMediaAsset extends StaffMediaAsset {
  pageId: string; pageTitle: string; pageSlug: string; pageKind: string; mediaRole: "original" | "draft";
}

export interface StaffSchedule {
  id: string; pageId: string; kind: "weekly_hours" | "availability_override" | "announcement" | "offer";
  revision: number; generation: number; state: "draft" | "scheduled" | "active" | "cancelled" | "completed";
  timezone: string; allDay: boolean; localStart: string | null; localEnd: string | null;
  selectedUtcOffset: string | null; startsAtUtc: string | null; endsAtUtc: string | null; draft: unknown; published: unknown | null;
  createdAt: string; updatedAt: string; cancelledAt: string | null;
}

/** One page's tap report (domain/taps.ts pageTapReport): the plan decides whether there are numbers. */
export type StaffTapReport = { timeZone: string } & ({ status: "not_in_plan"; requiredTier: number; requiredPro?: true }
  | { status: "available"; countedThrough: string | null; days: TapDay[] });

/** One owner URL request as the staff list shows it; page fields are null when the page is gone. */
export interface StaffSlugRequest { id: string; pageId: string; proposedSlug: string; reason: string; status: string; decisionReason: string | null; createdAt: string; decidedAt: string | null; pageTitle: string | null; currentSlug: string | null; pageRevision: number | null; pageLive: number | null }

export const staffApi = {
  /** The signed-in staff member's role, for greying what it may not do (staff-rights.tsx). */
  me(signal?: AbortSignal) {
    return api.get<StaffMe>("/admin/me", requestOptions(signal)).then(unwrap);
  },
  staffAccess(signal?: AbortSignal) {
    return api.get<{ staff: StaffAccessRecord[]; viewer?: string }>("/admin/staff-access", requestOptions(signal)).then(unwrap);
  },
  updateStaffAccess(subject: string, input: { role: StaffAccessRecord["role"]; active: boolean; expectedRole: StaffAccessRecord["role"]; expectedActive: boolean; expectedUpdatedAt: string; reason: string }) {
    return api.request(`/admin/staff-access/${encodeURIComponent(subject)}`, { method: "PUT", body: JSON.stringify(input) }).then(unwrap);
  },
  listBusinesses(search: string, signal?: AbortSignal, showArchived = false) {
    const query = new URLSearchParams({ search, limit: "100", showArchived: String(showArchived) });
    return api.get<{ businesses: StaffBusiness[] }>(`/admin/businesses?${query}`, requestOptions(signal)).then((result) => {
      const response = unwrap(result);
      const data = response.data;
      if (!Array.isArray(data?.businesses) || !data.businesses.every((business) =>
        typeof business?.businessId === "string" && typeof business.name === "string")) {
        throw invalidDirectoryResponse();
      }
      return response;
    });
  },
  overview(businessId: string, signal?: AbortSignal, showArchived = false) {
    return api.get<StaffOverview>(`${businessPath(businessId)}/overview?showArchived=${showArchived}`, requestOptions(signal)).then(unwrap);
  },
  branches(businessId: string, signal?: AbortSignal, showArchived = false) {
    return api.get<{ branches: StaffBranch[] }>(`${businessPath(businessId)}/branches?showArchived=${showArchived}`, requestOptions(signal)).then(unwrap);
  },
  updateBusiness(businessId: string, input: { name: string; expectedRevision: number; reason: string }) {
    return api.request(`${businessPath(businessId)}`, { method: "PUT", body: JSON.stringify(input) }).then(unwrap);
  },
  setBusinessArchived(businessId: string, action: "archive" | "restore", input: { expectedRevision: number; reason: string }) {
    return api.post(`${businessPath(businessId)}/${action}`, input).then(unwrap);
  },
  setPageArchived(businessId: string, pageId: string, action: "archive" | "restore", input: { expectedRevision: number; reason: string }) {
    return api.post(`${pagePath(businessId, pageId)}/${action}`, input).then(unwrap);
  },
  brand(businessId: string, signal?: AbortSignal) {
    return api.get<StaffBrandSettings>(`${businessPath(businessId)}/brand`, requestOptions(signal)).then(unwrap);
  },
  saveBrand(businessId: string, input: { expectedRevision: number; paletteId: string; logoAssetId: string | null; coverAssetId: string | null; siteTemplateId?: string | null }) {
    return api.request<StaffBrandSettings>(`${businessPath(businessId)}/brand`, { method: "PUT", body: JSON.stringify(input) }).then(unwrap);
  },
  qr(businessId: string, signal?: AbortSignal) {
    return api.get<StaffQrShare>(`${businessPath(businessId)}/qr`, requestOptions(signal)).then(unwrap);
  },
  saveQrStyle(businessId: string, input: { expectedRevision: number; qrStyle: QrStyle | null }) {
    return api.request<{ style: QrStyle; revision: number }>(`${businessPath(businessId)}/qr-style`, { method: "PUT", body: JSON.stringify(input) }).then(unwrap);
  },
  /** The brand logo's bytes for the QR preview and downloads; null when the business has none. */
  brandLogo(businessId: string) {
    return fetch(`${businessPath(businessId)}/brand/logo`, { credentials: "same-origin" }).then((response) => (response.ok ? response.blob() : null));
  },
  palettes(signal?: AbortSignal) {
    return api.get<{ palettes: StaffPalette[] }>("/admin/profile-palettes", requestOptions(signal)).then(unwrap);
  },
  createPalette(input: { nameEn: string; nameAr: string; primaryColor: string; secondaryColor: string }) {
    return api.post<typeof input, StaffPalette>("/admin/profile-palettes", input).then(unwrap);
  },
  updatePalette(id: string, input: { expectedRevision: number; nameEn: string; nameAr: string; primaryColor: string; secondaryColor: string }) {
    return api.request<StaffPalette>(`/admin/profile-palettes/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) }).then(unwrap);
  },
  clonePalette(id: string, input: { nameEn: string; nameAr: string }) {
    return api.post<typeof input, StaffPalette>(`/admin/profile-palettes/${encodeURIComponent(id)}/clone`, input).then(unwrap);
  },
  archivePalette(id: string, expectedRevision: number) {
    return api.post<{ expectedRevision: number }, StaffPalette>(`/admin/profile-palettes/${encodeURIComponent(id)}/archive`, { expectedRevision }).then(unwrap);
  },
  businessTypePresets(signal?: AbortSignal) {
    return api.get<{ presets: StaffBusinessTypePreset[] }>("/admin/business-type-presets", requestOptions(signal)).then(unwrap);
  },
  assignBusinessTypePreset(businessId: string, pageId: string, input: { presetId: string; expectedRevision: number }) {
    return api.request(`${pagePath(businessId, pageId)}/business-type-preset`, { method: "PUT", body: JSON.stringify(input) }).then(unwrap);
  },
  saveQuickActions(businessId: string, pageId: string, input: { quickActionsPerRow: number; expectedRevision: number }) {
    return api.request(`${pagePath(businessId, pageId)}/quick-actions`, { method: "PUT", body: JSON.stringify(input) }).then(unwrap);
  },
  vodafoneCash(businessId: string, pageId: string, signal?: AbortSignal) {
    return api.get<{ draftRevision: number; enabled: boolean; number: string }>(`${pagePath(businessId, pageId)}/vodafone-cash`, requestOptions(signal)).then(unwrap);
  },
  saveVodafoneCash(businessId: string, pageId: string, input: { expectedRevision: number; number: string }) {
    return api.request<{ draftRevision: number; number: string }>(`${pagePath(businessId, pageId)}/vodafone-cash`, { method: "PUT", body: JSON.stringify(input) }).then(unwrap);
  },
  orderCharges(businessId: string, pageId: string, signal?: AbortSignal) {
    return api.get<{ draftRevision: number; orderCharges: OrderCharges }>(`${pagePath(businessId, pageId)}/order-charges`, requestOptions(signal)).then(unwrap);
  },
  saveOrderCharges(businessId: string, pageId: string, input: { expectedRevision: number; orderCharges: OrderCharges }) {
    return api.request<{ draftRevision: number }>(`${pagePath(businessId, pageId)}/order-charges`, { method: "PUT", body: JSON.stringify(input) }).then(unwrap);
  },
  planTier(businessId: string, signal?: AbortSignal) {
    return api.get<StaffPlanTier>(`${businessPath(businessId)}/plan-tier`, requestOptions(signal)).then(unwrap);
  },
  savePlanTier(businessId: string, input: { tier: number; pro: boolean; reason: string; expectedRevision: number }) {
    return api.request<StaffPlanTier>(`${businessPath(businessId)}/plan-tier`, { method: "PUT", body: JSON.stringify(input) }).then(unwrap);
  },
  saveBranchTimezone(businessId: string, pageId: string, input: { expectedRevision: number; timezone: string }) {
    return api.request<{ pageId: string; timezone: string }>(`${pagePath(businessId, pageId)}/timezone`, { method: "PUT", body: JSON.stringify(input) }).then(unwrap);
  },
  setPageAvailability(businessId: string, pageId: string, input: { state: "available" | "unavailable" | "takedown"; reason: string; operationId: string; idempotencyKey: string }) {
    return api.request(`${pagePath(businessId, pageId)}/availability`, { method: "POST", body: JSON.stringify(input) }).then(unwrap);
  },
  audit(businessId: string, search: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ search, limit: "100" });
    return api.get<{ events: Record<string, unknown>[] }>(`${businessPath(businessId)}/audit?${query}`, requestOptions(signal)).then(unwrap);
  },
  recovery(businessId: string, signal?: AbortSignal) {
    return api.get<Record<string, unknown>>(`${businessPath(businessId)}/recovery`, requestOptions(signal)).then(unwrap);
  },
  tapReport(businessId: string, pageId: string, fromUtcDay: string, throughUtcDay: string, signal?: AbortSignal): Promise<StaffTapReport> {
    const query = new URLSearchParams({ fromUtcDay, throughUtcDay });
    return api.get<StaffTapReport>(`${pagePath(businessId, pageId)}/tracking/report?${query}`, requestOptions(signal)).then(unwrap).then((response) => response.data);
  },
  /** The names of the page's counted buttons and menu items. */
  trackingOptions(businessId: string, pageId: string, signal?: AbortSignal): Promise<TapNameOptions> {
    return api.get<TapNameOptions>(`${pagePath(businessId, pageId)}/tracking`, requestOptions(signal)).then(unwrap).then((response) => response.data);
  },
  schedules(businessId: string, pageId: string, signal?: AbortSignal) {
    return api.get<StaffSchedule[]>(`${pagePath(businessId, pageId)}/schedules`, requestOptions(signal)).then(unwrap);
  },
  catalogProducts(businessId: string, pageId: string, signal?: AbortSignal): Promise<Array<{ id: string; title: { en?: string; ar?: string } }>> {
    return api.get<{ products: Array<{ id: string; title: { en?: string; ar?: string } }> }>(`${pagePath(businessId, pageId)}/catalog`, requestOptions(signal)).then(unwrap).then((response) => response.data.products);
  },
  saveSchedule(businessId: string, pageId: string, scheduleId: string, input: { kind: "weekly_hours" | "availability_override" | "announcement" | "offer"; expectedRevision: number; expectedGeneration: number; timezone: string; allDay: boolean; draft: unknown; idempotencyKey: string }) {
    const { localStart, localEnd, selectedUtcOffset, startsAtUtc, endsAtUtc, ...rest } = input as typeof input & { localStart?: string | null; localEnd?: string | null; selectedUtcOffset?: string | null; startsAtUtc?: string | null; endsAtUtc?: string | null };
    return api.request(`${pagePath(businessId, pageId)}/schedules/${encodeURIComponent(scheduleId)}`, { method: "PUT", body: JSON.stringify({ ...rest, ...(localStart !== undefined ? { localStart } : {}), ...(localEnd !== undefined ? { localEnd } : {}), ...(selectedUtcOffset !== undefined ? { selectedUtcOffset } : {}), ...(startsAtUtc !== undefined ? { startsAtUtc } : {}), ...(endsAtUtc !== undefined ? { endsAtUtc } : {}) }) }).then(unwrap);
  },
  publishSchedule(businessId: string, pageId: string, scheduleId: string, input: { expectedRevision: number; expectedGeneration: number; operationId: string; idempotencyKey: string }) {
    return api.post(`${pagePath(businessId, pageId)}/schedules/${encodeURIComponent(scheduleId)}/publish`, input).then(unwrap);
  },
  cancelSchedule(businessId: string, pageId: string, scheduleId: string, input: { expectedRevision: number; expectedGeneration: number; idempotencyKey: string }) {
    return api.post(`${pagePath(businessId, pageId)}/schedules/${encodeURIComponent(scheduleId)}/cancel`, input).then(unwrap);
  },
  createManufacturingBatch(businessId: string, quantity: number, idempotencyKey: string) {
    return api.post<{ quantity: number; idempotencyKey: string }, { batchId: string; batchCode: string; quantity: number; replayed: boolean }>(`${businessPath(businessId)}/manufacturing/batches`, { quantity, idempotencyKey }).then(unwrap);
  },
  manufacturingBatches(businessId: string, search: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ search, limit: "50" });
    return api.get<{ batches: StaffManufacturingBatch[] }>(`${businessPath(businessId)}/manufacturing/batches?${query}`, requestOptions(signal)).then(unwrap);
  },
  exportManufacturingBatch(businessId: string, batchId: string) {
    return fetch(`${businessPath(businessId)}/manufacturing/batches/${encodeURIComponent(batchId)}/export.zip`, { credentials: "same-origin" }).then(async (response) => {
      if (!response.ok) throw new ApiRequestError({ code: "export_failed", message: response.status === 403 ? "Your role does not allow export." : `Manifest export failed (${response.status}).`, ...(response.headers.get("x-request-id") ? { requestId: response.headers.get("x-request-id")! } : {}) }, response.status);
      return response.blob();
    });
  },
  staffCards(businessId: string, query: { search?: string; state?: StaffCard["state"]; pageId?: string; after?: string; limit?: number }, signal?: AbortSignal) {
    const params = new URLSearchParams({ limit: String(query.limit ?? 50) });
    if (query.search) params.set("search", query.search);
    if (query.state) params.set("state", query.state);
    if (query.pageId) params.set("pageId", query.pageId);
    if (query.after) params.set("after", query.after);
    return api.get<{ cards: StaffCard[]; nextAfter: string | null }>(`${businessPath(businessId)}/cards?${params}`, requestOptions(signal)).then(unwrap);
  },
  mutateStaffCard(businessId: string, cardId: string, mode: "assignment" | "state", input: { pageId?: string; state?: "disabled"; expectedRevision: number; reason: string }) {
    const body = mode === "assignment"
      ? { pageId: input.pageId, expectedRevision: input.expectedRevision, reason: input.reason }
      : { state: input.state ?? "disabled", expectedRevision: input.expectedRevision, reason: input.reason };
    return api.post(`${businessPath(businessId)}/cards/${encodeURIComponent(cardId)}/${mode}`, body).then(unwrap);
  },
  replaceStaffCard(businessId: string, cardId: string, input: { replacementCardId: string; expectedRevision: number; reason: string }) {
    return api.post(`${businessPath(businessId)}/cards/${encodeURIComponent(cardId)}/replace`, input).then(unwrap);
  },
  decideSlugRequest(businessId: string, requestId: string, decision: "approved" | "rejected", reason: string, expectedRevision: number) {
    return api.post(`${businessPath(businessId)}/slug-change-requests/${encodeURIComponent(requestId)}/decision`, { decision, reason, expectedRevision }).then(unwrap);
  },
  auditSearch(businessId: string, search: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ search, limit: "100" });
    return api.get<{ events: Array<{ id: string; actorId: string; operation: string; entityType: string; entityId: string; outcome: string; createdAt: string }> }>(`${businessPath(businessId)}/audit?${query}`, requestOptions(signal)).then(unwrap);
  },
  slugRequests(businessId: string, signal?: AbortSignal) {
    return api.get<{ requests: StaffSlugRequest[] }>(`${businessPath(businessId)}/slug-change-requests`, requestOptions(signal)).then(unwrap);
  },
  page(businessId: string, pageId: string, signal?: AbortSignal) {
    return api.get<StaffPage>(pagePath(businessId, pageId), requestOptions(signal)).then(unwrap);
  },
  previewUrl(pageId: string) {
    return `/local/preview/${encodeURIComponent(pageId)}`;
  },
  publish(businessId: string, pageId: string, expectedDraftRevision: number, operationId: string, idempotencyKey: string) {
    return api.post(`${pagePath(businessId, pageId)}/publish`, { expectedDraftRevision, operationId, idempotencyKey });
  },
  createBusiness(input: { businessId: string; name: string; imagePlanTier: "T1" | "T2" | "T3"; pro: boolean }) {
    return api.post<typeof input, { businessId: string }>("/admin/businesses", input).then(unwrap);
  },
  createPage(businessId: string, input: { pageId: string; parentPageId?: string; title: string; slug: string; language: "en" | "ar"; templateId: string; initialProfile: unknown }) {
    return api.post<typeof input, { pageId: string }>(`${businessPath(businessId)}/pages`, input).then(unwrap);
  },
  createBranch(businessId: string, input: { parentPageId: string; title: string; slug: string; language: "en" | "ar"; templateId: string; initialProfile: unknown }) {
    return api.post<typeof input, { pageId: string; pageKind: "branch" }>(`${businessPath(businessId)}/branches`, input).then(unwrap);
  },
  createMainPage(businessId: string, input: { pageId: string; title: string; slug: string; language: "en" | "ar"; templateId: string; initialProfile: unknown; timezone: string; businessTypePresetId?: string }) {
    return api.post<typeof input, { pageId: string }>(`${businessPath(businessId)}/pages`, input).then(unwrap);
  },
  uploadMedia(businessId: string, pageId: string, file: File) {
    return fetch(`${pagePath(businessId, pageId)}/media`, { method: "PUT", credentials: "same-origin", headers: { "Content-Type": file.type }, body: file }).then(async (response) => {
      if (!response.ok) throw new ApiRequestError({ code: "media_upload_failed", message: response.status === 403 ? "Your role does not allow photo uploads." : `Upload failed (${response.status}).`, ...(response.headers.get("x-request-id") ? { requestId: response.headers.get("x-request-id")! } : {}) }, response.status);
      return response.json() as Promise<{ id: string; contentType: string; byteLength: number; sha256: string }>;
    });
  },
  deleteMedia(businessId: string, pageId: string, assetId: string) {
    return api.request(`${pagePath(businessId, pageId)}/media/${encodeURIComponent(assetId)}`, { method: "DELETE" }).then(unwrap);
  },
  media(businessId: string, pageId: string, search: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ search, limit: "100" });
    return api.get<{ assets: StaffMediaAsset[] }>(`${pagePath(businessId, pageId)}/media?${query}`, requestOptions(signal)).then(unwrap);
  },
  pageRefresh(signal?: AbortSignal) { return api.get<StaffPageRefresh>("/admin/page-refresh", requestOptions(signal)).then(unwrap); },
  refreshablePages(signal?: AbortSignal) {
    return api.get<{ pages: Array<{ pageId: string; business: string; title: string; slug: string }> }>("/admin/page-refresh/pages", requestOptions(signal)).then(unwrap);
  },
  startPageRefresh(firstPageId: string) { return api.post<{ firstPageId: string }, StaffPageRefresh>("/admin/page-refresh", { firstPageId }).then(unwrap); },
  actOnPageRefresh(runId: string, action: "continue" | "stop" | "undo") {
    return api.post<Record<string, never>, StaffPageRefresh>(`/admin/page-refresh/${encodeURIComponent(runId)}/${action}`, {}).then(unwrap);
  },
  stepPageRefresh(runId: string) { return api.post<Record<string, never>, StaffPageRefresh>(`/admin/page-refresh/${encodeURIComponent(runId)}/step`, {}).then(unwrap); },
  businessMedia(businessId: string, search: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ search, limit: "100" });
    return api.get<{ assets: StaffBusinessMediaAsset[] }>(`${businessPath(businessId)}/media?${query}`, requestOptions(signal)).then(unwrap);
  },
  leads(businessId: string, pageId: string, query: { search?: string; formId?: string; fromUtcDay?: string; throughUtcDay?: string }, signal?: AbortSignal) {
    const params = new URLSearchParams({ limit: "100", ...query });
    return api.get<{ leads: Array<{ id: string; formId: string; values: Record<string, string>; createdAt: string; expiresAt: string }> }>(`${pagePath(businessId, pageId)}/leads?${params}`, requestOptions(signal)).then(unwrap);
  },
  deleteLead(businessId: string, pageId: string, leadId: string) {
    return api.request(`${pagePath(businessId, pageId)}/leads/${encodeURIComponent(leadId)}`, { method: "DELETE" }).then(unwrap);
  },
  exportLeads(businessId: string, pageId: string, query: { fromUtcDay?: string; throughUtcDay?: string }) {
    const params = new URLSearchParams(query);
    return fetch(`${pagePath(businessId, pageId)}/leads.csv?${params}`, { credentials: "same-origin" }).then(async (response) => {
      if (!response.ok) throw new ApiRequestError({ code: "lead_export_failed", message: response.status === 403 ? "Your role does not allow lead export." : `CSV export failed (${response.status}).`, ...(response.headers.get("x-request-id") ? { requestId: response.headers.get("x-request-id")! } : {}) }, response.status);
      return response.blob();
    });
  },
  ownerInvitations(businessId: string, signal?: AbortSignal) {
    return api.get<{ grantRevision: number; invitations: Array<{ invitationId: string; businessId: string; invitedEmailKey: string; membershipKind: string; expiresAt: string; createdAt: string; revokedAt: string | null; redeemedAt: string | null }> }>(`${businessPath(businessId)}/owner-invitations`, requestOptions(signal)).then(unwrap);
  },
  resendOwnerInvitation(businessId: string, invitationId: string, input: { expectedGrantRevision: number; idempotencyKey: string }) {
    return api.post<Record<string, never>, { invitationId: string; deliveryStatus: "pending" | "processing" | "sent" | "failed" | "unknown"; deliveryError?: string }>(
      `${businessPath(businessId)}/owner-invitations/${encodeURIComponent(invitationId)}/resend`, {},
      { headers: { "x-expected-grant-revision": String(input.expectedGrantRevision), "idempotency-key": input.idempotencyKey } },
    ).then(unwrap);
  },
  revokeOwnerInvitation(businessId: string, invitationId: string, input: { expectedGrantRevision: number; idempotencyKey: string }) {
    return api.request(`${businessPath(businessId)}/owner-invitations/${encodeURIComponent(invitationId)}`, {
      method: "DELETE", headers: { "x-expected-grant-revision": String(input.expectedGrantRevision), "idempotency-key": input.idempotencyKey },
    }).then(unwrap);
  },
  issueOwnerInvitation(businessId: string, input: { email: string; expectedGrantRevision: number; idempotencyKey: string }) {
    return api.post<{ email: string }, { invitationId: string; expiresAt: string; grantRevision: number; deliveryStatus: "pending" | "processing" | "sent" | "failed" | "unknown"; deliveryError?: string }>(
      `${businessPath(businessId)}/owner-invitations`, { email: input.email },
      { headers: { "x-expected-grant-revision": String(input.expectedGrantRevision), "idempotency-key": input.idempotencyKey } },
    ).then(unwrap);
  },
};
