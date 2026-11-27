import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { dataTransfer, mkDeal } from "../testUtils";
import Board from "./Board";

vi.mock("../api", () => ({
  api: { listDeals: vi.fn(), moveDeal: vi.fn(), listClients: vi.fn(), listTasks: vi.fn(), listComments: vi.fn() },
}));
const m = vi.mocked(api);
const page = (items: ReturnType<typeof mkDeal>[]) => ({ items, total: items.length, page: 1, page_size: 100 });
const column = (name: string) => screen.getByRole("region", { name: `Колонка ${name}` });
const titles = (el: HTMLElement) => within(el).queryAllByRole("article").map((a) => within(a).getByRole("button").textContent);

beforeEach(() => {
  vi.resetAllMocks();
  m.listClients.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 100 });
  m.listTasks.mockResolvedValue([]);
  m.listComments.mockResolvedValue([]);
});

describe("Board", () => {
  it("пока грузится — скелетоны", () => {
    m.listDeals.mockReturnValue(new Promise(() => {}));
    render(<Board />);
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
  });

  it("пустое состояние, если сделок нет", async () => {
    m.listDeals.mockResolvedValue(page([]));
    render(<Board />);
    expect(await screen.findByText("Пока нет ни одной сделки")).toBeInTheDocument();
  });

  it("ошибка загрузки с кнопкой «Повторить»", async () => {
    m.listDeals.mockRejectedValueOnce(new Error("Сеть недоступна")).mockResolvedValueOnce(page([mkDeal(1, "new")]));
    render(<Board />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Сеть недоступна");
    await userEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await screen.findByText("Сделка 1")).toBeInTheDocument();
  });

  it("раскладывает карточки по колонкам в порядке position", async () => {
    m.listDeals.mockResolvedValue(page([mkDeal(1, "new", 1), mkDeal(2, "new", 0), mkDeal(3, "won", 0)]));
    render(<Board />);
    await screen.findByText("Сделка 3");
    expect(titles(column("Новая")).map((t) => t?.slice(0, 8))).toEqual(["Сделка 2", "Сделка 1"]);
    expect(titles(column("Выиграна"))).toHaveLength(1);
  });

  it("смена стадии через select: сразу двигает и вызывает api", async () => {
    m.listDeals.mockResolvedValue(page([mkDeal(1, "new")]));
    m.moveDeal.mockResolvedValue(mkDeal(1, "won") as never);
    render(<Board />);
    await userEvent.selectOptions(await screen.findByLabelText("Стадия сделки Сделка 1"), "won");
    expect(m.moveDeal).toHaveBeenCalledWith(1, "won", undefined);
    expect(titles(column("Выиграна"))).toHaveLength(1);
  });

  it("drag-and-drop на колонку и откат при ошибке", async () => {
    m.listDeals.mockResolvedValue(page([mkDeal(1, "new")]));
    let fail!: (e: Error) => void;
    m.moveDeal.mockReturnValue(new Promise((_, rej) => (fail = rej)));
    render(<Board />);
    const card = (await screen.findByText("Сделка 1")).closest("article")!;
    const dt = dataTransfer();
    fireEvent.dragStart(card, { dataTransfer: dt });
    fireEvent.dragOver(column("Выиграна"), { dataTransfer: dt });
    fireEvent.drop(column("Выиграна"), { dataTransfer: dt });
    await waitFor(() => expect(titles(column("Выиграна"))).toHaveLength(1));
    expect(m.moveDeal).toHaveBeenCalledWith(1, "won", undefined);
    await act(async () => fail(new Error("Сервер недоступен")));
    expect(await screen.findByRole("alert")).toHaveTextContent("Сервер недоступен");
    expect(titles(column("Выиграна"))).toHaveLength(0);
    expect(titles(column("Новая"))).toHaveLength(1);
  });

  it("drag-and-drop на карточку передаёт индекс вставки", async () => {
    m.listDeals.mockResolvedValue(page([mkDeal(1, "new", 0), mkDeal(2, "won", 0), mkDeal(3, "won", 1)]));
    m.moveDeal.mockResolvedValue({} as never);
    render(<Board />);
    const dragged = (await screen.findByText("Сделка 1")).closest("article")!;
    const target = screen.getByText("Сделка 3").closest("article")!;
    target.getBoundingClientRect = () => ({ top: 0, height: 100 }) as DOMRect;
    const dt = dataTransfer();
    fireEvent.dragStart(dragged, { dataTransfer: dt });
    fireEvent.dragOver(target, { dataTransfer: dt, clientY: 10 }); // верхняя половина -> перед карточкой 3
    fireEvent.drop(column("Выиграна"), { dataTransfer: dt });
    await waitFor(() => expect(m.moveDeal).toHaveBeenCalledWith(1, "won", 1));
  });

  it("кнопка «Новая сделка» открывает диалог, Esc закрывает", async () => {
    m.listDeals.mockResolvedValue(page([mkDeal(1, "new")]));
    render(<Board />);
    await userEvent.click(await screen.findByRole("button", { name: "+ Новая сделка" }));
    expect(screen.getByRole("dialog", { name: "Новая сделка" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
