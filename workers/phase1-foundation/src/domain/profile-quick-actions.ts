// Owns the quick-action column choices shared by draft validation, editors and rendering.
import { DomainError } from "./errors";

export const quickActionsPerRowOptions = [2, 3, 4, 5] as const;
export type QuickActionsPerRow = typeof quickActionsPerRowOptions[number];
const defaultQuickActionsPerRow = 5; // the prototype shows five tiles in one row

export function isQuickActionsPerRow(columns: unknown): columns is QuickActionsPerRow {
  return quickActionsPerRowOptions.some((option) => option === columns);
}

export function resolveQuickActionsPerRow(columns: unknown): QuickActionsPerRow {
  return isQuickActionsPerRow(columns) ? columns : defaultQuickActionsPerRow;
}

export function validateProfileQuickActions(profile: unknown): void {
  if (profile && typeof profile === "object" && "quickActionsPerRow" in profile
    && !isQuickActionsPerRow(profile.quickActionsPerRow)) {
    throw new DomainError("invalid_request", 400);
  }
}
