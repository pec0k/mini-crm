import { describe, expect, it } from "vitest";
import { barPercents, columnTotal, dropIndex, formatMoney, formatRate, groupByStage, moveDeal, parseAmount } from "./lib";
import type { Deal, FunnelRow } from "./types";

const deal = (id: number, stage: Deal["stage"], amount = "100", position = id): Deal => ({
  id,
  title: `d${id}`,
  amount,
  stage,
  position,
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
  const ids = (deals: Deal[], stage: Deal["stage"]) => groupByStage(deals)[stage].map((d) => d.id);

  it("меняет стадию, не мутируя исходный массив", () => {
    const src = [deal(1, "new"), deal(2, "new")];
    const out = moveDeal(src, 1, "proposal");
    expect(out.find((d) => d.id === 1)?.stage).toBe("proposal");
    expect(src[0].stage).toBe("new");
    expect(src[0].position).toBe(1);
  });
  it("неизвестный id и то же место ничего не меняют", () => {
    const src = [deal(1, "new", "1", 0), deal(2, "new", "1", 1)];
    expect(moveDeal(src, 99, "won")).toBe(src);
    expect(moveDeal(src, 2, "new", 1)).toBe(src);
  });
  it("вставляет на нужную позицию в другой колонке и уплотняет позиции", () => {
    const src = [deal(1, "new", "1", 0), deal(2, "new", "1", 1), deal(3, "new", "1", 2), deal(4, "won", "1", 0), deal(5, "won", "1", 1)];
    const out = moveDeal(src, 2, "won", 1);
    expect(ids(out, "won")).toEqual([4, 2, 5]);
    expect(ids(out, "new")).toEqual([1, 3]);
    expect(groupByStage(out).new.map((d) => d.position)).toEqual([0, 1]);
    expect(groupByStage(out).won.map((d) => d.position)).toEqual([0, 1, 2]);
  });
  it("переупорядочивает внутри колонки (индекс считается без самой карточки)", () => {
    const src = [deal(1, "new", "1", 0), deal(2, "new", "1", 1), deal(3, "new", "1", 2)];
    expect(ids(moveDeal(src, 3, "new", 0), "new")).toEqual([3, 1, 2]);
    expect(ids(moveDeal(src, 1, "new", 2), "new")).toEqual([2, 3, 1]);
    expect(ids(moveDeal(src, 1, "new", 99), "new")).toEqual([2, 3, 1]); // обрезается до края
  });
  it("без index — в конец колонки", () => {
    const src = [deal(1, "new", "1", 0), deal(2, "won", "1", 0), deal(3, "won", "1", 1)];
    expect(ids(moveDeal(src, 1, "won"), "won")).toEqual([2, 3, 1]);
  });
});

describe("dropIndex", () => {
  const col = [deal(1, "new", "1", 0), deal(2, "new", "1", 1), deal(3, "new", "1", 2)];
  it("до/после карточки", () => {
    expect(dropIndex(col, 2, false, 99)).toBe(1);
    expect(dropIndex(col, 2, true, 99)).toBe(2);
  });
  it("учитывает, что перетаскиваемая карточка уже вынута из колонки", () => {
    expect(dropIndex(col, 3, true, 1)).toBe(2); // [2,3] -> после 3 = индекс 2
    expect(dropIndex(col, 2, false, 1)).toBe(0);
  });
  it("неизвестная карточка — в конец", () => {
    expect(dropIndex(col, 42, false, 99)).toBe(3);
  });
});

describe("groupByStage порядок", () => {
  it("сортирует по position", () => {
    const b = groupByStage([deal(1, "new", "1", 2), deal(2, "new", "1", 0), deal(3, "new", "1", 1)]);
    expect(b.new.map((d) => d.id)).toEqual([2, 3, 1]);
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
