# Деплой: Vercel + Supabase

## Регион

Функции Vercel в регионе рядом с базой (Supabase `eu-central-1` → Vercel `fra1`): `"regions": ["fra1"]` в `vercel.json`. Иначе каждый запрос к базе платит лишние 100+ мс.

## Переменные окружения

- Клиентские: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Серверные: ключи ИИ, `DEMO_USERS_PASSWORD`, токены ботов. Помечай sensitive.
- `vercel env pull` пишет sensitive-переменные пустыми — не затирай ими локальные ключи.
- `service_role`/`sb_secret_` в Next.js не нужны: если кажется, что нужны — задача решается RPC в базе. Проверяй бандл: `grep -r "sb_secret_\|service_role" .next/static` должно быть пусто.

## Бюджет деплоев

- Hobby: 100 деплоев в сутки. Preview на каждый PR в команде из четырёх съедает их за день.
- Выключи автоматические preview-деплои веток: `git.deploymentEnabled` в `vercel.json` (синтаксис сверяй с документацией Vercel для своей версии) или настройки Git в проекте. Проверь на одной ветке, что деплой не создаётся.
- Когда лимит кончился, не работают ни promote, ни redeploy — держи запасной localhost.

## Миграции на прод

- `supabase db push` из файлов репозитория (один способ на команду).
- После — `supabase gen types`, `get_advisors` (security и performance), прогон e2e по проду.
- Миграцию напарника читай целиком до применения: триггеры на существующих таблицах, гранты, cron, переименования функций.

## Фаервол

- Vercel Hobby: одно rate-limit правило. Ставь его на тяжёлые маршруты (`/api/ai`, `/api/unfurl`), порог с запасом (например, 300 в минуту), **без** `actionDuration`-бана: бан блокирует IP на весь сайт, а на площадке все за одним NAT.
- Основной лимит — в базе на пользователя (`api_rate_hit`).

## Заголовки безопасности

CSP, `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy`, `Permissions-Policy` в `next.config` → `headers()`. Для Telegram Mini App разреши встраивание только `https://web.telegram.org`. Строгий CSP без `unsafe-inline` — см. скилл `beesting`.

## Перед защитой / релизом

- Прод = main (сверь хэш коммита в Vercel).
- `curl` ключевых маршрутов: 200, 404 локализован.
- e2e по проду зелёные.
- Демо сброшено.
