import { NextResponse } from "next/server";
import { isProtocolError } from "@/lib/protocol/errors";

export function json<T>(body: T, status = 200): NextResponse {
  return NextResponse.json(body, { status });
}

export async function readBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    return {} as T;
  }
}

export function fail(error: unknown): NextResponse {
  if (isProtocolError(error)) {
    const status = error.code === "NOT_FOUND" ? 404 : 400;
    return json({ ok: false, message: error.message, code: error.code }, status);
  }
  console.error(error);
  return json({ ok: false, message: "Reintentando… vuelve a intentarlo en un momento." }, 500);
}
