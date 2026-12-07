---
name: supabase-next-starter
description: Каркас и паттерны для нового проекта на Next.js (App Router, TypeScript strict, Tailwind) + Supabase + Vercel, проверенные на продакшене хакатона. Даёт готовые файлы (SSR-клиенты Supabase и proxy обновления сессии, безопасные cookie, коды ошибок RPC, защита ?next= от open redirect, демо-вход «Войти как…», цепочка ИИ Gemini → Claude → правила с защитой от prompt injection, лимит тяжёлых API в базе) и правила безопасной схемы (RLS на каждой таблице, запись через SECURITY DEFINER RPC с search_path='', схема private, pg_cron, Vault, Realtime только для безопасных таблиц), плюс тесты прав на встроенном Postgres и Playwright mobile+desktop. Используй, когда пользователь начинает новый проект или MVP на Next.js и Supabase, просит «каркас», «стартер», «заготовку», «настроить Supabase в Next», «как правильно сделать RLS/RPC», «добавить ИИ с фолбэком», «демо-вход для жюри», «тесты прав», или переносит эти куски в существующий проект.
---

# Supabase + Next.js starter

Цель — за 10–20 минут получить проект, где безопасность по умолчанию правильная, а не «потом поправим»: браузер ходит в Supabase только с publishable key, всё чувствительное решает база через RLS и RPC, `service_role` в приложении не нужен вообще.

Готовые файлы лежат в `assets/` в тех же путях, что и в проекте. Копируй их, а не пиши заново: каждый уже исправлен после реальных находок (QA, жюри, аудит).

## Порядок сборки

1. **Проверь версию Next.js.** В новых версиях middleware называется `proxy.ts`, есть `next typegen`. Перед кодом прочитай гайд в `node_modules/next/dist/docs/`, если он есть, и сверь API.
2. **Создай проект:** `pnpm create next-app` (TS, App Router, Tailwind, ESLint, `src/`), затем `pnpm add @supabase/ssr @supabase/supabase-js zod` и, если нужны языки, `next-intl`.
3. **Скопируй каркас из `assets/`:**
   - `src/lib/supabase/{server,client,cookieOptions}.ts` и `src/proxy.ts` — SSR-клиенты и обновление сессии на каждом запросе (без него через час токен истекает и страницы падают);
   - `src/lib/errors.ts` — коды ошибок RPC и `safeNext()`;
   - `src/lib/rateLimit.ts` + RPC `api_rate_hit` из фундамент-миграции — лимит для платных и тяжёлых API;
   - по необходимости `src/app/api/demo/login/route.ts` (демо-вход) и `src/lib/ai/chain.ts` (ИИ).
4. **База:** `supabase init`, `supabase link`, затем `supabase migration new foundation` и содержимое `assets/supabase/migrations/00000000000000_foundation.sql`. Дальше каждая таблица — по правилам из `references/schema-patterns.md`.
5. **Типы:** `supabase gen types typescript --linked > supabase/database.types.ts` после каждой миграции.
6. **Тесты прав:** скопируй `assets/supabase/tests/{harness.mjs,run.mjs,rights.mjs}`, `pnpm add -D embedded-postgres pg`, скрипт `"test:db": "node supabase/tests/run.mjs"`. Это настоящий Postgres 17 с ролями Supabase на машине, прод не трогается. Подробности: `references/testing.md`.
7. **e2e:** `assets/playwright.config.ts` (проекты mobile Pixel 7 + desktop, `E2E_BASE_URL` для прогона по проду).
8. **Окружение:** `.env.local` (в `.gitignore`) и `.env.example` без значений. На клиент только `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
9. **Деплой:** `references/deploy.md` — регион функций рядом с базой, бюджет деплоев, миграции, фаервол.

Перед каждым коммитом: `pnpm lint && pnpm typecheck && pnpm build` (+ `pnpm test:db`, если менялась база).

## Главные правила схемы (коротко)

Полностью, с примерами и причинами, — в `references/schema-patterns.md`. Самое важное:

- **RLS на каждой таблице** и `revoke all ... from anon, authenticated`, затем `grant` ровно того, что нужно. Запись от клиента напрямую — только в свои строки (свой профиль, свой список); всё остальное через RPC.
- **RPC = `security definer` + `set search_path = ''`**, полные имена (`public.t`, `auth.uid()`), проверка прав внутри функции, `revoke execute ... from public, anon`.
- **Внутренняя логика в схеме `private`** — её нет в API, но её можно звать из RPC и cron.
- **Ошибки — `private.err('CODE', 'поле')`**, фронт переводит код. База не хранит пользовательские тексты.
- **Секрет связи храни там, где клиент его не прочитает.** Если «кто с кем связан» — тайна, связь живёт в таблице без select-политики для участников, а клиенту отдаются только RPC с безопасным набором полей. Realtime публикуй только для таблиц, где строку целиком можно показать подписчику.
- **Фоновые задачи — `pg_cron`**, ключи внешних сервисов — `vault.decrypted_secrets`, HTTP-вызовы из базы — `pg_net`.

## Next.js: что важно не сломать

`references/next-wiring.md`. Коротко: серверный клиент на каждый запрос (не синглтон), cookie `secure` только на https (иначе локальный `next start` в Safari теряет сессию), `getUser()` в proxy, `safeNext()` на любом `?next=`, демо-вход через обычный `signInWithPassword` с проверкой `Origin`, язык без префикса в URL (cookie → Accept-Language), часовой пояс пользователя явно в `next-intl` (сервер Vercel живёт в UTC).

## ИИ

`references/ai-fallback.md`. Цепочка провайдеров по наличию ключа, строгий JSON по zod-схеме, данные пользователя в теге `<data>` с экранированием, проверка ответа модели, полезный ответ без модели, лимит запросов в базе. В модель не уходят имена, email и id.

## Как работать с пользователем

- Если проект уже есть — не перезаписывай его файлы целиком: сравни с шаблоном и перенеси недостающее.
- Аудит `harness.mjs` предупредит «no identity check» у RPC, где проверка сделана через `private.require_auth()`, — это ожидаемо; проверь функцию глазами и двигайся дальше.
- Для глубокого аудита безопасности готового проекта (CSP, Turnstile, 2FA) используй скилл `beesting`, если он установлен.
