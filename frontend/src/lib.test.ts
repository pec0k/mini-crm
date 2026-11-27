import { describe, expect, it } from "vitest";
import { barPercents, columnTotal, formatMoney, formatRate, groupByStage, moveDeal, parseAmount } from "./lib";
import type { Deal, FunnelRow } from "./types";

const deal = (id: number, stage: Deal["stage"], amount = "100"): Deal => ({
  id,
  title: `d${id}`,
  amount,
  stage,
  client_id: 1,
  client_name: "К",
  created_at: "",
  updated_at: "",
});

describe("groupByStage", () => {
  it("создаёт все колонки, даже пустые, и раскладывает сделки", () => {
    const b = groupByStage([deal(1, "new"), deal(2, "won"), deal(3, "new")]);
    expect(Object.keys(b)).toEqual(["new", "negotiation", "proposal", "won", "lost"]);
    expect(b.new.map((d) => d.id)).toEqual([1, 3]);
    expect(b.lost).toEqual([]);
  });
});

describe("moveDeal", () => {
  it("меняет стадию, не мутируя исходный массив", () => {
    const src = [deal(1, "new"), deal(2, "new")];
    const out = moveDeal(src, 1, "proposal");
    expect(out[0].stage).toBe("proposal");
    expect(src[0].stage).toBe("new");
    expect(out[1]).toBe(src[1]);
  });
  it("неизвестный id ничего не меняет", () => {
    const src = [deal(1, "new")];
    expect(moveDeal(src, 99, "won")).toEqual(src);
  });
});

describe("columnTotal / formatMoney", () => {
  it("суммирует строковые Decimal", () => {
    expect(columnTotal([deal(1, "new", "100.50"), deal(2, "new", "200")])).toBeCloseTo(300.5);
    expect(columnTotal([])).toBe(0);
  });
  it("форматирует и не падает на мусоре", () => {
    expect(formatMoney("1500")).toMatch(/1\s?500/);
    expect(formatMoney("abc")).toBe("—");
  });
});

describe("barPercents", () => {
  const rows: FunnelRow[] = [
    { stage: "new", count: 4, total_amount: "400" },
    { stage: "negotiation", count: 2, total_amount: "100" },
    { stage: "proposal", count: 0, total_amount: "0" },
    { stage: "won", count: 1, total_amount: "0" },
    { stage: "lost", count: 0, total_amount: "0" },
  ];
  it("нормирует относительно максимума", () => {
    expect(barPercents(rows, "count")).toEqual([100, 50, 0, 25, 0]);
    expect(barPercents(rows, "total_amount")).toEqual([100, 25, 0, 0, 0]);
  });
  it("все нули — нули, без деления на ноль", () => {
    expect(barPercents(rows.map((r) => ({ ...r, count: 0 })), "count")).toEqual([0, 0, 0, 0, 0]);
  });
});

describe("formatRate / parseAmount", () => {
  it("процент конверсии", () => {
    expect(formatRate(null)).toBe("—");
    expect(formatRate(0.5)).toBe("50%");
    expect(formatRate(0.3333)).toBe("33.3%");
  });
  it("разбор суммы из формы", () => {
    expect(parseAmount("1 500,5")).toBe("1500.50");
    expect(parseAmount("0")).toBe("0.00");
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("12.345")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });
});
