# Тесты

## Права в базе: `pnpm test:db`

`assets/supabase/tests/harness.mjs` поднимает встроенный Postgres 17 (пакет `embedded-postgres`, без Docker), создаёт роли `anon`/`authenticated`/`service_role`, схему `auth` с `auth.uid()`/`auth.jwt()` как в Supabase, применяет все миграции по порядку и:
- печатает аудит: таблицы без RLS, политики `true`, `security definer` без `search_path`, функции в API, view в обход RLS, прямая запись anon;
- запускает сценарии от имени ролей.

Помощники сценария: `h.createUser({email})`, `h.asUser(uid, sql, params)`, `h.asAnon(sql)`, `h.asService(sql)`, `h.q(sql)` (как postgres), `h.rejects(promise, /re/ | {message, detail})`, `h.assert`, `h.log`.

Что покрыть в первую очередь:
1. anon ничего не читает и не вызывает;
2. пользователь не видит чужие строки ни одной таблицы;
3. каждый код ошибки RPC (валидация, права, повтор);
4. главная гарантия продукта — дифференциальным тестом (см. `differential.example.mjs`: две разные раскладки, один сценарий, сравнение всего, что видит участник, с заменой uuid и времени на метки);
5. демо-сброс не трогает чужие данные.

Если в проекте нет расширений (`pg_cron`, `pg_net`, `vault`) локально — оборачивай их использование в `if exists (select 1 from pg_extension ...)`.

## Доказательство на проде

Тот же запрос от админа и от пользователя (SQL editor):

```sql
begin;
select set_config('request.jwt.claims', '{"sub":"<uid>","role":"authenticated"}', true);
set local role authenticated;
select count(*) from public.<таблица> where <условие>;
rollback;
```

Временная таблица под ролью `authenticated` требует `grant all on <tmp> to authenticated`. Всегда `rollback`.

## Unit: Vitest

Чистые функции (`safeNext`, `errorCode`, парсеры ссылок, ИИ-фолбэк, переводы). jsdom + Testing Library для компонентов с логикой.

## e2e: Playwright

- `assets/playwright.config.ts`: проекты `mobile` (Pixel 7) и `desktop`, без `E2E_BASE_URL` — локальный `build && start`, с ним — прогон по проду.
- Тесты сценария жюри: вход демо-героем, основной путь, Realtime без перезагрузки (две страницы в одном тесте), язык по `Accept-Language`, локализованный 404.
- Тяжёлые тесты, меняющие общие демо-данные, запускай только в одном проекте (`test.skip(project.name !== 'mobile')`), иначе они мешают друг другу.
- Перед защитой: прогон по проду, лог сохранить.
