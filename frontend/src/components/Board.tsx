import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { columnTotal, formatMoney, groupByStage, moveDeal } from "../lib";
import { STAGES, STAGE_LABELS, type Deal, type Stage } from "../types";
import DealModal from "./DealModal";

export default function Board() {
  const [deals, setDeals] = useState<Deal[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [dragId, setDragId] = useState<number | null>(null);
  const [overStage, setOverStage] = useState<Stage | null>(null);
  const [editing, setEditing] = useState<Deal | "new" | null>(null);

  const load = useCallback(async () => {
    try {
      setDeals((await api.listDeals()).items);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const board = useMemo(() => groupByStage(deals), [deals]);

  // Оптимистичное обновление: двигаем карточку сразу, при ошибке откатываем.
  async function move(id: number, stage: Stage) {
    const prev = deals;
    if (prev.find((d) => d.id === id)?.stage === stage) return;
    setDeals(moveDeal(prev, id, stage));
    try {
      await api.changeStage(id, stage);
    } catch (e) {
      setDeals(prev);
      setError(e instanceof Error ? e.message : "Не удалось переместить сделку");
    }
  }

  if (loading) return <p className="muted">Загрузка…</p>;

  return (
    <>
      <div className="toolbar">
        <h2>Воронка сделок</h2>
        <button className="btn primary" onClick={() => setEditing("new")}>
          + Новая сделка
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="board">
        {STAGES.map((stage) => (
          <section
            key={stage}
            className={`column stage-${stage}${overStage === stage ? " over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOverStage(stage);
            }}
            onDragLeave={() => setOverStage((s) => (s === stage ? null : s))}
            onDrop={(e) => {
              e.preventDefault();
              setOverStage(null);
              if (dragId !== null) void move(dragId, stage);
              setDragId(null);
            }}
          >
            <header>
              <strong>{STAGE_LABELS[stage]}</strong>
              <span className="muted">
                {board[stage].length} · {formatMoney(columnTotal(board[stage]))}
              </span>
            </header>
            {board[stage].map((d) => (
              <article
                key={d.id}
                className={`deal${dragId === d.id ? " dragging" : ""}`}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(d.id));
                  setDragId(d.id);
                }}
                onDragEnd={() => {
                  setDragId(null);
                  setOverStage(null);
                }}
                onClick={() => setEditing(d)}
              >
                <div className="deal-title">{d.title}</div>
                <div className="muted">{d.client_name}</div>
                <div className="deal-amount">{formatMoney(d.amount)}</div>
                {/* На телефонах drag-and-drop HTML5 не работает, поэтому есть выбор стадии */}
                <select
                  aria-label="Стадия"
                  value={d.stage}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => void move(d.id, e.target.value as Stage)}
                >
                  {STAGES.map((s) => (
                    <option key={s} value={s}>
                      {STAGE_LABELS[s]}
                    </option>
                  ))}
                </select>
              </article>
            ))}
          </section>
        ))}
      </div>
      {editing && (
        <DealModal
          deal={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </>
  );
}
