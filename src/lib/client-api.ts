"use client";
import type { ErrorCode } from "./types";

export class ApiError extends Error {
  constructor(public code: ErrorCode, public status: number, public fields?: string[]) {
    super(code);
  }
}

/**
 * fetch wrapper for our JSON API. Throws ApiError with the server's error
 * code; render it with t(`errors.${code}`) (I18N-12).
 */
export async function api<T = unknown>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? (init?.body ? "POST" : "GET"),
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError("UNKNOWN", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data.code as ErrorCode) ?? "UNKNOWN", res.status, data.fields);
  return data as T;
}

export function errorCode(e: unknown): ErrorCode {
  return e instanceof ApiError ? e.code : "UNKNOWN";
}
