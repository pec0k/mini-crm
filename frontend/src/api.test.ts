import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, buildQuery, errorMessage } from "./api";

describe("buildQuery", () => {
  it("пропускает пустые значения и кодирует остальные", () => {
    expect(buildQuery({ q: "а б", page: 2, stage: undefined, x: "" })).toBe("?q=%D0%B0+%D0%B1&page=2");
    expect(buildQuery({})).toBe("");
  });
});

describe("errorMessage", () => {
  it("строка detail", () => expect(errorMessage({ detail: "Нет" }, "f")).toBe("Нет"));
  it("список ошибок валидации", () =>
    expect(errorMessage({ detail: [{ msg: "a" }, { msg: "b" }] }, "f")).toBe("a; b"));
  it("fallback", () => expect(errorMessage(null, "f")).toBe("f"));
});

describe("request", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("кидает ApiError с сообщением сервера", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => ({ detail: "Email уже зарегистрирован" }) }));
    const { api } = await import("./api");
    await expect(api.register("a@b.c", "A", "12345678")).rejects.toMatchObject({ status: 409, message: "Email уже зарегистрирован" });
    await expect(api.register("a@b.c", "A", "12345678")).rejects.toBeInstanceOf(ApiError);
  });
});
