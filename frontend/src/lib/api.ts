/** Thin fetch wrapper: same-origin session cookie, CSRF header, uniform errors. */

export class ApiError extends Error {
  status: number;
  code: string;
  detail: unknown;

  constructor(status: number, code: string, message: string, detail?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }

  /** Field errors from a 400 body: { field: ["message"] }. */
  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    if (this.status === 400 && this.detail && typeof this.detail === "object") {
      for (const [k, v] of Object.entries(this.detail as Record<string, unknown>)) {
        out[k] = Array.isArray(v) ? String(v[0]) : String(v);
      }
    }
    return out;
  }
}

export type Query = Record<string, string | number | boolean | readonly string[] | undefined | null>;
type Options = { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown; query?: Query; signal?: AbortSignal };

const BASE = "/api/v1";
let unauthorizedHandler: (() => void) | null = null;

export function onUnauthorized(handler: () => void) {
  unauthorizedHandler = handler;
}

function readCookie(name: string): string | undefined {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : undefined;
}

async function ensureCsrf(): Promise<string> {
  let token = readCookie("nexus_csrf");
  if (!token) {
    await fetch(`${BASE}/auth/csrf`, { credentials: "same-origin" });
    token = readCookie("nexus_csrf");
  }
  return token ?? "";
}

export function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (Array.isArray(v)) v.forEach((item) => params.append(k, item));
    else if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  }
  const qs = params.toString();
  return `${BASE}${path}${qs ? `?${qs}` : ""}`;
}

export async function api<T>(path: string, { method = "GET", body, query, signal }: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") headers["X-CSRFToken"] = await ensureCsrf();
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      credentials: "same-origin",
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, "network", "Cannot reach the server. Check the connection and try again.");
  }

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const code = data?.code ?? "error";
    const message = data?.message ?? `Request failed (${response.status}).`;
    if (response.status === 401 && unauthorizedHandler && !path.startsWith("/auth/login") && path !== "/auth/me") unauthorizedHandler();
    throw new ApiError(response.status, code, message, data?.detail);
  }
  return data as T;
}
