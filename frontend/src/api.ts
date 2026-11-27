import type {
  Client,
  ClientInput,
  Comment,
  Deal,
  DealInput,
  FunnelReport,
  Page,
  Stage,
  Task,
  User,
} from "./types";

const TOKEN_KEY = "minicrm_token";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

/** Достаёт читаемое сообщение из ответа FastAPI (detail — строка или список ошибок валидации). */
export function errorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "detail" in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d)) {
      return d.map((e) => (e && typeof e === "object" && "msg" in e ? String((e as { msg: unknown }).msg) : "")).filter(Boolean).join("; ") || fallback;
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

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (res.status === 204) return undefined as T;
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiError(res.status, errorMessage(data, `Ошибка ${res.status}`));
  }
  return data as T;
}

export const api = {
  register: (email: string, name: string, password: string) =>
    request<User>("POST", "/auth/register", { email, name, password }),
  login: (email: string, password: string) =>
    request<{ access_token: string }>("POST", "/auth/login", { email, password }),
  me: () => request<User>("GET", "/auth/me"),

  listClients: (p: { q?: string; page?: number; page_size?: number } = {}) =>
    request<Page<Client>>("GET", `/clients${buildQuery(p)}`),
  createClient: (c: ClientInput) => request<Client>("POST", "/clients", c),
  updateClient: (id: number, c: Partial<ClientInput>) => request<Client>("PATCH", `/clients/${id}`, c),
  deleteClient: (id: number) => request<void>("DELETE", `/clients/${id}`),

  listDeals: (p: { q?: string; client_id?: number; stage?: Stage; page?: number; page_size?: number } = {}) =>
    request<Page<Deal>>("GET", `/deals${buildQuery({ page_size: 200, ...p })}`),
  createDeal: (d: DealInput) => request<Deal>("POST", "/deals", d),
  updateDeal: (id: number, d: Partial<DealInput>) => request<Deal>("PATCH", `/deals/${id}`, d),
  changeStage: (id: number, stage: Stage) => request<Deal>("PATCH", `/deals/${id}/stage`, { stage }),
  deleteDeal: (id: number) => request<void>("DELETE", `/deals/${id}`),

  listTasks: (dealId: number) => request<Task[]>("GET", `/deals/${dealId}/tasks`),
  createTask: (dealId: number, title: string) => request<Task>("POST", `/deals/${dealId}/tasks`, { title }),
  toggleTask: (dealId: number, id: number, done: boolean) =>
    request<Task>("PATCH", `/deals/${dealId}/tasks/${id}`, { done }),
  listComments: (dealId: number) => request<Comment[]>("GET", `/deals/${dealId}/comments`),
  createComment: (dealId: number, text: string) => request<Comment>("POST", `/deals/${dealId}/comments`, { text }),

  funnel: () => request<FunnelReport>("GET", "/reports/funnel"),
};
