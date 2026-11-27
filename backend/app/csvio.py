import csv
import io
import re
from collections.abc import Iterable

from .models import Client
from .schemas import EMAIL_RE, ImportResult, ImportRowError

FIELDS = ["name", "company", "email", "phone"]
MAX_BYTES = 1024 * 1024
MAX_ROWS = 5000


def _safe_cell(value: str | None) -> str:
    """Защита от CSV-инъекции: ячейки, начинающиеся с = + - @, Excel воспринимает как формулы."""
    v = value or ""
    return "'" + v if v[:1] in ("=", "+", "-", "@", "\t", "\r") else v


def export_csv(clients: Iterable[Client]) -> str:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(FIELDS)
    for c in clients:
        w.writerow([_safe_cell(getattr(c, f)) for f in FIELDS])
    return buf.getvalue()


class CsvError(ValueError):
    pass


def parse_import(raw: bytes, existing_emails: set[str]) -> tuple[list[dict], ImportResult]:
    """Разбирает CSV (UTF-8, заголовок name,company,email,phone). Возвращает строки к созданию и отчёт."""
    if len(raw) > MAX_BYTES:
        raise CsvError("Файл больше 1 МБ")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError as e:
        raise CsvError("Ожидается кодировка UTF-8") from e
    dialect = csv.excel
    try:
        dialect = csv.Sniffer().sniff(text[:2048], delimiters=",;")
    except csv.Error:
        pass
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    headers = [h.strip().lower() for h in (reader.fieldnames or [])]
    if "name" not in headers:
        raise CsvError("В заголовке нужна колонка name")
    reader.fieldnames = headers

    rows: list[dict] = []
    errors: list[ImportRowError] = []
    skipped = 0
    seen = set(existing_emails)
    for n, rec in enumerate(reader, start=2):
        if n - 1 > MAX_ROWS:
            raise CsvError(f"Больше {MAX_ROWS} строк")
        row = {f: (rec.get(f) or "").strip() or None for f in FIELDS}
        if not row["name"]:
            errors.append(ImportRowError(row=n, message="Пустое имя"))
        elif len(row["name"]) > 200:
            errors.append(ImportRowError(row=n, message="Имя длиннее 200 символов"))
        elif row["email"] and not re.match(EMAIL_RE, row["email"]):
            errors.append(ImportRowError(row=n, message="Некорректный email"))
        elif row["email"] and row["email"].lower() in seen:
            skipped += 1
        else:
            if row["email"]:
                seen.add(row["email"].lower())
            rows.append(row)
    return rows, ImportResult(created=len(rows), skipped=skipped, errors=errors)
