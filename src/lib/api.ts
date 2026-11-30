import "server-only";
import { NextResponse } from "next/server";
import { getSession, type Session } from "./session";
import type { ErrorCode } from "./types";
import { ERROR_CODES } from "./types";

/** API errors carry a code only; the client renders the translated text (I18N-12). */
export function apiError(code: ErrorCode, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json({ code, ...extra }, { status });
}

const STATUS: Partial<Record<ErrorCode, number>> = {
  FORBIDDEN: 403,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  BOOKING_CONFLICT: 409,
  LAST_ADMIN: 409,
  EMAIL_TAKEN: 409,
};

/** Map a Postgres / PostgREST error to an API error response. */
export function dbError(err: { code?: string; message?: string } | null | undefined) {
  if (!err) return apiError("UNKNOWN", 500);
  if (err.code === "23P01") return apiError("BOOKING_CONFLICT", 409);
  // A deadlock that survived retries is still contention over the same slot.
  if (err.code === "40P01") return apiError("BOOKING_CONFLICT", 409);
  if (err.code === "P0001" && err.message && (ERROR_CODES as readonly string[]).includes(err.message)) {
    const code = err.message as ErrorCode;
    return apiError(code, STATUS[code] ?? 422);
  }
  if (err.code === "42501") return apiError("FORBIDDEN", 403);
  if (err.code === "23505") return apiError("EMAIL_TAKEN", 409);
  if (err.code === "PGRST116") return apiError("NOT_FOUND", 404);
  if (err.code === "23514" || err.code === "22P02" || err.code === "22007") return apiError("VALIDATION", 422);
  console.error("Unexpected database error", err);
  return apiError("UNKNOWN", 500);
}

/**
 * Concurrent inserts that collide on the exclusion constraint can abort the
 * loser with a deadlock (40P01) instead of 23P01. Retrying makes it see the
 * committed winner and report BOOKING_CONFLICT (or succeed if the winner rolled back).
 */
export async function withDeadlockRetry<T extends { error: { code?: string } | null }>(op: () => PromiseLike<T>, attempts = 3): Promise<T> {
  let res = await op();
  for (let i = 1; i < attempts && (res.error?.code === "40P01" || res.error?.code === "40001"); i++) {
    await new Promise((r) => setTimeout(r, 20 * i + Math.random() * 30));
    res = await op();
  }
  return res;
}

type Guard = { ok: true; session: Session } | { ok: false; response: NextResponse };

/** Any active user. */
export async function requireUser(): Promise<Guard> {
  const session = await getSession();
  if (!session) return { ok: false, response: apiError("UNAUTHORIZED", 401) };
  return { ok: true, session };
}

/** Admin-only endpoints: members get 403 from the server (FR-1.3). */
export async function requireAdmin(): Promise<Guard> {
  const g = await requireUser();
  if (!g.ok) return g;
  if (g.session.user.role !== "admin") return { ok: false, response: apiError("FORBIDDEN", 403) };
  return g;
}

export async function readJson<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}
