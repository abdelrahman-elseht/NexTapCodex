// Owns what a signed-in staff member may do (GET /admin/me), so the staff app can grey what a route would refuse; every
// route still checks for itself. Mounted in routes/staff-admin.ts, behind the staff sign-in in routes/domain.ts.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";

const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

router.get("/admin/me", async (context) => {
  const { subject, role, capabilities } = context.get("actor");
  // Answering new web-address requests is granted per person, not by role.
  const addresses = await context.env.DB.prepare("SELECT 1 AS allowed FROM staff_slug_capabilities WHERE subject=?")
    .bind(subject).first<{ allowed: number }>();
  return context.json({ role, capabilities: [...capabilities], addressRequests: Boolean(addresses) });
});

export default router;
