// Owns parsing and validation of stored catalog records (localized text, options, custom field values) read back from D1.
// Write-time input rules stay in catalog-validation.ts; persistence stays in catalog.ts.
import { DomainError } from "./errors";

export function parseCustomFieldValues(encoded: string): Record<string, unknown> {
  const value: unknown = JSON.parse(encoded);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new DomainError("invalid_catalog_record", 500);
  return value as Record<string, unknown>;
}

// A title carries the page language; the other language is optional and falls back to the primary one at render time.
function validateLocalizedText(value: Record<string, string>): void {
  if (Object.keys(value).length < 1 || Object.keys(value).length > 2 ||
      Object.keys(value).some((language) => language !== "en" && language !== "ar") ||
      Object.values(value).some((text) => typeof text !== "string" || !text.trim() || text.length > 200)) {
    throw new DomainError("invalid_catalog_localized_text", 400);
  }
}

export function parseLocalizedText(json: string): Record<string, string> {
  const parsed: unknown = JSON.parse(json);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new DomainError("invalid_catalog_record", 500);
  const localized = parsed as Record<string, unknown>;
  if (Object.keys(localized).some((language) => language !== "en" && language !== "ar") ||
      Object.values(localized).some((text) => typeof text !== "string" || !text.trim() || text.length > 200)) {
    throw new DomainError("invalid_catalog_record", 500);
  }
  return localized as Record<string, string>;
}

export function validateLocalizedRecord(value: Record<string, string>): void {
  if (!Object.keys(value).length) throw new DomainError("invalid_catalog_record", 500);
}

function validateOptions(options: unknown[]): void {
  if (options.length > 100) throw new DomainError("invalid_catalog_options", 400);
  for (const option of options) {
    if (!option || typeof option !== "object" || Array.isArray(option)) throw new DomainError("invalid_catalog_options", 400);
    const record = option as Record<string, unknown>;
    if (typeof record.id !== "string" || !record.id.trim() || !record.title || typeof record.title !== "object" || Array.isArray(record.title)) {
      throw new DomainError("invalid_catalog_options", 400);
    }
    validateLocalizedText(record.title as Record<string, string>);
    if (record.values !== undefined && (!Array.isArray(record.values) || record.values.length > 100)) {
      throw new DomainError("invalid_catalog_options", 400);
    }
  }
}

export function validateStoredOptions(options: unknown[]): void {
  try { validateOptions(options); }
  catch (error) {
    if (error instanceof DomainError) throw new DomainError("invalid_catalog_record", 500);
    throw error;
  }
}
