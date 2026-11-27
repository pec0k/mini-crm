import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import Clients from "./Clients";

vi.mock("../api", () => ({
  api: { listClients: vi.fn(), createClient: vi.fn(), deleteClient: vi.fn(), exportClients: vi.fn(), importClients: vi.fn() },
}));
const m = vi.mocked(api);
const c = (id: number, name: string) => ({ id, name, company: null, email: `${id}@x.co`, phone: null, created_at: "" });
const page = (items: ReturnType<typeof c>[]) => ({ items, total: items.length, page: 1, page_size: 20 });

beforeEach(() => {
  vi.resetAllMocks();
});

describe("Clients", () => {
  it("показывает таблицу клиентов", async () => {
    m.listClients.mockResolvedValue(page([c(1, "Иван"), c(2, "Пётр")]));
    render(<Clients />);
    expect(await screen.findByText("Иван")).toBeInTheDocument();
    expect(screen.getByText("Пётр")).toBeInTheDocument();
  });

  it("пустое состояние", async () => {
    m.listClients.mockResolvedValue(page([]));
    render(<Clients />);
    expect(await screen.findByText("Клиентов пока нет")).toBeInTheDocument();
  });

  it("поиск отправляет запрос с q", async () => {
    m.listClients.mockResolvedValue(page([c(1, "Иван")]));
    render(<Clients />);
    await screen.findByText("Иван");
    await userEvent.type(screen.getByLabelText("Поиск клиентов"), "иван");
    await waitFor(() => expect(m.listClients).toHaveBeenLastCalledWith(expect.objectContaining({ q: "иван" })));
    expect(await screen.findAllByText("Иван")).not.toHaveLength(0);
  });

  it("добавляет клиента формой", async () => {
    m.listClients.mockResolvedValue(page([]));
    m.createClient.mockResolvedValue(c(3, "Анна") as never);
    render(<Clients />);
    await screen.findByText("Клиентов пока нет");
    await userEvent.type(screen.getByLabelText("Имя"), "Анна");
    await userEvent.click(screen.getByRole("button", { name: "Добавить" }));
    await waitFor(() => expect(m.createClient).toHaveBeenCalledWith(expect.objectContaining({ name: "Анна" })));
  });

  it("импорт CSV показывает отчёт", async () => {
    m.listClients.mockResolvedValue(page([]));
    m.importClients.mockResolvedValue({ created: 2, skipped: 1, errors: [{ row: 4, message: "нет имени" }] });
    render(<Clients />);
    await screen.findByText("Клиентов пока нет");
    const file = new File(["name\nА"], "c.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText("Файл CSV для импорта"), { target: { files: [file] } });
    expect(await screen.findByText(/добавлено 2, дубликатов пропущено 1, ошибок 1/)).toBeInTheDocument();
    expect(screen.getByText(/строка 4: нет имени/)).toBeInTheDocument();
  });

  it("ошибка загрузки выводится в alert", async () => {
    m.listClients.mockRejectedValue(new Error("Сервер упал"));
    render(<Clients />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Сервер упал");
  });
});
