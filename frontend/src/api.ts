import type {
  Client,
  ClientInput,
  Comment,
  Deal,
  DealInput,
  FunnelReport,
  ImportResult,
  Page,
  Stage,
  Task,
  User,
  Webhook,
} from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Access-токен живёт только в памяти страницы (не в localStorage): XSS не может его украсть
 * «на потом». Долгая сессия держится на refresh-токене в HttpOnly-cookie, который JS не видит.
 */
let accessToken: string | null = null;
export const tokenStore = {
  get: () => accessToken,
  set: (t: string | null) => {
    accessToken = t;
  },
};

/** Достаёт читаемое сообщение из ответа FastAPI (detail — строка или список ошибок валидации). */
export function errorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "detail" in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d)) {
      return (
        d
          .map((e) => (e && typeof e === "object" && "msg" in e ? String((e as { msg: unknown }).msg) : ""))
          .filter(Boolean)
          .join("; ") || fallback
      );
    }
  }
  return fallback;
}

export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function parse(res: Response): Promise<unknown> {
  return res.status === 204 ? null : await res.json().catch(() => null);
}

async function send(method: string, path: string, body: BodyInit | undefined, json: boolean): Promise<Response> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (json && body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(`/api${path}`, { method, headers, body, credentials: "same-origin" });
}

const NO_REFRESH = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout", "/auth/forgot-password", "/auth/reset-password"];

let refreshing: Promise<boolean> | null = null;

/** Обновляет access-токен по refresh-cookie. Параллельные вызовы делят один запрос. */
export function refreshSession(): Promise<boolean> {
  if (import.meta.env.VITE_DEMO) return Promise.resolve(true);
  refreshing ??= (async () => {
    try {
      const res = await fetch("/api/auth/refresh", { method: "POST", credentials: "same-origin" });
      if (!res.ok) {
        accessToken = null;
        return false;
      }
      accessToken = ((await res.json()) as { access_token: string }).access_token;
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function raw(method: string, path: string, body?: BodyInit, json = true): Promise<Response> {
  let res = await send(method, path, body, json);
  // access-токен короткий: при 401 тихо обновляем сессию и повторяем запрос один раз
  if (res.status === 401 && !NO_REFRESH.includes(path) && (await refreshSession())) {
    res = await send(method, path, body, json);
  }
  if (!res.ok) {
    const data = await parse(res);
    if (res.status === 401 && !NO_REFRESH.includes(path)) onUnauthorized();
    throw new ApiError(res.status, errorMessage(data, `Ошибка ${res.status}`));
  }
  return res;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await raw(method, path, body === undefined ? undefined : JSON.stringify(body));
  return (await parse(res)) as T;
}

const realApi = {
  register: (email: string, name: string, password: string) =>
    request<User>("POST", "/auth/register", { email, name, password }),
  login: async (email: string, password: string) => {
    const t = await request<{ access_token: string }>("POST", "/auth/login", { email, password });
    accessToken = t.access_token;
    return t;
  },
  logout: async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
    accessToken = null;
  },
  forgotPassword: (email: string) => request<{ detail: string }>("POST", "/auth/forgot-password", { email }),
  resetPassword: (token: string, password: string) =>
    request<void>("POST", "/auth/reset-password", { token, password }),
  me: () => request<User>("GET", "/auth/me"),

  listClients: (p: { q?: string; page?: number; page_size?: number } = {}) =>
    request<Page<Client>>("GET", `/clients${buildQuery(p)}`),
  createClient: (c: ClientInput) => request<Client>("POST", "/clients", c),
  updateClient: (id: number, c: Partial<ClientInput>) => request<Client>("PATCH", `/clients/${id}`, c),
  deleteClient: (id: number) => request<void>("DELETE", `/clients/${id}`),
  exportClients: async (): Promise<Blob> => (await raw("GET", "/clients/export.csv")).blob(),
  importClients: async (file: File): Promise<ImportResult> => {
    const form = new FormData();
    form.append("file", file);
    return (await parse(await raw("POST", "/clients/import", form, false))) as ImportResult;
  },

  listDeals: (p: { q?: string; client_id?: number; stage?: Stage; page?: number; page_size?: number } = {}) =>
    request<Page<Deal>>("GET", `/deals${buildQuery({ page_size: 200, ...p })}`),
  createDeal: (d: DealInput) => request<Deal>("POST", "/deals", d),
  updateDeal: (id: number, d: Partial<Omit<DealInput, "stage">>) => request<Deal>("PATCH", `/deals/${id}`, d),
  /** position — индекс в целевой колонке без самой сделки; не указан — в конец */
  moveDeal: (id: number, stage: Stage, position?: number) =>
    request<Deal>("PATCH", `/deals/${id}/stage`, position === undefined ? { stage } : { stage, position }),
  deleteDeal: (id: number) => request<void>("DELETE", `/deals/${id}`),

  listTasks: (dealId: number) => request<Task[]>("GET", `/deals/${dealId}/tasks`),
  createTask: (dealId: number, title: string) => request<Task>("POST", `/deals/${dealId}/tasks`, { title }),
  toggleTask: (dealId: number, id: number, done: boolean) =>
    request<Task>("PATCH", `/deals/${dealId}/tasks/${id}`, { done }),
  listComments: (dealId: number) => request<Comment[]>("GET", `/deals/${dealId}/comments`),
  createComment: (dealId: number, text: string) => request<Comment>("POST", `/deals/${dealId}/comments`, { text }),

  funnel: () => request<FunnelReport>("GET", "/reports/funnel"),

  getWebhook: () => request<Webhook>("GET", "/webhook"),
  setWebhook: (url: string | null, regenerateSecret = false) =>
    request<Webhook>("PUT", "/webhook", { url, regenerate_secret: regenerateSecret }),
};

import * as demo from "./demoApi";

/** Сборка с VITE_DEMO=1 (GitHub Pages) работает без сервера на данных в браузере. */
export const api: typeof realApi = import.meta.env.VITE_DEMO ? (demo.demoApi as unknown as typeof realApi) : realApi;
