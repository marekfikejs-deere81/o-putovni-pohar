-- 016 · Sponzoři: loga nahraná v Adminu, zobrazená na webu (záložka Sponzoři) a na stadionové obrazovce.
CREATE TABLE IF NOT EXISTS sponsor (
  id         serial PRIMARY KEY,
  name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  url        text NOT NULL DEFAULT '' CHECK (length(url) <= 300),
  logo       bytea NOT NULL CHECK (octet_length(logo) BETWEEN 50 AND 3145728),
  logo_mime  text NOT NULL CHECK (logo_mime IN ('image/png','image/jpeg','image/webp')),
  -- verze pro LED obrazovku (PNG bez bílého pozadí a se ztlumenou bílou), připravená v Adminu
  logo_stadium bytea CHECK (logo_stadium IS NULL OR octet_length(logo_stadium) BETWEEN 50 AND 3145728),
  sort       integer NOT NULL DEFAULT 0,
  version    integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text NOT NULL
);
CREATE INDEX IF NOT EXISTS sponsor_sort ON sponsor (sort, id);
