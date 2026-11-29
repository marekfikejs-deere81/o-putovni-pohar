-- 015 · Stadionová obrazovka: délka jednotlivých snímků rotace při úpravě ledu a polední přestávce (v sekundách, 0 = vynechat).
ALTER TABLE tournament ADD COLUMN IF NOT EXISTS stadium_slides jsonb NOT NULL
  DEFAULT '{"qr":10,"crossA":10,"crossB":10,"rankA":10,"rankB":10}'::jsonb;
