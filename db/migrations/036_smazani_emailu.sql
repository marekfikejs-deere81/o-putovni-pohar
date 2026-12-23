-- 036 · Automatické smazání e-mailů objednatelů obědů 31. 3. 2027 (slib v soukromi.html). Volá cron Workeru každou hodinu.
-- SECURITY DEFINER: aplikační role nesmí historii ani audit sama měnit; datum je pevně uvnitř, dřív funkce neudělá nic.
CREATE FUNCTION smazat_emaily_objednavek() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c integer; total integer := 0;
BEGIN
  IF (now() AT TIME ZONE 'Europe/Prague')::date < DATE '2027-03-31' THEN RETURN 0; END IF;
  UPDATE lunch_order SET email = '' WHERE email <> '';
  GET DIAGNOSTICS c = ROW_COUNT; total := total + c;
  UPDATE lunch_order_history SET email = '' WHERE email <> '';
  GET DIAGNOSTICS c = ROW_COUNT; total := total + c;
  UPDATE team_access SET email = NULL WHERE email IS NOT NULL;
  GET DIAGNOSTICS c = ROW_COUNT; total := total + c;
  DELETE FROM request_key;   -- uložené odpovědi objednávek obsahují e-mail
  GET DIAGNOSTICS c = ROW_COUNT; total := total + c;
  -- Řádky pošty zůstávají (dedupe_key brání opakovanému odeslání), bez adres a textu; nic se už neodešle.
  UPDATE mail_outbox SET to_addr = 'smazáno', cc_addr = NULL, body_text = '', last_error = NULL,
    status = CASE WHEN status IN ('pending', 'sending') THEN 'failed' ELSE status END
    WHERE to_addr <> 'smazáno';
  GET DIAGNOSTICS c = ROW_COUNT; total := total + c;
  UPDATE audit_log SET before = before - 'email' - 'to', after = after - 'email' - 'to'
    WHERE action IN ('lunch_order.save', 'lunch_summary.send_now')
      AND (COALESCE(before, '{}') ?| ARRAY['email', 'to'] OR COALESCE(after, '{}') ?| ARRAY['email', 'to']);
  GET DIAGNOSTICS c = ROW_COUNT; total := total + c;
  IF total > 0 THEN
    INSERT INTO audit_log (actor, action, after) VALUES ('cron', 'emails.purged', jsonb_build_object('zaznamu', total));
  END IF;
  RETURN total;
END $$;
REVOKE ALL ON FUNCTION smazat_emaily_objednavek() FROM PUBLIC;
