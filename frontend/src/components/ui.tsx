import type { ReactNode } from "react";

export function Skeleton({ lines = 3, label = "Загрузка" }: { lines?: number; label?: string }) {
  return (
    <div className="skeleton-group" role="status" aria-label={label} aria-busy="true">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton" style={{ width: `${90 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {hint && <p className="muted">{hint}</p>}
      {action}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <div className="banner error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button className="btn small" onClick={onRetry}>
          Повторить
        </button>
      )}
    </div>
  );
}

export const errText = (e: unknown, fallback = "Что-то пошло не так") => (e instanceof Error ? e.message : fallback);
