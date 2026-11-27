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
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => ({ detail: "Email уже зарегистрирован" }) }));
    const { api } = await import("./api");
    await expect(api.register("a@b.c", "A", "12345678")).rejects.toMatchObject({ status: 409, message: "Email уже зарегистрирован" });
    await expect(api.register("a@b.c", "A", "12345678")).rejects.toBeInstanceOf(ApiError);
  });
});

describe("сессия", () => {
  afterEach(() => vi.unstubAllGlobals());
  const json = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });

  it("при 401 обновляет токен через refresh и повторяет запрос", async () => {
    const { api, tokenStore } = await import("./api");
    tokenStore.set("old");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(401, { detail: "x" }))
      .mockResolvedValueOnce(json(200, { access_token: "new" }))
      .mockResolvedValueOnce(json(200, { id: 1, email: "a@b.c", name: "A" }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await api.me()).id).toBe(1);
    expect(fetchMock.mock.calls[1][0]).toBe("/api/auth/refresh");
    expect((fetchMock.mock.calls[2][1] as RequestInit).headers).toMatchObject({ Authorization: "Bearer new" });
    expect(tokenStore.get()).toBe("new");
  });

  it("если refresh не удался — вызывает обработчик выхода", async () => {
    const { api, setUnauthorizedHandler, tokenStore } = await import("./api");
    tokenStore.set("old");
    const out = vi.fn();
    setUnauthorizedHandler(out);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json(401, {})).mockResolvedValueOnce(json(401, {})).mockResolvedValue(json(401, {})));
    await expect(api.listClients()).rejects.toMatchObject({ status: 401 });
    expect(out).toHaveBeenCalled();
    expect(tokenStore.get()).toBeNull();
  });

  it("moveDeal шлёт position только когда он указан", async () => {
    const { api } = await import("./api");
    const fetchMock = vi.fn().mockResolvedValue(json(200, {}));
    vi.stubGlobal("fetch", fetchMock);
    await api.moveDeal(1, "won");
    await api.moveDeal(1, "won", 0);
    expect((fetchMock.mock.calls[0][1] as RequestInit).body).toBe('{"stage":"won"}');
    expect((fetchMock.mock.calls[1][1] as RequestInit).body).toBe('{"stage":"won","position":0}');
  });
});
