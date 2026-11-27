/**
 * Демо-режим без сервера (для GitHub Pages): те же методы, что у настоящего api,
 * но данные лежат в localStorage браузера. Включается сборкой с VITE_DEMO=1.
 */
import type { Client, Comment, Deal, FunnelReport, Stage, Task, User, Webhook } from "./types";
import { STAGES } from "./types";

interface State {
  clients: Client[];
  deals: Deal[];
  tasks: Task[];
  comments: Comment[];
  seq: number;
  webhook: Webhook;
}

const KEY = "mini-crm-demo-v1";
const now = () => new Date().toISOString();
const user: User = { id: 1, email: "demo@example.com", name: "Демо-менеджер" };

function seed(): State {
  const names: [string, string][] = [
    ["Анна Петрова", "ООО Ромашка"],
    ["Игорь Смирнов", "ИП Смирнов"],
    ["Мария Орлова", "Студия Лотос"],
    ["Денис Кузнецов", "Кузнецов и Ко"],
  ];
  const clients: Client[] = names.map(([name, company], i) => ({
    id: i + 1,
    name,
    company,
    email: `client${i + 1}@example.com`,
    phone: `+7 900 000-00-0${i + 1}`,
    created_at: now(),
  }));
  const d: [string, string, Stage, number][] = [
    ["Сайт для кафе", "80000", "new", 1],
    ["Telegram-бот записи", "45000", "new", 3],
    ["CRM для салона", "120000", "negotiation", 3],
    ["Редизайн лендинга", "60000", "proposal", 2],
    ["Автоворонка в чате", "95000", "won", 1],
    ["Парсер конкурентов", "30000", "lost", 4],
  ];
  const pos: Record<string, number> = {};
  const deals: Deal[] = d.map(([title, amount, stage, cid], i) => {
    const position = (pos[stage] = (pos[stage] ?? -1) + 1);
    return {
      id: i + 1, title, amount, stage, position, client_id: cid,
      client_name: clients[cid - 1].name, created_at: now(), updated_at: now(),
    };
  });
  return {
    clients, deals, seq: 100, webhook: { url: null, secret: null },
    tasks: [{ id: 1, deal_id: 3, title: "Отправить коммерческое предложение", due_date: null, done: false }],
    comments: [{ id: 1, deal_id: 3, author_id: 1, text: "Клиент просит скидку 10%", created_at: now() }],
  };
}

let state: State = (() => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch { /* ignore */ }
  return seed();
})();
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
};
const nid = () => ++state.seq;
const fail = (msg: string): never => { throw new Error(msg); };
const ok = async <T,>(v: T): Promise<T> => { save(); return structuredClone(v); };
const page = <T,>(items: T[], p: { page?: number; page_size?: number }) => {
  const size = p.page_size ?? 50, n = p.page ?? 1;
  return { items: items.slice((n - 1) * size, n * size), total: items.length, page: n, page_size: size };
};
const has = (s: string | null | undefined, q: string) => (s ?? "").toLowerCase().includes(q.toLowerCase());
const renumber = (stage: Stage) =>
  state.deals.filter((x) => x.stage === stage).sort((a, b) => a.position - b.position).forEach((x, i) => (x.position = i));

export const tokenStore = { get: () => "demo", set: (_t: string | null) => {} };
export const refreshSession = async () => true;
export const setUnauthorizedHandler = (_fn: () => void) => {};

