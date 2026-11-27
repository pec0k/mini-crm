import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { Client, ImportResult } from "../types";
import { EmptyState, ErrorBanner, Skeleton, errText } from "./ui";

const PAGE_SIZE = 10;
const EMPTY = { name: "", company: "", email: "", phone: "" };

export default function Clients() {
  const [items, setItems] = useState<Client[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [report, setReport] = useState<ImportResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const p = await api.listClients({ q, page, page_size: PAGE_SIZE });
      setItems(p.items);
      setTotal(p.total);
      setError("");
    } catch (e) {
      setError(errText(e, "Ошибка загрузки"));
    } finally {
      setLoading(false);
    }
  }, [q, page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add(e: FormEvent) {
    e.preventDefault();
    try {
      await api.createClient({
        name: form.name,
        company: form.company || null,
        email: form.email || null,
        phone: form.phone || null,
      });
      setForm(EMPTY);
      await load();
    } catch (err) {
      setError(errText(err));
    }
  }

  async function remove(c: Client) {
    if (!confirm(`Удалить клиента «${c.name}» вместе с его сделками?`)) return;
    try {
      await api.deleteClient(c.id);
      await load();
    } catch (err) {
      setError(errText(err));
    }
  }

  async function exportCsv() {
    try {
      const blob = await api.exportClients();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "clients.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(errText(err));
    }
  }

  async function importCsv(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setReport(await api.importClients(file));
      setPage(1);
      await load();
    } catch (err) {
      setError(errText(err));
    }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const set = (k: keyof typeof EMPTY) => (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <div className="toolbar">
        <h2>Клиенты ({total})</h2>
        <div className="row wrap">
          <input
            type="search"
            aria-label="Поиск клиентов"
            placeholder="Поиск по имени, компании, email"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <button className="btn" onClick={exportCsv}>
            Экспорт CSV
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Импорт CSV
          </button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden aria-label="Файл CSV для импорта" onChange={importCsv} />
        </div>
      </div>
      <ErrorBanner message={error} onRetry={load} />
      {report && (
        <div className="banner ok" role="status">
          Импорт: добавлено {report.created}, дубликатов пропущено {report.skipped}, ошибок {report.errors.length}.
          {report.errors.length > 0 && (
            <ul>
              {report.errors.slice(0, 5).map((e) => (
                <li key={e.row}>
                  строка {e.row}: {e.message}
                </li>
              ))}
            </ul>
          )}
          <button className="btn small" onClick={() => setReport(null)}>
            Закрыть
          </button>
        </div>
      )}
      <form className="card row wrap" onSubmit={add} aria-label="Новый клиент">
        <input required aria-label="Имя" placeholder="Имя" value={form.name} onChange={set("name")} />
        <input aria-label="Компания" placeholder="Компания" value={form.company} onChange={set("company")} />
        <input type="email" aria-label="Email" placeholder="Email" value={form.email} onChange={set("email")} />
        <input aria-label="Телефон" placeholder="Телефон" value={form.phone} onChange={set("phone")} />
        <button className="btn primary">Добавить</button>
      </form>
      {loading ? (
        <Skeleton lines={5} label="Загрузка клиентов" />
      ) : items.length === 0 ? (
        <EmptyState
          title={q ? "Ничего не найдено" : "Клиентов пока нет"}
          hint={q ? "Попробуйте изменить запрос." : "Добавьте первого клиента формой выше или импортируйте CSV."}
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Имя</th>
                <th scope="col">Компания</th>
                <th scope="col">Email</th>
                <th scope="col">Телефон</th>
                <th scope="col">
                  <span className="sr-only">Действия</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{c.company}</td>
                  <td>{c.email}</td>
                  <td>{c.phone}</td>
                  <td>
                    <button className="btn danger small" onClick={() => remove(c)} aria-label={`Удалить клиента ${c.name}`}>
                      Удалить
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <nav className="row pager" aria-label="Страницы">
        <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Предыдущая страница">
          ←
        </button>
        <span aria-live="polite">
          {page} / {pages}
        </span>
        <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Следующая страница">
          →
        </button>
      </nav>
    </>
  );
}
