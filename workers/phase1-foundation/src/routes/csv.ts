// Owns shared CSV cell escaping for spreadsheet-safe exports; excludes row selection and transport.

/** Prefixes formula-leading cells before applying ordinary CSV quoting. */
export function quoteCsvCell(value: string): string {
  const safeValue = hasFormulaPrefix(value) ? `'${value}` : value;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

function hasFormulaPrefix(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (/\s/u.test(character) || code <= 0x1f || (code >= 0x7f && code <= 0x9f)) continue;
    return "=+-@".includes(character);
  }
  return false;
}
