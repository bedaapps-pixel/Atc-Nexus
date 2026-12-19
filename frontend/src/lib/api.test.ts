import { describe, expect, it, vi } from "vitest";
import { mockFetch } from "@/test/utils";
import { ApiError, api, buildUrl, onUnauthorized } from "./api";

describe("api", () => {
  it("sends the CSRF token on unsafe methods and none on GET", async () => {
    const calls = mockFetch(() => ({ status: 200, body: { ok: true } }));
    await api("/thing");
    await api("/thing", { method: "POST", body: { a: 1 } });
    const get = calls.find((c) => c.url === "/api/v1/thing" && !c.init?.method?.startsWith("P"));
    const post = calls.find((c) => c.init?.method === "POST");
    expect((get?.init?.headers as Record<string, string>)["X-CSRFToken"]).toBeUndefined();
    expect((post?.init?.headers as Record<string, string>)["X-CSRFToken"]).toBe("token123");
    expect(post?.init?.body).toBe('{"a":1}');
  });

  it("raises ApiError with code, message and field errors", async () => {
    mockFetch(() => ({ status: 400, body: { code: "invalid", message: "username: bad", detail: { username: ["bad"] } } }));
    const err = (await api("/users/", { method: "POST", body: {} }).catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(err.fieldErrors).toEqual({ username: "bad" });
  });

  it("calls the unauthorized handler on 401 except for sign-in and the session probe", async () => {
    const handler = vi.fn();
    onUnauthorized(handler);
    mockFetch(() => ({ status: 401, body: { code: "not_authenticated", message: "x" } }));
    await api("/users/").catch(() => undefined);
    expect(handler).toHaveBeenCalledTimes(1);
    await api("/auth/login", { method: "POST", body: {} }).catch(() => undefined);
    await api("/auth/me").catch(() => undefined);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("reports a network failure clearly", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    const err = (await api("/x").catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe("network");
  });

  it("drops empty query values", () => {
    expect(buildUrl("/audit/", { page: 2, actor: "", result: undefined })).toBe("/api/v1/audit/?page=2");
  });
});
