import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { mkDeal } from "../testUtils";
import DealModal from "./DealModal";

vi.mock("../api", () => ({
  api: {
    listClients: vi.fn(),
    createDeal: vi.fn(),
    updateDeal: vi.fn(),
    moveDeal: vi.fn(),
    listTasks: vi.fn(),
    listComments: vi.fn(),
  },
}));
const m = vi.mocked(api);

beforeEach(() => {
  vi.resetAllMocks();
  m.listClients.mockResolvedValue({ items: [{ id: 1, name: "Ромашка" }], total: 1, page: 1, page_size: 100 } as never);
  m.listTasks.mockResolvedValue([]);
  m.listComments.mockResolvedValue([]);
});

describe("DealModal", () => {
  it("не даёт сохранить без клиента", async () => {
    render(<DealModal deal={null} onClose={vi.fn()} onSaved={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Название"), "Сайт");
    fireEvent.submit(screen.getByRole("button", { name: "Сохранить" }).closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Выберите клиента");
    expect(m.createDeal).not.toHaveBeenCalled();
  });

  it("не принимает некорректную сумму", async () => {
    render(<DealModal deal={null} onClose={vi.fn()} onSaved={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Название"), "Сайт");
    await userEvent.type(screen.getByLabelText("Сумма, ₽"), "abc");
    fireEvent.submit(screen.getByRole("button", { name: "Сохранить" }).closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Сумма");
  });

  it("создаёт сделку и сообщает наверх", async () => {
    m.createDeal.mockResolvedValue(mkDeal(5, "new") as never);
    const onSaved = vi.fn();
    render(<DealModal deal={null} onClose={vi.fn()} onSaved={onSaved} />);
    await screen.findByRole("option", { name: "Ромашка" });
    await userEvent.type(screen.getByLabelText("Название"), "Сайт");
    await userEvent.type(screen.getByLabelText("Сумма, ₽"), "1500.5");
    await userEvent.selectOptions(screen.getByLabelText("Клиент"), "1");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(m.createDeal).toHaveBeenCalledWith(expect.objectContaining({ title: "Сайт", client_id: 1, stage: "new" }));
  });

  it("при смене стадии существующей сделки вызывает moveDeal", async () => {
    m.updateDeal.mockResolvedValue({} as never);
    m.moveDeal.mockResolvedValue({} as never);
    render(<DealModal deal={mkDeal(1, "new")} onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByRole("option", { name: "Ромашка" });
    await userEvent.selectOptions(screen.getByLabelText("Стадия"), "won");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(m.moveDeal).toHaveBeenCalledWith(1, "won"));
  });
});
