def normalize_search(*parts: str | None) -> str:
    """Нормализация для регистронезависимого поиска по кириллице и латинице: casefold, ё -> е."""
    return " ".join(p for p in parts if p).casefold().replace("ё", "е")


def like_pattern(q: str) -> str:
    esc = normalize_search(q).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{esc}%"
