/** Small typed fetch boundary; endpoint-specific schemas belong with features. */

import type { ApiError, ApiResult } from "./types";

export interface ApiClientOptions {
  baseUrl?: string;
  fetcher?: typeof fetch;
  credentials?: RequestCredentials;
  headers?: HeadersInit;
}

export class ApiRequestError extends Error {
  readonly code: string;
  readonly requestId: string | undefined;
  readonly status: number;

  constructor(error: ApiError, status: number) {
    super(error.message);
    this.name = "ApiRequestError";
    this.code = error.code;
    this.requestId = error.requestId;
    this.status = status;
  }
}

function toApiError(value: unknown, status: number): ApiError {
  if (typeof value === "object" && value !== null && "error" in value) {
    const candidate = (value as { error?: unknown }).error;
    if (typeof candidate === "string") return { code: candidate, message: candidate };
    if (typeof candidate === "object" && candidate !== null && "message" in candidate) {
      const item = candidate as Record<string, unknown>;
      return {
        code: typeof item.code === "string" ? item.code : "request_failed",
        message: typeof item.message === "string" ? item.message : "The request could not be completed.",
        ...(typeof item.requestId === "string" ? { requestId: item.requestId } : {}),
        ...(item.details !== undefined ? { details: item.details } : {}),
      };
    }
  }
  return { code: "request_failed", message: `The request failed (${status}).` };
}

export function createApiClient(options: ApiClientOptions = {}) {
  const fetcher = options.fetcher ?? fetch;

  const request = async <T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> => {
      const headers = new globalThis.Headers(options.headers);
      new globalThis.Headers(init.headers).forEach((value, key) => headers.set(key, value));
      if (init.body && !headers.has("Content-Type") && !(typeof FormData !== "undefined" && init.body instanceof FormData)) {
        headers.set("Content-Type", "application/json");
      }

      const response = await fetcher(new globalThis.URL(path, options.baseUrl ?? globalThis.location?.origin ?? "http://localhost"), {
        ...init,
        headers,
        credentials: init.credentials ?? options.credentials ?? "same-origin",
      });
      const body: unknown = response.status === 204 ? undefined : await response.json().catch(() => undefined);
      if (!response.ok) {
        const error = toApiError(body, response.status);
        const requestId = response.headers.get("x-request-id");
        if (!error.requestId && requestId) error.requestId = requestId;
        throw new ApiRequestError(error, response.status);
      }

      if (typeof body === "object" && body !== null && "data" in body) {
        const envelope = body as { data: T; requestId?: unknown };
        return {
          data: envelope.data,
          ...(typeof envelope.requestId === "string" ? { requestId: envelope.requestId } : {}),
        };
      }
      return {
        data: body as T,
        ...(response.headers.get("x-request-id") ? { requestId: response.headers.get("x-request-id")! } : {}),
      };
  };

  return {
    request,

    get<T>(path: string, init?: RequestInit) {
      return request<T>(path, { ...init, method: "GET" });
    },
    post<TRequest, TResponse>(path: string, input: TRequest, init?: RequestInit) {
      return request<TResponse>(path, {
        ...init,
        method: "POST",
        body: JSON.stringify(input),
      });
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
