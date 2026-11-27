import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import Login from "./Login";

vi.mock("../api", () => ({
  api: { login: vi.fn(), register: vi.fn(), me: vi.fn(), forgotPassword: vi.fn(), resetPassword: vi.fn() },
}));
const m = vi.mocked(api);

beforeEach(() => vi.resetAllMocks());

describe("Login", () => {
  it("вход: вызывает api и отдаёт пользователя наверх", async () => {
    m.login.mockResolvedValue({} as never);
    m.me.mockResolvedValue({ id: 1, email: "a@b.co", name: "A" } as never);
    const onLogin = vi.fn();
    render(<Login onLogin={onLogin} />);
    await userEvent.type(screen.getByLabelText("Email"), "a@b.co");
    await userEvent.type(screen.getByLabelText(/Пароль/), "password1");
    await userEvent.click(screen.getByRole("button", { name: "Войти" }));
    await waitFor(() => expect(onLogin).toHaveBeenCalledWith({ id: 1, email: "a@b.co", name: "A" }));
    expect(m.login).toHaveBeenCalledWith("a@b.co", "password1");
  });

  it("показывает ошибку сервера как alert", async () => {
    m.login.mockRejectedValue(new Error("Неверный email или пароль"));
    render(<Login onLogin={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Email"), "a@b.co");
    await userEvent.type(screen.getByLabelText(/Пароль/), "password1");
    await userEvent.click(screen.getByRole("button", { name: "Войти" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Неверный email или пароль");
  });

  it("регистрация: сначала register, потом login", async () => {
    m.register.mockResolvedValue({} as never);
    m.login.mockResolvedValue({} as never);
    m.me.mockResolvedValue({ id: 2, email: "n@b.co", name: "Н" } as never);
    render(<Login onLogin={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Регистрация/ }));
    await userEvent.type(screen.getByLabelText("Email"), "n@b.co");
    await userEvent.type(screen.getByLabelText("Имя"), "Н");
    await userEvent.type(screen.getByLabelText(/Пароль/), "password1");
    await userEvent.click(screen.getByRole("button", { name: "Зарегистрироваться" }));
    await waitFor(() => expect(m.login).toHaveBeenCalled());
    expect(m.register).toHaveBeenCalledWith("n@b.co", "Н", "password1");
  });

  it("сброс пароля: показывает нейтральное сообщение", async () => {
    m.forgotPassword.mockResolvedValue({ detail: "Если такой email есть, ссылка отправлена" } as never);
    render(<Login onLogin={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Забыли пароль?" }));
    await userEvent.type(screen.getByLabelText("Email"), "a@b.co");
    await userEvent.click(screen.getByRole("button", { name: "Отправить ссылку" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Если такой email есть");
  });

  it("токен из ссылки открывает форму нового пароля", async () => {
    window.history.replaceState(null, "", "/?reset_token=tok123");
    m.resetPassword.mockResolvedValue({ detail: "ok" } as never);
    render(<Login onLogin={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Новый пароль/), { target: { value: "newpassword1" } });
    await userEvent.click(screen.getByRole("button", { name: "Сохранить пароль" }));
    await waitFor(() => expect(m.resetPassword).toHaveBeenCalledWith("tok123", "newpassword1"));
    expect(await screen.findByText(/Пароль изменён/)).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });
});
