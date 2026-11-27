import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { columnTotal, dropIndex, formatMoney, groupByStage, moveDeal } from "../lib";
import { STAGES, STAGE_LABELS, type Deal, type Stage } from "../types";
import DealModal from "./DealModal";
import { EmptyState, ErrorBanner, Skeleton, errText } from "./ui";

interface Over {
  stage: Stage;
  cardId?: number;
  after?: boolean;
}

export default function Board() {
  const [deals, setDeals] = useState<Deal[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<Over | null>(null);
  const [editing, setEditing] = useState<Deal | "new" | null>(null);

  const load = useCallback(async () => {
    try {
      setDeals((await api.listDeals()).items);
      setError("");
    } catch (e) {
      setError(errText(e, "Ошибка загрузки"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const board = useMemo(() => groupByStage(deals), [deals]);

  // Оптимистичное обновление: двигаем карточку сразу, при ошибке откатываем.
  async function move(id: number, stage: Stage, index?: number) {
    const prev = deals;
    const next = moveDeal(prev, id, stage, index);
    if (next === prev) return;
    setDeals(next);
    try {
      await api.moveDeal(id, stage, index);
      setError("");
    } catch (e) {
      setDeals(prev);
      setError(errText(e, "Не удалось переместить сделку"));
    }
  }

  function endDrag() {
    setDragId(null);
    setOver(null);
  }

  return (
    <>
      <div className="toolbar">
        <h2>Воронка сделок</h2>
        <button className="btn primary" onClick={() => setEditing("new")}>
          + Новая сделка
        </button>
      </div>
      <ErrorBanner message={error} onRetry={loading || deals.length ? undefined : load} />
      {loading ? (
        <div className="board" aria-hidden={false}>
          {STAGES.map((s) => (
            <section key={s} className="column">
              <Skeleton lines={3} label={`Загрузка колонки ${STAGE_LABELS[s]}`} />
            </section>
          ))}
        </div>
      ) : deals.length === 0 && !error ? (
        <EmptyState
          title="Пока нет ни одной сделки"
          hint="Сначала добавьте клиента на вкладке «Клиенты», затем создайте сделку."
          action={
            <button className="btn primary" onClick={() => setEditing("new")}>
              Создать сделку
            </button>
          }
        />
      ) : (
        <div className="board">
          {STAGES.map((stage) => (
            <section
              key={stage}
              aria-label={`Колонка ${STAGE_LABELS[stage]}`}
              className={`column stage-${stage}${over?.stage === stage ? " over" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver((o) => (o?.stage === stage && o.cardId === undefined ? o : { stage }));
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = dragId;
                const target = over?.stage === stage ? over : { stage };
                endDrag();
                if (id === null) return;
                const idx =
                  target.cardId === undefined ? undefined : dropIndex(board[stage], target.cardId, !!target.after, id);
                void move(id, stage, idx);
              }}
            >
              <header>
                <strong>{STAGE_LABELS[stage]}</strong>
                <span className="muted">
                  {board[stage].length} · {formatMoney(columnTotal(board[stage]))}
                </span>
              </header>
              {board[stage].length === 0 && <p className="muted col-empty">Перетащите сделку сюда</p>}
              {board[stage].map((d) => (
                <article
                  key={d.id}
                  className={`deal${dragId === d.id ? " dragging" : ""}${
                    over?.cardId === d.id ? (over.after ? " drop-after" : " drop-before") : ""
                  }`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", String(d.id));
                    setDragId(d.id);
                  }}
                  onDragEnd={endDrag}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const r = e.currentTarget.getBoundingClientRect();
                    const after = e.clientY > r.top + r.height / 2;
                    setOver((o) => (o?.cardId === d.id && o.after === after ? o : { stage, cardId: d.id, after }));
                  }}
                >
                  <button className="deal-open" onClick={() => setEditing(d)} aria-label={`Открыть сделку ${d.title}`}>
                    <span className="deal-title">{d.title}</span>
                    <span className="muted">{d.client_name}</span>
                    <span className="deal-amount">{formatMoney(d.amount)}</span>
                  </button>
                  {/* Клавиатура и телефоны: drag-and-drop там неудобен, поэтому есть выбор стадии */}
                  <select
                    aria-label={`Стадия сделки ${d.title}`}
                    value={d.stage}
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
      )}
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
