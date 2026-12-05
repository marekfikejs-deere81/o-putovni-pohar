-- 017 · HC Verva Litvínov odřekl účast. Místo něj zástupný tým „Tým bude upřesněn“ s otazníkem,
-- dokud se nenajde náhradník (název a zkratku pak změní Admin → Týmy, logo nahrajeme).
-- Pozice v rozpisu, skupině a obědovém okně zůstává; ID týmu i klíč objednávky (LIT) se nemění.
ALTER TABLE team DROP CONSTRAINT IF EXISTS team_code_check;
ALTER TABLE team ADD CONSTRAINT team_code_check CHECK (code ~ '^([A-Z]{2,4}|\?{1,3})$');
UPDATE team SET code = '???', name = 'Tým bude upřesněn', line1 = 'Tým bude', line2 = 'upřesněn', color = '#6b7280',
       web_logo = 'loga/web/TBD.png', stadium_logo = 'loga/stadion/TBD.png', logo_version = 0
 WHERE code = 'LIT';
UPDATE order_key SET label = 'Tým bude upřesněn' WHERE key = 'LIT';
-- odkaz na objednávku obědů rozeslaný Litvínovu přestane platit (náhradník dostane nový z Adminu)
UPDATE team_access SET revoked_at = now() WHERE key = 'LIT' AND revoked_at IS NULL;
UPDATE tournament SET revision = revision + 1;
