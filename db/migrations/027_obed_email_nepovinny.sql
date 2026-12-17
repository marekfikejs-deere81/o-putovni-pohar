-- 027 · Správce může zadat objednávku obědů bez e-mailu: prázdný e-mail povolen, vyplněný musí mít platný tvar
ALTER TABLE lunch_order DROP CONSTRAINT IF EXISTS lunch_order_email_check;
ALTER TABLE lunch_order ADD CONSTRAINT lunch_order_email_check CHECK (email = '' OR email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');
