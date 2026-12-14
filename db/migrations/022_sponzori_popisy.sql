-- 022 · Popisy oborů v názvech sponzorů (stejně jako u Liška & Špaček)
UPDATE sponsor SET name = 'Velteko – balicí stroje', version = version + 1, updated_by = 'migrace:022' WHERE name = 'Velteko';
UPDATE sponsor SET name = 'Sellier & Bellot – výroba střeliva', version = version + 1, updated_by = 'migrace:022' WHERE name = 'Sellier & Bellot';
UPDATE sponsor SET name = 'Bauer Hockey – hokejové a sportovní výstroje', version = version + 1, updated_by = 'migrace:022' WHERE name = 'Bauer';
UPDATE tournament SET revision = revision + 1;
