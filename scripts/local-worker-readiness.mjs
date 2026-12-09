// Owns readiness checks for the shared local Worker; excludes authentication setup.

const readinessPaths = ["/health", "/admin/businesses"];

export async function waitForAuthenticatedLocalWorker(
  workerOrigin,
  { fetchImpl = fetch, timeoutMs = 15_000, intervalMs = 250 } = {},
) {
  const deadline = Date.now() + timeoutMs;
  let lastFailure = "unreachable";
  while (Date.now() < deadline) {
    try {
      const health = await fetchImpl(new URL(readinessPaths[0], workerOrigin));
      if (!health.ok) {
        lastFailure = `health returned HTTP ${health.status}`;
        await new Promise((resolveWait) => setTimeout(resolveWait, intervalMs));
        continue;
      }
      const auth = await fetchImpl(new URL(readinessPaths[1], workerOrigin), {
        headers: { "x-local-test-staff": "test-admin" },
      });
      if (auth.status === 200) return;
      lastFailure = `authenticated staff probe returned HTTP ${auth.status}`;
    } catch {
      lastFailure = "Worker was unreachable";
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, intervalMs));
  }
  throw new Error(`Authenticated local Worker did not become ready on ${workerOrigin}: ${lastFailure}.`);
}
