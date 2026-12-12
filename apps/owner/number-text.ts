// Number boxes: owners on Arabic keyboards type Arabic-Indic (٠-٩) or Persian
// (۰-۹) digits and the Arabic decimal mark (٫). Turn them into plain digits and
// a dot, then keep only digits and dots, so "٣٥٫٥" saves as "35.5".
export const plainDigits = (value: string) =>
  value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, ".");

export const decimalText = (value: string) => plainDigits(value).replace(/[^\d.]/g, "");
