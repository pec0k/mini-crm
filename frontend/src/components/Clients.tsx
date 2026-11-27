import { FormEvent, useCallback, useEffect, useState } from "react";
import { api } from "../api";
import type { Client } from "../types";

const PAGE_SIZE = 10;

export default function Clients() {
  const [items, setItems] = useState<Client[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", company: "", email: "", phone: "" });

  const load = useCallback(async () => {
    try {
      const p = await api.listClients({ q, page, page_size: PAGE_SIZE });
      setItems(p.items);
      setTotal(p.total);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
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
      setForm({ name: "", company: "", email: "", phone: "" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка");
    }
  }

  async function remove(c: Client) {
    if (!confirm(`Удалить клиента «${c.name}» вместе с его сделками?`)) return;
    try {
      await api.deleteClient(c.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка");
    }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <div className="toolbar">
        <h2>Клиенты ({total})</h2>
        <input
          type="search"
          placeholder="Поиск по имени, компании, email"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      </div>
      {error && <p className="error">{error}</p>}
      <form className="card row wrap" onSubmit={add}>
        <input required placeholder="Имя" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input placeholder="Компания" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
        <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <input placeholder="Телефон" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <button className="btn primary">Добавить</button>
      </form>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Имя</th>
              <th>Компания</th>
              <th>Email</th>
              <th>Телефон</th>
              <th />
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
                  <button className="btn danger small" onClick={() => remove(c)}>
                    Удалить
                  </button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">
                  Ничего не найдено
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="row pager">
        <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          ←
        </button>
        <span>
          {page} / {pages}
        </span>
        <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>
          →
        </button>
      </div>
    </>
  );
}
