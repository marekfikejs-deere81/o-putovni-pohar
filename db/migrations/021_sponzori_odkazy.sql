-- 021 · Odkazy na weby sponzorů (Rodiče malých rytířů bez odkazu)
UPDATE sponsor SET url = v.url, version = version + 1, updated_by = 'migrace:021'
FROM (VALUES
  ('Město Vlašim', 'https://www.mesto-vlasim.cz/'),
  ('HC Rytíři Vlašim', 'https://hcvlasim.cz/'),
  ('Na Koupáku', 'https://nakoupaku.cz/?lang=cs'),
  ('Velteko', 'https://www.velteko.cz/'),
  ('Sellier & Bellot', 'https://www.sellier-bellot.cz/'),
  ('Liška & Špaček – kamerové a zabezpečovací systémy', 'https://liskaaspacek.cz/'),
  ('Pekařství Turek & spol., s.r.o.', 'https://www.pekarnaturek.cz/'),
  ('Domeček – Dům dětí a mládeže Vlašim', 'https://www.mddmvlasim.cz/'),
  ('Bauer', 'https://www.bauerhockey.cz/')
) AS v(name, url)
WHERE sponsor.name = v.name AND sponsor.url = '';
UPDATE tournament SET revision = revision + 1;
