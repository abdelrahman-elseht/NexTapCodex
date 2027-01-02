// Owns the owner app's Telegram bot routes: link status, a one-use link code for the owner or one collaborator, and
// Disconnect. Owner only (business:staff_manage), like inviting collaborators. Excludes the bot itself (src/bot).
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { linkedAccount, tellUnlinked } from "../bot/linked-account";
import { botLinkStatus, closeLink, createLinkCode } from "../bot/links";
import { telegramClient } from "../bot/telegram-api";
import { requireBusinessProFeature } from "../domain/entitlements";
import { pagerBackground } from "../domain/pager-push";
import { authorizeOwnerBusinessRoute } from "./owner-collaborators";
import { identifier, input } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const path = "/owner/businesses/:businessId/telegram";

/** The bot's name, once everything a link needs is set: the name, the token and the webhook's secret (telegram-webhook.ts). */
function botUsername(env: Env): string | null {
  const name = env.TELEGRAM_BOT_USERNAME;
  if (!env.TELEGRAM_BOT_TOKEN || (env.TELEGRAM_WEBHOOK_SECRET ?? "").length < 32) return null;
  return name && /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(name) ? name : null;
}

/** `account`: the Telegram account that is really connected, asked from Telegram now; null when it does not say. */
router.get(path, async (context) => {
  const denied = await authorizeOwnerBusinessRoute(context);
  if (denied) return denied;
  const status = await botLinkStatus(context.env.DB, context.req.param("businessId") ?? "");
  const configured = botUsername(context.env) !== null;
  if (!status) return context.json({ configured, link: null, account: null });
  const { chatId, ...link } = status;
  return context.json({ configured, link, account: await linkedAccount(telegramClient(context.env), chatId) });
});

/** Body: the page the bot works on and, to hand the bot to a collaborator, their membership (default: the owner). */
router.post(path + "/link-code", async (context) => {
  const denied = await authorizeOwnerBusinessRoute(context);
  if (denied) return denied;
  const username = botUsername(context.env);
  if (!username) return context.json({ error: "telegram_not_configured" }, 503);
  const body = await input(context, z.object({ pageId: identifier, membershipId: identifier.optional() }).strict());
  const businessId = context.req.param("businessId") ?? "";
  const actor = context.get("ownerActor")!;
  const ownMembership = await context.env.DB.prepare("SELECT id FROM owner_memberships WHERE identity_id=? AND business_id=? AND active=1")
    .bind(actor.identityId, businessId).first<{ id: string }>();
  if (!ownMembership) return context.json({ error: "forbidden" }, 403);
  // The bot is Tier 3 with Pro: no new code without it. A linked bot stays linked, and Disconnect below always works.
  await requireBusinessProFeature(context.env.DB, businessId, "telegramBot");
  const { code, expiresAt } = await createLinkCode(context.env.DB, { businessId, membershipId: body.membershipId ?? ownMembership.id,
    pageId: body.pageId, createdBy: actor.identityId, now: new Date() });
  return context.json({ url: `https://t.me/${username}?start=${code}`, expiresAt }, 201);
});

router.delete(path + "/link", async (context) => {
  const denied = await authorizeOwnerBusinessRoute(context);
  if (denied) return denied;
  const closed = await closeLink(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    actorId: context.get("ownerActor")!.identityId, reason: "owner_revoked", now: new Date() });
  if (closed) {
    const told = tellUnlinked(telegramClient(context.env), closed.chatId), background = pagerBackground(() => context.executionCtx);
    if (background) background(told); else await told;
  }
  return context.json({ closed: closed !== null });
});

export default router;
