export class DomainError extends Error {
  constructor(readonly code: string, readonly status: number, message = code, readonly details?: Record<string, unknown>) {
    super(message);
    this.name = "DomainError";
  }
}
