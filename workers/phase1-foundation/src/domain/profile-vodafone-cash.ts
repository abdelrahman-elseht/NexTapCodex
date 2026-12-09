// Owns validation for the optional Vodafone Cash wallet setting stored in profile-view drafts.
import { DomainError } from "./errors";

export function validateVodafoneCashNumber(value: unknown): void {
  if (!value || typeof value !== "object" || !("vodafoneCash" in value)) return;
  const cash = (value as { vodafoneCash?: unknown }).vodafoneCash;
  if (cash === undefined) return;
  if (!cash || typeof cash !== "object" || typeof (cash as { number?: unknown }).number !== "string" ||
    !/^01[0125][0-9]{8}$/.test((cash as { number: string }).number)) {
    throw new DomainError("invalid_vodafone_cash_number", 400);
  }
}
