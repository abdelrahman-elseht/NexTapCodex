import { safeRequestPath } from "./redaction";

export type SafeRequestLogFields = {
  requestId: string;
  method: string;
  pathname: string;
  statusCode: number;
  elapsedMs: number;
};

export type LogSink = (line: string) => void;

type RequestLogEvent = {
  event: "request.completed" | "request.failed";
  requestId: string;
  method: string;
  path: string;
  statusCode: number;
  elapsedMs: number;
  errorCode?: string;
  errorName?: string;
};

const identifierPattern = /^[A-Za-z0-9._-]{1,80}$/;
const methodPattern = /^[A-Z]{1,16}$/;
const routeIdentifiers = new Set(["businesses", "pages", "cards", "publications", "b", "c"]);

function safeIdentifier(value: string): string {
  return identifierPattern.test(value) ? value : "[REDACTED]";
}

function safePath(pathname: string): string {
  const pathOnly = pathname.split(/[?#]/, 1)[0] ?? "";
  const redactedPath = safeRequestPath(pathOnly);
  const segments = redactedPath.split("/");

  for (let index = 1; index < segments.length; index += 1) {
    if (routeIdentifiers.has(segments[index - 1] ?? "")) segments[index] = "[REDACTED]";
  }

  return segments.join("/");
}

function writeRequestLog(
  event: RequestLogEvent,
  sink: LogSink,
): void {
  sink(JSON.stringify(event));
}

function safeFields(fields: SafeRequestLogFields): Omit<RequestLogEvent, "event"> {
  return {
    requestId: safeIdentifier(fields.requestId),
    method: methodPattern.test(fields.method) ? fields.method : "UNKNOWN",
    path: safePath(fields.pathname),
    statusCode: Number.isInteger(fields.statusCode) && fields.statusCode >= 100 && fields.statusCode <= 599
      ? fields.statusCode
      : 500,
    elapsedMs: Number.isFinite(fields.elapsedMs) && fields.elapsedMs >= 0
      ? Math.round(fields.elapsedMs)
      : 0,
  };
}

/** Error-only logs (Phase 3 cost plan): Workers Logs bills every line, so a request is logged only when the server
 * failed it (5xx). Refused or invalid requests (4xx) are expected traffic, and a script sending them would otherwise
 * pay for its own noise. Invocation logs are off in the hosted Workers' settings (scripts/build-staging-hosted.mjs). */
export const shouldLogRequest = (statusCode: number): boolean => !(Number.isInteger(statusCode) && statusCode < 500);

export function logRequestCompleted(
  fields: SafeRequestLogFields,
  sink: LogSink = console.log,
): void {
  writeRequestLog({ event: "request.completed", ...safeFields(fields) }, sink);
}

export function logRequestFailure(
  fields: SafeRequestLogFields & { errorCode?: string; errorName?: string },
  sink: LogSink = console.log,
): void {
  const errorCode = fields.errorCode === undefined ? undefined : safeIdentifier(fields.errorCode);
  const errorName = fields.errorName === undefined ? undefined : safeIdentifier(fields.errorName);
  writeRequestLog({
    event: "request.failed",
    ...safeFields(fields),
    ...(errorCode === undefined ? {} : { errorCode }),
    ...(errorName === undefined ? {} : { errorName }),
  }, sink);
}
