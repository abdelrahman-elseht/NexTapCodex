/** Shared browser-side contracts. Server authorization remains authoritative. */

export interface ApiError {
  code: string;
  message: string;
  requestId?: string;
  details?: unknown;
}

export interface ApiSuccess<T> {
  data: T;
  requestId?: string;
}

export type ApiResult<T> = ApiSuccess<T> | ApiError;

export interface SessionIdentity {
  issuer: string;
  subject: string;
  email?: string;
  displayName?: string;
  role: "staff" | "owner";
}

export interface NavigationItem {
  id: string;
  label: string;
  href: string;
  icon?: ComponentType<{ "aria-hidden"?: boolean | "true" | "false"; className?: string }>;
}

export interface NavigationGroup {
  id: string;
  label: string;
  items: readonly NavigationItem[];
}

export type AsyncState<T> =
  | { status: "loading" }
  | { status: "error"; error: ApiError }
  | { status: "success"; data: T };
import type { ComponentType } from "react";

