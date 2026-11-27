import type { Deal, FunnelRow, Stage } from "./types";
import { STAGES } from "./types";

export type Board = Record<Stage, Deal[]>;

/** Раскладывает сделки по колонкам канбана; внутри колонки порядок по position, затем по id. */
export function groupByStage(deals: Deal[]): Board {
  const board = Object.fromEntries(STAGES.map((s) => [s, [] as Deal[]])) as Board;
  for (const d of deals) board[d.stage]?.push(d);
  for (const s of STAGES) board[s].sort((a, b) => a.position - b.position || a.id - b.id);
  return board;
}

/**
 * Переносит сделку в колонку `stage` на место `index` (без учёта самой сделки; без index — в конец)
 * и пересчитывает position в затронутых колонках — так же, как это делает сервер.
 * Исходный массив не мутируется. Неизвестный id или «то же место» — возвращается тот же массив.
 */
export function moveDeal(deals: Deal[], id: number, stage: Stage, index?: number): Deal[] {
  const moving = deals.find((d) => d.id === id);
  if (!moving) return deals;
  const board = groupByStage(deals);
  const from = moving.stage;
  const rest = board[stage].filter((d) => d.id !== id);
  const at = index === undefined ? rest.length : Math.max(0, Math.min(index, rest.length));
  if (from === stage && board[from].findIndex((d) => d.id === id) === at) return deals;
  board[from] = board[from].filter((d) => d.id !== id);
  rest.splice(at, 0, { ...moving, stage });
  board[stage] = rest;
  return STAGES.flatMap((s) => board[s].map((d, i) => (d.position === i ? d : { ...d, position: i })));
}

/** Куда вставлять при сбросе на карточку: выше середины карточки — перед ней, ниже — после. */
export function dropIndex(column: Deal[], overId: number, after: boolean, draggedId: number): number {
  const rest = column.filter((d) => d.id !== draggedId);
  const i = rest.findIndex((d) => d.id === overId);
  return i === -1 ? rest.length : i + (after ? 1 : 0);
}

/** Сумма в рублях, без копеек, если они нулевые. Принимает строку-Decimal или число. */
export function formatMoney(value: string | number): string {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n);
}

export function columnTotal(deals: Deal[]): number {
  return deals.reduce((sum, d) => sum + Number(d.amount), 0);
}

/** Ширина столбика (0..100) относительно максимума; при нулевом максимуме — 0. */
export function barPercents(rows: FunnelRow[], key: "count" | "total_amount"): number[] {
  const values = rows.map((r) => Number(r[key]));
  const max = Math.max(0, ...values);
  return values.map((v) => (max > 0 ? Math.round((v / max) * 100) : 0));
}

export function formatRate(rate: number | null): string {
  return rate === null ? "—" : `${Math.round(rate * 1000) / 10}%`;
}

/** Проверяет и нормализует сумму из поля формы: "1 500,5" -> "1500.50"; null — если некорректна. */
export function parseAmount(input: string): string | null {
  const cleaned = input.replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Number(cleaned).toFixed(2);
}
