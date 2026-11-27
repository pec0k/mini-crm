import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { ErrorBanner, Skeleton, errText } from "./ui";

export default function Integrations() {
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    api
      .getWebhook()
      .then((w) => {
        setUrl(w.url ?? "");
        setSecret(w.secret);
      })
      .catch((e) => setError(errText(e)))
      .finally(() => setLoading(false));
  }, []);

  async function save(e: FormEvent, regenerate = false) {
    e.preventDefault();
    setError("");
    setSaved("");
    try {
      const w = await api.setWebhook(url.trim() || null, regenerate);
      setUrl(w.url ?? "");
      setSecret(w.secret);
      setSaved(w.url ? "Вебхук сохранён" : "Вебхук отключён");
    } catch (err) {
      setError(errText(err));
    }
  }

  if (loading) return <Skeleton lines={3} label="Загрузка настроек" />;

  return (
    <>
      <h2>Вебхук на смену стадии сделки</h2>
      <p className="muted">
        При переносе сделки в другую колонку сервер отправит POST с JSON-событием <code>deal.stage_changed</code>. Тело подписано
        HMAC-SHA256 в заголовке <code>X-CRM-Signature</code>. Принимаются только публичные http(s)-адреса.
      </p>
      <ErrorBanner message={error} />
      {saved && (
        <p className="banner ok" role="status">
          {saved}
        </p>
      )}
      <form className="card" onSubmit={save}>
        <label>
          Адрес вебхука
          <input type="url" placeholder="https://example.com/hooks/crm" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        {secret && (
          <p>
            Ключ подписи: <code className="secret">{secret}</code>
          </p>
        )}
        <div className="row wrap">
          <button className="btn primary">Сохранить</button>
          {secret && (
            <button type="button" className="btn" onClick={(e) => save(e, true)}>
              Перевыпустить ключ
            </button>
          )}
        </div>
        <p className="muted">Пустой адрес отключает вебхук.</p>
      </form>
    </>
  );
}
