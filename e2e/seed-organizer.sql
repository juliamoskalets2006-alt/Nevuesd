-- Тестовый организатор для e2e. Пароль: e2e-organizer-password.
-- Хеш Argon2id посчитан заранее; в рабочей конфигурации таких файлов нет.
INSERT INTO organizers (login, password_hash, is_active, created_at)
VALUES (
    'e2e_organizer',
    '$argon2id$v=19$m=65536,t=3,p=4$mfA/ddP0S+LeRBxQeXGS3Q$YARKXvcFLdsyNk2Vnvdu5NWokIV1U9GS3z05XeKMP4o',
    true,
    now()
)
ON CONFLICT (login) DO UPDATE
SET password_hash = EXCLUDED.password_hash,
    is_active = true;
