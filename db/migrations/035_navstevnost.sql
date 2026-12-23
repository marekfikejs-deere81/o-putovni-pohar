-- 035 · Návštěvnost: jen souhrnné počty po hodinách. Žádná IP adresa, identifikátor návštěvníka ani záznam jednotlivé návštěvy;
-- každý rozměr (stránka, zařízení, …) se sčítá zvlášť, takže je nelze spojit k jednomu člověku.
CREATE TABLE stat_counter (
  day   date     NOT NULL,          -- den a hodina v Praze
  hour  smallint NOT NULL CHECK (hour BETWEEN 0 AND 23),
  kind  text     NOT NULL CHECK (kind IN ('navsteva', 'stranka', 'zarizeni', 'system', 'prohlizec', 'zdroj', 'klik', 'sponzor')),
  key   text     NOT NULL CHECK (length(key) BETWEEN 1 AND 40),
  n     integer  NOT NULL DEFAULT 0,
  PRIMARY KEY (day, hour, kind, key)
);
-- Počet dotazů na výsledky za minutu (otevřený web se ptá po 5 s) → odhad, kolik lidí má web současně otevřený.
CREATE TABLE stat_live (
  minute timestamptz PRIMARY KEY,
  n      integer NOT NULL DEFAULT 0
);
