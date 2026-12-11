// Owns the on-site service choice shared by the owner and staff order charge editors: a percent or a flat amount, never both (the Worker validator rejects both).
// Excludes charge arithmetic and validation (workers/phase1-foundation/src/domain/order-charges.ts) and field rendering (each editor).

export const ONSITE_SERVICE_KEYS = ["servicePercent", "serviceFeeMinor"] as const;
export type OnsiteServiceKey = (typeof ONSITE_SERVICE_KEYS)[number];

export function isOnsiteServiceKey(key: string): key is OnsiteServiceKey {
  return (ONSITE_SERVICE_KEYS as readonly string[]).includes(key);
}

/** Returns a copy of the on-site settings that holds only the chosen service field; the other form is cleared. Pass undefined to clear both. */
export function chooseOnsiteService(onsite: object, key: OnsiteServiceKey, amount: number | undefined): Record<string, unknown> {
  const next: Record<string, unknown> = { ...onsite };
  for (const other of ONSITE_SERVICE_KEYS) delete next[other];
  if (amount !== undefined) next[key] = amount;
  return next;
}
