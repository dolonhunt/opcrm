// OP CHA — shared API helpers: consistent error envelope for every route.
import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public detail?: string
  ) {
    super(code);
  }
}

export function ok(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

/** Wrap a route handler: ApiError -> status/code, ZodError -> 422, else 500. */
export function fail(e: unknown) {
  if (e instanceof ApiError) {
    return NextResponse.json({ error: e.code, detail: e.detail }, { status: e.status });
  }
  if (e instanceof ZodError) {
    const first = e.issues[0];
    return NextResponse.json(
      { error: "invalid", detail: first ? `${first.path.join(".")}: ${first.message}` : "invalid" },
      { status: 422 }
    );
  }
  console.error("[opcha] unhandled:", e);
  // TEMP DEBUG: include the message so the live failure is diagnosable
  return NextResponse.json({ error: "server", detail: String(e).slice(0, 400) }, { status: 500 });
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, "invalid_json");
  }
}
