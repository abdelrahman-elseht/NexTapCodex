const secretKeys = /authorization|cookie|token|secret|password|contact|email|phone|address|content|draft/i;

export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, secretKeys.test(key) ? "[REDACTED]" : redact(child)]));
}

export function safeRequestPath(pathname: string): string {
  return pathname
    .replace(/\/c\/[^/]+/g, "/c/[REDACTED]")
    .replace(/\/contact\.vcf/g, "/contact.vcf");
}
