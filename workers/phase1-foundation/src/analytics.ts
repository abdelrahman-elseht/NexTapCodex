import type { D1Database, WorkerRateLimiter } from "./index";

export const PROFILE_ACTIONS = ["whatsapp", "phone", "directions"] as const;
export type ProfileAction = (typeof PROFILE_ACTIONS)[number];

export async function recordProfileActionRoute(
  request: Request,
  db: D1Database,
  environment: "development" | "staging",
  limiter: WorkerRateLimiter,
): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const contentType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (contentType !== "application/json" && contentType !== "text/plain") return new Response(null, { status: 415 });
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > 512) return new Response(null, { status: 413 });

  let bodyText: string;
  try {
    bodyText = await readBoundedBody(request, 512);
  } catch {
    return new Response(null, { status: 413 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(bodyText);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return new Response(null, { status: 400 });
  const body = payload as Record<string, unknown>;
  if (Object.keys(body).some((key) => key !== "path" && key !== "action")
    || typeof body.path !== "string" || body.path.length < 1 || body.path.length > 512
    || !PROFILE_ACTIONS.includes(body.action as ProfileAction)) return new Response(null, { status: 400 });

  const pathMatch = body.path.match(/^\/b\/([^/?#]+)\/?$/);
  if (!pathMatch) return new Response(null, { status: 400 });
  let slug: string;
  try {
    slug = decodeURIComponent(pathMatch[1]);
  } catch {
    return new Response(null, { status: 400 });
  }

  let resolvedPage: { id: string; businessId: string } | null;
  try {
    resolvedPage = await db.prepare(`SELECT p.id, p.business_id AS businessId FROM slug_registry s
        JOIN business_pages p ON p.id=s.page_id
        JOIN businesses b ON b.id=p.business_id
        JOIN page_module_assignments a ON a.page_id=p.id AND a.business_id=p.business_id
          AND a.module_id='profile' AND a.assigned=1
        WHERE s.slug=? AND s.kind IN ('canonical','alias') AND p.is_active=1
          AND p.published_publication_id IS NOT NULL AND b.status='active'`)
      .bind(slug).first<{ id: string; businessId: string }>();
  } catch {
    return new Response(null, { status: 503 });
  }
  if (!resolvedPage) return new Response(null, { status: 404 });

  let limited: { success: boolean };
  try {
    limited = await limiter.limit({ key: `${environment}:${resolvedPage.id}` });
  } catch {
    return new Response(null, { status: 503 });
  }
  if (!limited.success) return new Response(null, { status: 429, headers: { "retry-after": "60" } });

  const dayUtc = new Date().toISOString().slice(0, 10);
  const businessId = resolvedPage.businessId;
  resolvedPage = null;
  body.path = "";
  slug = "";
  let result;
  try {
    result = await db.prepare(`INSERT INTO profile_analytics_daily(business_id, day_utc, metric, total)
        VALUES (?, ?, ?, 1)
        ON CONFLICT(business_id, day_utc, metric) DO UPDATE SET total=total+1`)
      .bind(businessId, dayUtc, body.action).run();
  } catch {
    return new Response(null, { status: 503 });
  }
  if (!result.success) return new Response(null, { status: 503 });
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

async function readBoundedBody(request: Request, maximumBytes: number): Promise<string> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maximumBytes) {
      await reader.cancel();
      throw new Error("Request body too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
