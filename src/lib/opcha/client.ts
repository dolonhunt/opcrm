// OP CHA — typed fetch wrapper for the client screens. All calls are
// same-origin so the session cookie rides along automatically.
export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    public detail?: string
  ) {
    super(code);
  }
}

export async function api<T>(
  path: string,
  opts?: { method?: string; json?: unknown; signal?: AbortSignal }
): Promise<T> {
  const { method = "GET", json, signal } = opts ?? {};
  const res = await fetch(`/api/opcha${path}`, {
    method,
    credentials: "same-origin",
    signal,
    headers: json !== undefined ? { "content-type": "application/json" } : undefined,
    body: json !== undefined ? JSON.stringify(json) : undefined,
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* non-json body */
  }
  if (!res.ok) {
    const body = (data ?? {}) as { error?: string; detail?: string };
    throw new ApiClientError(res.status, body.error ?? `http_${res.status}`, body.detail);
  }
  return data as T;
}
