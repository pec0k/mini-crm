export type Stage = "new" | "negotiation" | "proposal" | "won" | "lost";

export const STAGES: Stage[] = ["new", "negotiation", "proposal", "won", "lost"];

export const STAGE_LABELS: Record<Stage, string> = {
  new: "Новая",
  negotiation: "Переговоры",
  proposal: "КП",
  won: "Выиграна",
  lost: "Проиграна",
};

export interface User {
  id: number;
  email: string;
  name: string;
}

export interface Client {
  id: number;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  created_at: string;
}

export type ClientInput = Pick<Client, "name"> & Partial<Pick<Client, "company" | "email" | "phone">>;

export interface Deal {
  id: number;
  title: string;
  /** Decimal приходит строкой, например "1000.50" */
  amount: string;
  stage: Stage;
  /** Порядок внутри колонки, 0 — сверху */
  position: number;
  client_id: number;
  client_name: string;
  created_at: string;
  updated_at: string;
}

export interface DealInput {
  title: string;
  amount: string;
  client_id: number;
  stage?: Stage;
}

export interface Task {
  id: number;
  deal_id: number;
  title: string;
  due_date: string | null;
  done: boolean;
}

export interface Comment {
  id: number;
  deal_id: number;
  author_id: number;
  text: string;
  created_at: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface FunnelRow {
  stage: Stage;
  count: number;
  total_amount: string;
}

export interface FunnelReport {
  stages: FunnelRow[];
  total_deals: number;
  open_amount: string;
  won_amount: string;
  win_rate: number | null;
}

export interface ImportResult {
  created: number;
  skipped: number;
  errors: { row: number; message: string }[];
}

export interface Webhook {
  url: string | null;
  secret: string | null;
}
