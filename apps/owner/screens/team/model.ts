// Owns the Team page's rules (docs/specs/ui-refactor/TEAM_SIGNIN_SCREEN.md), with no drawing and no requests: the switches,
// the roles that fill them in (never saved: worked out from the switches), what saving sends, and where an invitation is listed.

export type Locale = "en" | "ar";
export type Person = {
  membershipId: string; membershipRevision: number; email: string; active: boolean | number;
  grants: Array<{ pageId: string; capability: string; active: boolean | number }>;
};
export type Invitation = {
  invitationId: string; invitedEmailKey: string; createdAt?: string; expiresAt: string; revokedAt: string | null; redeemedAt: string | null;
  /** The last email for it; anything but "sent" (null aside) never reached the mail service as far as we know. */
  deliveryStatus?: string | null;
};

/** The switches in the order they show. "See the page" (`page:read`) has none: it is on whenever anything else is. */
export const SWITCHES = ["page:edit", "page:publish", "catalog:products_edit", "catalog:taxonomy_edit", "catalog:offers_edit",
  "media:upload", "loyalty:manage", "tracking:manage", "schedule:manage"] as const;
export const WIFI = ["leads:read", "leads:export", "leads:delete"] as const;
const ALL = ["page:read", ...SWITCHES, ...WIFI];

export type Role = "admin" | "menu" | "look";
export const ROLES: Record<Role, readonly string[]> = {
  admin: ALL,
  menu: ["page:read", "catalog:products_edit", "catalog:taxonomy_edit", "catalog:offers_edit", "media:upload"],
  look: ["page:read"],
};

export type Standing = { kind: "none" } | { kind: "custom" } | { kind: Role; off: number };

/** The role a set of grants reads as: exactly one, or Admin or Menu with a few turned off, else the owner's own mix. */
export function standing(capabilities: readonly string[]): Standing {
  const set = new Set(capabilities);
  if (!set.size) return { kind: "none" };
  for (const [role, most] of [["look", 0], ["menu", 2], ["admin", 3]] as const) {
    const full = ROLES[role], off = full.length - set.size;
    if (off >= 0 && off <= most && [...set].every((one) => full.includes(one))) return { kind: role, off };
  }
  return { kind: "custom" };
}

/** What the owner has chosen on the person's page. `look` is "See the page" kept by itself: saved with it, or from a role. */
export type Draft = { on: ReadonlySet<string>; look: boolean };

export const draftOf = (capabilities: readonly string[]): Draft =>
  ({ on: new Set(capabilities.filter((one) => one !== "page:read")), look: capabilities.includes("page:read") });

export const pickRole = (role: Role): Draft => draftOf(ROLES[role]);

/** One switch. Loyalty stamps need the page's orders and editing (the Worker refuses the set otherwise), so they move together. */
export function flip(draft: Draft, capability: string, on: boolean): Draft {
  const next = new Set(draft.on);
  if (on) { next.add(capability); if (capability === "loyalty:manage") next.add("page:edit"); }
  else { next.delete(capability); if (capability === "page:edit") next.delete("loyalty:manage"); }
  return { on: next, look: draft.look };
}

/** What Save sends: exactly what the screen shows. */
export const toSave = (draft: Draft): string[] => draft.on.size || draft.look ? ["page:read", ...draft.on] : [];

export const sameGrants = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((one) => b.includes(one));

export const grantsOn = (person: Person, pageId: string): string[] =>
  person.grants.filter((grant) => grant.active && grant.pageId === pageId).map((grant) => grant.capability);

export const hasOtherPages = (person: Person, pageId: string): boolean => person.grants.some((grant) => grant.active && grant.pageId !== pageId);

/** Where an invitation is listed: still open, ended before they joined, or finished (accepted or cancelled). */
export const emailNotSent = (invitation: Invitation): boolean => Boolean(invitation.deliveryStatus) && invitation.deliveryStatus !== "sent";

export function invitationPlace(invitation: Invitation, now: number): "waiting" | "late" | "old" {
  if (invitation.revokedAt || invitation.redeemedAt) return "old";
  return Date.parse(invitation.expiresAt) <= now ? "late" : "waiting";
}
