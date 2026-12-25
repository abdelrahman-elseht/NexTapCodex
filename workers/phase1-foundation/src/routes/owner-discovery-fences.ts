// Owns the per-business revision fences returned with owner discovery; excludes authorization decisions and the rest of the discovery body.
// The owner app sends these fences on every fenced call. An invited owner's membership starts past revision 1, so the app must learn each
// business's current values: discovery adds `fences: { grantRevision, serviceRevision }` to every business it lists, and for an owner of
// exactly one business also sets the matching headers (older clients read those). Mounted in routes/domain.ts before the owner router.
import type { MiddlewareHandler } from "hono";
import type { AppVariables, Env } from "../env";
import { pageFenceSql } from "../security/authorization";

type App = { Bindings: Env; Variables: AppVariables };
/** `pageGrantRevisions`: a collaborator's page fence for each page they hold grants on; an owner has none. */
type Fences = { grantRevision: number; serviceRevision: number; pageGrantRevisions?: Record<string, number> };
type Row = { businessId: string; grantRevision: number; serviceRevision: number; pageId: string | null; pageGrantRevision: number | null };

export const ownerDiscoveryFenceHeaders: MiddlewareHandler<App> = async (context, next) => {
  await next();
  const actor = context.get("ownerActor");
  if (!actor || actor.isLocalDemoOwner || context.res.status !== 200) return;
  const rows = await context.env.DB.prepare(`SELECT DISTINCT m.business_id AS businessId, m.grant_revision AS grantRevision, s.grant_revision AS serviceRevision,
      g.page_id AS pageId, CASE WHEN g.page_id IS NULL THEN NULL ELSE ${pageFenceSql("m.id", "g.page_id")} END AS pageGrantRevision
    FROM owner_identities i
    JOIN owner_memberships m ON m.identity_id = i.id AND m.active = 1
    JOIN owner_service_settings s ON s.business_id = m.business_id AND s.enabled = 1
    LEFT JOIN owner_page_grants g ON g.membership_id = m.id AND g.capability = 'page:read' AND g.active = 1 AND m.membership_kind = 'staff'
    WHERE i.id = ? AND i.issuer = ? AND i.subject = ? AND i.active = 1`)
    .bind(actor.identityId, actor.issuer, actor.subject)
    .all<Row>();
  const fences = new Map<string, Fences>();
  for (const row of rows.results ?? []) {
    const known = fences.get(row.businessId) ?? { grantRevision: row.grantRevision, serviceRevision: row.serviceRevision };
    if (row.pageId !== null && row.pageGrantRevision !== null) (known.pageGrantRevisions ??= {})[row.pageId] = row.pageGrantRevision;
    fences.set(row.businessId, known);
  }
  const body = await context.res.clone().json().catch(() => null) as { businesses?: Array<{ businessId?: string; fences?: Fences }> } | null;
  if (body && Array.isArray(body.businesses)) {
    for (const business of body.businesses) {
      const known = business.businessId ? fences.get(business.businessId) : undefined;
      if (known) business.fences = known;
    }
    const headers = new Headers(context.res.headers);
    headers.delete("content-length");
    context.res = new Response(JSON.stringify(body), { status: 200, headers });
  }
  if (fences.size !== 1) return;
  const [only] = [...fences.values()];
  if (!only) return;
  context.header("x-owner-grant-revision", String(only.grantRevision));
  context.header("x-owner-service-revision", String(only.serviceRevision));
};
