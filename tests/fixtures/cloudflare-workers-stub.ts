// Stands in for the Workers runtime's "cloudflare:workers" module in the tests (vitest.config.ts alias): only the
// Durable Object base class the order-check object (order-book-object.ts) extends.
export class DurableObject<Env = unknown> {
  constructor(protected readonly ctx: DurableObjectState, protected readonly env: Env) {}
}
