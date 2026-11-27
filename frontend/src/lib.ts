import type { Deal, FunnelRow, Stage } from "./types";
import { STAGES } from "./types";

export type Board = Record<Stage, Deal[]>;

/** Раскладывает сделки по колонкам канбана (порядок внутри колонки сохраняется). */
export function groupByStage(deals: Deal[]): Board {
  const board = Object.fromEntries(STAGES.map((s) => [s, [] as Deal[]])) as Board;
  for (const d of deals) board[d.stage]?.push(d);
  return board;
}

/** Переносит сделку в другую стадию, не мутируя исходный массив. Неизвестный id — без изменений. */
export function moveDeal(deals: Deal[], id: number, stage: Stage): Deal[] {
  return deals.map((d) => (d.id === id && d.stage !== stage ? { ...d, stage } : d));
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