export const demoApi = {
  register: async () => user,
  login: async () => ({ access_token: "demo" }),
  logout: async () => {},
  forgotPassword: async () => ({ detail: "Демо-режим: письма не отправляются" }),
  resetPassword: async () => {},
  me: async () => user,

  listClients: async (p: { q?: string; page?: number; page_size?: number } = {}) =>
    ok(page(state.clients.filter((c) => !p.q || has(c.name, p.q) || has(c.company, p.q) || has(c.email, p.q)), p)),
  createClient: async (c: { name: string; company?: string | null; email?: string | null; phone?: string | null }) => {
    const row: Client = { id: nid(), name: c.name, company: c.company ?? null, email: c.email ?? null, phone: c.phone ?? null, created_at: now() };
    state.clients.unshift(row);
    return ok(row);
  },
  updateClient: async (id: number, c: Partial<Client>) => {
    const row = state.clients.find((x) => x.id === id) ?? fail("Клиент не найден");
    Object.assign(row, c);
    state.deals.filter((x) => x.client_id === id).forEach((x) => (x.client_name = row.name));
    return ok(row);
  },
  deleteClient: async (id: number) => {
    state.clients = state.clients.filter((x) => x.id !== id);
    state.deals = state.deals.filter((x) => x.client_id !== id);
    return ok(undefined);
  },
  exportClients: async (): Promise<Blob> => {
    const rows = state.clients.map((c) => [c.name, c.company ?? "", c.email ?? "", c.phone ?? ""].join(","));
    return new Blob([["name,company,email,phone", ...rows].join("\n")], { type: "text/csv" });
  },
  importClients: async () => ({ created: 0, skipped: 0, errors: [{ row: 0, message: "В демо-режиме импорт отключён" }] }),

  listDeals: async (p: { q?: string; client_id?: number; stage?: Stage; page?: number; page_size?: number } = {}) =>
    ok(page(
      state.deals
        .filter((d) => (!p.q || has(d.title, p.q) || has(d.client_name, p.q)) && (!p.client_id || d.client_id === p.client_id) && (!p.stage || d.stage === p.stage))
        .sort((a, b) => a.position - b.position),
      { page_size: 200, ...p },
    )),
  createDeal: async (d: { title: string; amount: string; client_id: number; stage?: Stage }) => {
    const client = state.clients.find((c) => c.id === d.client_id) ?? fail("Клиент не найден");
    const stage = d.stage ?? "new";
    const row: Deal = {
      id: nid(), title: d.title, amount: d.amount, stage, position: state.deals.filter((x) => x.stage === stage).length,
      client_id: client.id, client_name: client.name, created_at: now(), updated_at: now(),
    };
    state.deals.push(row);
    return ok(row);
  },
  updateDeal: async (id: number, d: Partial<Deal>) => {
    const row = state.deals.find((x) => x.id === id) ?? fail("Сделка не найдена");
    Object.assign(row, d, { updated_at: now() });
    return ok(row);
  },
  moveDeal: async (id: number, stage: Stage, position?: number) => {
    const row = state.deals.find((x) => x.id === id) ?? fail("Сделка не найдена");
    const from = row.stage;
    const col = state.deals.filter((x) => x.stage === stage && x.id !== id).sort((a, b) => a.position - b.position);
    col.splice(position ?? col.length, 0, row);
    row.stage = stage;
    col.forEach((x, i) => (x.position = i));
    if (from !== stage) renumber(from);
    row.updated_at = now();
    return ok(row);
  },
  deleteDeal: async (id: number) => {
    state.deals = state.deals.filter((x) => x.id !== id);
    return ok(undefined);
  },

  listTasks: async (dealId: number) => ok(state.tasks.filter((t) => t.deal_id === dealId)),
  createTask: async (dealId: number, title: string) => {
    const t: Task = { id: nid(), deal_id: dealId, title, due_date: null, done: false };
    state.tasks.push(t);
    return ok(t);
  },
  toggleTask: async (_dealId: number, id: number, done: boolean) => {
    const t = state.tasks.find((x) => x.id === id) ?? fail("Задача не найдена");
    t.done = done;
    return ok(t);
  },
  listComments: async (dealId: number) => ok(state.comments.filter((c) => c.deal_id === dealId)),
  createComment: async (dealId: number, text: string) => {
    const c: Comment = { id: nid(), deal_id: dealId, author_id: 1, text, created_at: now() };
    state.comments.push(c);
    return ok(c);
  },

  funnel: async (): Promise<FunnelReport> => {
    const stages = STAGES.map((stage) => {
      const ds = state.deals.filter((d) => d.stage === stage);
      return { stage, count: ds.length, total_amount: ds.reduce((s, d) => s + Number(d.amount), 0).toFixed(2) };
    });
    const amount = (s: Stage) => Number(stages.find((x) => x.stage === s)!.total_amount);
    const won = stages.find((x) => x.stage === "won")!.count, lost = stages.find((x) => x.stage === "lost")!.count;
    return {
      stages, total_deals: state.deals.length,
      open_amount: (amount("new") + amount("negotiation") + amount("proposal")).toFixed(2),
      won_amount: amount("won").toFixed(2),
      win_rate: won + lost ? won / (won + lost) : null,
    };
  },

  getWebhook: async () => ok(state.webhook),
  setWebhook: async (url: string | null, regenerateSecret = false) => {
    state.webhook = { url, secret: url ? (regenerateSecret || !state.webhook.secret ? "demo-secret-" + nid() : state.webhook.secret) : null };
    return ok(state.webhook);
  },
};
