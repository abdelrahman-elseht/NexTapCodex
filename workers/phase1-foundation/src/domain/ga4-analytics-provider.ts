// Owns the private GA4 Data API transport boundary; excludes owner authorization and report semantics.

export interface Ga4ReportRequest {
  businessId: string;
  pageId: string;
  fromUtcDay: string;
  throughUtcDay: string;
  actions: string[];
  productIds: string[];
}

export interface Ga4ServiceAccount {
  clientEmail: string;
  privateKeyPem: string;
}

export interface Ga4ProviderConfig {
  propertyId: string;
  serviceAccountJson: string;
  fetch?: typeof fetch;
  tokenEndpoint?: string;
  dataApiEndpoint?: string;
}

export class Ga4DataApiProvider {
  private constructor() {}

  static fromProtectedConfig(config: Ga4ProviderConfig): Ga4DataApiProvider | null {
    if (!/^\d+$/.test(config.propertyId)) return null;
    try {
      const value: unknown = JSON.parse(config.serviceAccountJson);
      if (!isRecord(value) || typeof value.client_email !== "string" || typeof value.private_key !== "string" || value.type !== "service_account") return null;
      return new Ga4DataApiProvider();
    } catch {
      return null;
    }
  }

  async handle(request: Request): Promise<Response> {
    if (request.method !== "POST" || request.headers.get("content-type")?.split(";", 1)[0] !== "application/json") return unavailable();
    let input: unknown;
    try { input = await request.json(); } catch { return unavailable(); }
    if (!isValidReportRequest(input)) return unavailable();

    // The approved event contract does not identify registered GA4 dimensions/metrics
    // for page/action counts or prove Data API itemQuantity support for the custom event.
    // Querying eventCount alone would silently misstate both, so never return zeroes.
    return unavailable();
  }

}

export function isValidReportRequest(value: unknown): value is Ga4ReportRequest {
  if (!isRecord(value) || !validId(value.businessId) || !validId(value.pageId) || !validDay(value.fromUtcDay) || !validDay(value.throughUtcDay) || value.fromUtcDay > value.throughUtcDay || dayDistance(value.fromUtcDay, value.throughUtcDay) > 31 || !Array.isArray(value.actions) || !Array.isArray(value.productIds) || value.actions.length > 80 || value.productIds.length > 80) return false;
  return value.actions.every(validId) && value.productIds.every(validId) && new Set(value.actions).size === value.actions.length && new Set(value.productIds).size === value.productIds.length;
}

function validId(value: unknown): value is string { return typeof value === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(value); }
function validDay(value: unknown): value is string { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value; }
function dayDistance(from: string, through: string): number { return (Date.parse(`${through}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000; }
function isRecord(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function unavailable(): Response { return Response.json({ status: "unavailable" }, { status: 503, headers: { "cache-control": "no-store" } }); }
