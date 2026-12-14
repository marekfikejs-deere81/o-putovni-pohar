-- 018 · Náhradník za Litvínov: HC Rokycany (místo zástupného „Tým bude upřesněn“).
-- Pozice ve skupině A, zápasy, obědové okno i klíč objednávky (LIT) zůstávají.
UPDATE team SET code = 'ROK', name = 'HC Rokycany', line1 = 'HC', line2 = 'Rokycany', color = '#e30613',
       web_logo = 'loga/web/ROK.png', stadium_logo = 'loga/stadion/ROK.png', logo_version = 0
 WHERE code = '???';
UPDATE order_key SET label = 'HC Rokycany' WHERE key = 'LIT';
UPDATE tournament SET revision = revision + 1;
