import type { StaffRole } from "../env";

export const roleCapabilities: Readonly<Record<StaffRole, readonly string[]>> = {
  administrator: ["read", "edit", "media", "publish", "inventory", "export", "delete", "entitlement:manage", "leads:read", "leads:export", "palettes:manage"],
  publisher: ["read", "edit", "media", "publish"],
  editor: ["read", "edit", "media"],
  inventory: ["read", "inventory", "export"],
  auditor: ["read", "leads:read"],
};

export function hasCapability(role: StaffRole, capability: string): boolean {
  return roleCapabilities[role].includes(capability);
}
