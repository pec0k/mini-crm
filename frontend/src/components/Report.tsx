import { useEffect, useState } from "react";
import { api } from "../api";
import { barPercents, formatMoney, formatRate } from "../lib";
import { ErrorBanner, Skeleton } from "./ui";
import { STAGE_LABELS, type FunnelReport } from "../types";

function Bars({ title, report, k, money }: { title: string; report: FunnelReport; k: "count" | "total_amount"; money?: boolean }) {
  const pct = barPercents(report.stages, k);
  const width = 560;
  const rowH = 36;
  return (
    <div className="card">
      <h3>{title}</h3>
      <svg viewBox={`0 0 ${width} ${rowH * report.stages.length}`} role="img" aria-label={title} className="chart">
        {report.stages.map((r, i) => (
          <g key={r.stage} transform={`translate(0 ${i * rowH})`}>
            <text x="0" y="22" className="chart-label">
              {STAGE_LABELS[r.stage]}
            </text>
            <rect x="110" y="6" width={Math.max(pct[i], 0) * 3.4} height="22" rx="4" className={`bar bar-${r.stage}`} />
            <text x={110 + pct[i] * 3.4 + 6} y="22" className="chart-value">
              {money ? formatMoney(r.total_amount) : r.count}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function Report() {
  const [report, setReport] = useState<FunnelReport | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.funnel().then(setReport).catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <ErrorBanner message={error} />;
  if (!report) return <Skeleton lines={4} label="Загрузка отчёта" />;

  return (
    <>
      <h2>Воронка и суммы по стадиям</h2>
      <div className="stats">
        <div className="card">
          <div className="muted">Всего сделок</div>
          <strong>{report.total_deals}</strong>
        </div>
        <div className="card">
          <div className="muted">В работе</div>
          <strong>{formatMoney(report.open_amount)}</strong>
        </div>
        <div className="card">
          <div className="muted">Выиграно</div>
          <strong>{formatMoney(report.won_amount)}</strong>
        </div>
        <div className="card">
          <div className="muted">Доля выигранных среди закрытых</div>
          <strong>{formatRate(report.win_rate)}</strong>
        </div>
      </div>
      {report.total_deals === 0 && <p className="muted">Сделок пока нет, графики появятся после первых сделок.</p>}
      <div className="charts">
        <Bars title="Количество сделок" report={report} k="count" />
        <Bars title="Сумма по стадиям" report={report} k="total_amount" money />
      </div>
    </>
  );
}
