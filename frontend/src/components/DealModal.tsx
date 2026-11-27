import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { parseAmount } from "../lib";
import { STAGES, STAGE_LABELS, type Client, type Comment, type Deal, type Stage, type Task } from "../types";

interface Props {
  deal: Deal | null;
  onClose: () => void;
  onSaved: () => void;
}

export default function DealModal({ deal, onClose, onSaved }: Props) {
  const [clients, setClients] = useState<Client[]>([]);
  const [title, setTitle] = useState(deal?.title ?? "");
  const [amount, setAmount] = useState(deal ? String(Number(deal.amount)) : "");
  const [clientId, setClientId] = useState<number | "">(deal?.client_id ?? "");
  const [stage, setStage] = useState<Stage>(deal?.stage ?? "new");
  const [error, setError] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [newTask, setNewTask] = useState("");
  const [newComment, setNewComment] = useState("");

  useEffect(() => {
    api.listClients({ page_size: 100 }).then((p) => setClients(p.items)).catch(() => setError("Не удалось загрузить клиентов"));
    if (deal) {
      api.listTasks(deal.id).then(setTasks).catch(() => {});
      api.listComments(deal.id).then(setComments).catch(() => {});
    }
  }, [deal]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const parsed = parseAmount(amount || "0");
    if (parsed === null) return setError("Сумма: неотрицательное число, до 2 знаков после запятой");
    if (clientId === "") return setError("Выберите клиента");
    try {
      if (deal) await api.updateDeal(deal.id, { title, amount: parsed, client_id: clientId });
      else await api.createDeal({ title, amount: parsed, client_id: clientId, stage });
      if (deal && stage !== deal.stage) await api.changeStage(deal.id, stage);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка");
    }
  }

  async function remove() {
    if (!deal || !confirm("Удалить сделку?")) return;
    try {
      await api.deleteDeal(deal.id);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка");
    }
  }

  async function addTask(e: FormEvent) {
    e.preventDefault();
    if (!deal || !newTask.trim()) return;
    const t = await api.createTask(deal.id, newTask.trim());
    setTasks([...tasks, t]);
    setNewTask("");
  }

  async function addComment(e: FormEvent) {
    e.preventDefault();
    if (!deal || !newComment.trim()) return;
    const c = await api.createComment(deal.id, newComment.trim());
    setComments([...comments, c]);
    setNewComment("");
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal card" onClick={(e) => e.stopPropagation()}>
        <h2>{deal ? "Сделка" : "Новая сделка"}</h2>
        <form onSubmit={save}>
          <label>
            Название
            <input required value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label>
            Сумма, ₽
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </label>
          <label>
            Клиент
            <select required value={clientId} onChange={(e) => setClientId(e.target.value ? Number(e.target.value) : "")}>
              <option value="">— выберите —</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Стадия
            <select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          {error && <p className="error">{error}</p>}
          <div className="row">
            <button className="btn primary">Сохранить</button>
            <button type="button" className="btn ghost" onClick={onClose}>
              Отмена
            </button>
            {deal && (
              <button type="button" className="btn danger" onClick={remove}>
                Удалить
              </button>
            )}
          </div>
        </form>

        {deal && (
          <>
            <h3>Задачи</h3>
            <ul className="plain">
              {tasks.map((t) => (
                <li key={t.id}>
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={t.done}
                      onChange={async (e) => {
                        const u = await api.toggleTask(deal.id, t.id, e.target.checked);
                        setTasks(tasks.map((x) => (x.id === u.id ? u : x)));
                      }}
                    />
                    <span className={t.done ? "done" : ""}>{t.title}</span>
                  </label>
                </li>
              ))}
            </ul>
            <form className="row" onSubmit={addTask}>
              <input value={newTask} onChange={(e) => setNewTask(e.target.value)} placeholder="Новая задача" />
              <button className="btn">Добавить</button>
            </form>

            <h3>Комментарии</h3>
            <ul className="plain">
              {comments.map((c) => (
                <li key={c.id}>
                  {c.text} <span className="muted">· {new Date(c.created_at).toLocaleString("ru-RU")}</span>
                </li>
              ))}
            </ul>
            <form className="row" onSubmit={addComment}>
              <input value={newComment} onChange={(e) => setNewComment(e.target.value)} placeholder="Комментарий" />
              <button className="btn">Отправить</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
