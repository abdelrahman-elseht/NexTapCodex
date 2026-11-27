import type { ScheduleCheckInReporter } from "./scheduler";

const SENTRY_MONITOR_SLUG = "nextap-phase45-owner-scheduler";
const SENTRY_SCHEDULE = "* * * * *";
const SENTRY_CHECKIN_TIMEOUT_MS = 5_000;

export interface SentryCheckInOptions {
  dsn?: string;
  environment?: string;
  fetcher?: typeof fetch;
  createId?: () => string;
}

export function createSentryScheduleCheckInReporter(options: SentryCheckInOptions): ScheduleCheckInReporter | undefined {
  if (!options.dsn) return undefined;
  const endpoint = envelopeEndpoint(options.dsn);
  const fetcher = options.fetcher ?? fetch;
  const environment = options.environment ?? "staging";
  const createId = options.createId ?? (() => crypto.randomUUID().replaceAll("-", ""));

  async function send(checkIn: Record<string, unknown>): Promise<void> {
    const envelope = [
      JSON.stringify({ sent_at: new Date().toISOString() }),
      JSON.stringify({ type: "check_in" }),
      JSON.stringify({ ...checkIn, environment }),
    ].join("\n");
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-sentry-envelope" },
      body: envelope,
      signal: AbortSignal.timeout(SENTRY_CHECKIN_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Sentry check-in rejected with HTTP ${response.status}.`);
  }

  return {
    async start() {
      const checkInId = createId();
      await send({
        check_in_id: checkInId,
        monitor_slug: SENTRY_MONITOR_SLUG,
        status: "in_progress",
        monitor_config: {
          schedule: { type: "crontab", value: SENTRY_SCHEDULE },
          checkin_margin: 1,
          max_runtime: 1,
          timezone: "UTC",
          failure_issue_threshold: 1,
          recovery_threshold: 1,
        },
      });
      return checkInId;
    },
    async finish(input) {
      if (!input.checkInId) return;
      await send({
        check_in_id: input.checkInId,
        monitor_slug: SENTRY_MONITOR_SLUG,
        status: input.status,
        duration: input.durationSeconds,
      });
    },
  };
}

function envelopeEndpoint(dsn: string): string {
  let parsed: URL;
  try {
    parsed = new URL(dsn);
  } catch {
    throw new Error("SENTRY_DSN must be a valid Sentry project DSN.");
  }
  const projectId = parsed.pathname.split("/").filter(Boolean).at(-1);
  if (parsed.protocol !== "https:" || !parsed.username || !projectId
    || !/^(?:o\d+\.)?ingest(?:\.de)?\.sentry\.io$/.test(parsed.hostname)) {
    throw new Error("SENTRY_DSN must use a Sentry ingest host and project key.");
  }
  const endpoint = new URL(`/api/${encodeURIComponent(projectId)}/envelope/`, parsed.origin);
  endpoint.searchParams.set("sentry_key", decodeURIComponent(parsed.username));
  endpoint.searchParams.set("sentry_version", "7");
  endpoint.searchParams.set("sentry_client", "nextap-owner-scheduler/1.0");
  return endpoint.toString();
}
