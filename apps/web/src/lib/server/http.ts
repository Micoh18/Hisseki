import "server-only";
import { unstable_rethrow } from "next/navigation";

/**
 * Error envelope for every /api route (Contract B):
 * `{ error: { code, message } }` with a real HTTP status.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function errorResponse(status: number, code: string, message: string, headers?: HeadersInit): Response {
  return Response.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store", ...headers } });
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** Largest JSON body any route accepts. Files never travel through these routes. */
const MAX_JSON_BYTES = 16 * 1024;

/** Reads a JSON object body with a size cap. Throws ApiError on anything else. */
export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Send the body as application/json.");
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_JSON_BYTES) {
    throw new ApiError(413, "body_too_large", `The JSON body must be at most ${MAX_JSON_BYTES} bytes.`);
  }
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > MAX_JSON_BYTES) {
    throw new ApiError(413, "body_too_large", `The JSON body must be at most ${MAX_JSON_BYTES} bytes.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ApiError(400, "invalid_json", "The body is not valid JSON.");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new ApiError(400, "invalid_json", "The body must be a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

/**
 * Wraps a route handler: ApiError becomes its envelope, anything else a 500
 * whose details stay in the server log (never secrets, never request bodies).
 */
export function route<Args extends unknown[]>(
  name: string,
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args: Args) => {
    try {
      return await handler(...args);
    } catch (error) {
      // Next.js control flow (prerender bail-out, redirect, notFound) is not an API failure.
      unstable_rethrow(error);
      if (error instanceof ApiError) return errorResponse(error.status, error.code, error.message);
      console.error(`[api] ${name} failed:`, error instanceof Error ? error.message : error);
      return errorResponse(500, "internal_error", "Something went wrong on the server. Try again.");
    }
  };
}
