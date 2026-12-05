-- Синтетические заявки для e2e кабинета. Только изолированная тестовая БД.
-- Повторный запуск не плодит дубликаты: проверяем уникальный telegram-маркер.
INSERT INTO applications (
    full_name,
    birth_date,
    age,
    course,
    telegram,
    motivation,
    facts,
    visited,
    fee,
    health,
    created_at,
    status
)
SELECT
    'E2E Анна Новая',
    DATE '2004-01-01',
    20,
    'E2E-1',
    'https://t.me/e2e_seed_anna',
    'Синтетическая мотивация',
    'Синтетические факты',
    'no',
    'yes',
    'no',
    TIMESTAMP '2026-01-04 10:00:00',
    'under_review'
WHERE NOT EXISTS (
    SELECT 1 FROM applications WHERE telegram = 'https://t.me/e2e_seed_anna'
);

INSERT INTO applications (
    full_name,
    birth_date,
    age,
    course,
    telegram,
    motivation,
    facts,
    visited,
    fee,
    health,
    created_at,
    status
)
SELECT
    'E2E Борис На Рассмотрении',
    DATE '2004-02-02',
    21,
    'E2E-2',
    'https://t.me/e2e_seed_boris',
    'Синтетическая мотивация',
    'Синтетические факты',
    'yes',
    'yes',
    'no',
    TIMESTAMP '2026-01-03 10:00:00',
    'under_review'
WHERE NOT EXISTS (
    SELECT 1 FROM applications WHERE telegram = 'https://t.me/e2e_seed_boris'
);

INSERT INTO applications (
    full_name,
    birth_date,
    age,
    course,
    telegram,
    motivation,
    facts,
    visited,
    fee,
    health,
    created_at,
    status
)
SELECT
    'E2E Вера Одобрена',
    DATE '2004-03-03',
    22,
    'E2E-3',
    'https://t.me/e2e_seed_vera',
    'Синтетическая мотивация',
    'Синтетические факты',
    'no',
    'yes',
    'no',
    TIMESTAMP '2026-01-02 10:00:00',
    'approved'
WHERE NOT EXISTS (
    SELECT 1 FROM applications WHERE telegram = 'https://t.me/e2e_seed_vera'
);

INSERT INTO applications (
    full_name,
    birth_date,
    age,
    course,
    telegram,
    motivation,
    facts,
    visited,
    fee,
    health,
    created_at,
    status
)
SELECT
    'E2E Глеб Отклонён',
    DATE '2004-04-04',
    23,
    'E2E-4',
    'https://t.me/e2e_seed_gleb',
    'Синтетическая мотивация',
    'Синтетические факты',
    'no',
    'no',
    'no',
    TIMESTAMP '2026-01-01 10:00:00',
    'rejected'
WHERE NOT EXISTS (
    SELECT 1 FROM applications WHERE telegram = 'https://t.me/e2e_seed_gleb'
);

INSERT INTO applications (
    full_name,
    birth_date,
    age,
    course,
    telegram,
    motivation,
    facts,
    visited,
    fee,
    health,
    health_details,
    created_at,
    status
)
SELECT
    'E2E Дмитрий Обработка',
    DATE '2004-05-05',
    24,
    'E2E-5',
    'https://t.me/e2e_seed_dmitry',
    'Синтетическая мотивация для обработки',
    'Синтетические факты для обработки',
    'no',
    'yes',
    'yes',
    'Синтетическая аллергия',
    TIMESTAMP '2026-01-05 10:00:00',
    'under_review'
WHERE NOT EXISTS (
    SELECT 1 FROM applications WHERE telegram = 'https://t.me/e2e_seed_dmitry'
);

-- Повторный e2e-прогон: возвращаем обрабатываемую заявку в исходное состояние.
DELETE FROM application_status_history
WHERE application_id = (
    SELECT id FROM applications WHERE telegram = 'https://t.me/e2e_seed_dmitry'
);

UPDATE applications
SET status = 'under_review'
WHERE telegram = 'https://t.me/e2e_seed_dmitry';

INSERT INTO application_consents (
    application_id,
    consent_school,
    consent_responsibility,
    consent_refund
)
SELECT id, true, true, true
FROM applications
WHERE telegram = 'https://t.me/e2e_seed_dmitry'
ON CONFLICT (application_id) DO UPDATE
SET consent_school = EXCLUDED.consent_school,
    consent_responsibility = EXCLUDED.consent_responsibility,
    consent_refund = EXCLUDED.consent_refund;

INSERT INTO applications (
    full_name,
    birth_date,
    age,
    course,
    telegram,
    motivation,
    facts,
    visited,
    fee,
    health,
    created_at,
    status
)
SELECT
    'E2E Елена Команда',
    DATE '2004-06-06',
    22,
    'E2E-6',
    'https://t.me/e2e_seed_elena',
    'Синтетическая мотивация для команды',
    'Синтетические факты для команды',
    'no',
    'yes',
    'no',
    TIMESTAMP '2026-01-06 10:00:00',
    'approved'
WHERE NOT EXISTS (
    SELECT 1 FROM applications WHERE telegram = 'https://t.me/e2e_seed_elena'
);

INSERT INTO applications (
    full_name,
    birth_date,
    age,
    course,
    telegram,
    vk,
    motivation,
    facts,
    visited,
    fee,
    health,
    created_at,
    status
)
SELECT
    'E2E Игорь Куратор',
    DATE '2004-07-07',
    23,
    'E2E-7',
    'https://t.me/e2e_seed_igor',
    'https://vk.com/e2e_igor',
    'Синтетическая мотивация для куратора',
    'Синтетические факты для куратора',
    'no',
    'yes',
    'no',
    TIMESTAMP '2026-01-07 10:00:00',
    'approved'
WHERE NOT EXISTS (
    SELECT 1 FROM applications WHERE telegram = 'https://t.me/e2e_seed_igor'
);

-- Тестовая БД: перед прогоном убираем команды/кураторов прошлых запусков.
UPDATE applications SET team_id = NULL WHERE team_id IS NOT NULL;
UPDATE teams SET curator_id = NULL;
DELETE FROM teams;
DELETE FROM curator_sessions;
DELETE FROM curators;
