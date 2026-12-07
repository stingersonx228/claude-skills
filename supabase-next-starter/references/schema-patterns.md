# Паттерны схемы Supabase

## Содержание
1. Таблица: шаблон
2. RPC: шаблон и чек-лист
3. Тайные связи (кто с кем)
4. Идемпотентность и гонки
5. pg_cron, pg_net, Vault
6. Realtime
7. Storage
8. Удаление аккаунта и персональные данные
9. Миграции

## 1. Таблица

```sql
create table public.items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  created_at timestamptz not null default now()
);
create index items_owner_idx on public.items (owner_id);

alter table public.items enable row level security;
revoke all on public.items from anon, authenticated;
grant select, insert, update, delete on public.items to authenticated;  -- только если клиент пишет напрямую

create policy items_own on public.items for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
```

Почему так:
- `revoke all` + точечный `grant`: Supabase по умолчанию раздаёт права ролям, и забытая политика превращается в дыру.
- `(select auth.uid())` в политике вычисляется один раз на запрос, а не на строку (advisor `auth_rls_initplan`).
- `check` на длину и формат — вторая линия обороны после zod на клиенте.
- Индексы на внешние ключи — advisor ругается, и удаление каскадом без них медленное.
- Таблица с RLS и без политик — нормальный способ сказать «только через RPC».
- Ссылки между сущностями игры/команды — на id участия (`members.id`), а не на `auth.users.id`: после удаления аккаунта строка участия остаётся как «вышедший» с `user_id = null`, история не разваливается.

## 2. RPC

```sql
create or replace function public.rename_item(p_id uuid, p_title text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_auth();
begin
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 120 then
    perform private.err('VALIDATION_FAILED', 'title');
  end if;
  update public.items set title = btrim(p_title) where id = p_id and owner_id = v_uid;
  if not found then perform private.err('NOT_FOUND'); end if;
end $$;
revoke execute on function public.rename_item(uuid, text) from public, anon;
grant execute on function public.rename_item(uuid, text) to authenticated;
```

Чек-лист каждой функции:
- `security definer` → обязательно `set search_path = ''` и полные имена объектов;
- первая строка — кто вызывает (`private.require_auth()`), дальше — имеет ли право на эту строку;
- возвращает только поля, которые вызывающему можно видеть (особенно для `returns table`/`setof`);
- `revoke execute from public, anon` — по умолчанию функции доступны всем;
- функции-помощники кладутся в `private` и не выдаются в API.

## 3. Тайные связи

Когда продукт обещает «X не узнает Y» (анонимный чат, тайный Санта, слепое ревью):
- связь хранится в таблице, которую участник не может читать целиком (select-политика только для «своей» стороны);
- клиент получает данные через RPC, где набор полей проверен руками: никаких id второй стороны, косвенных признаков (время создания, порядок, счётчики);
- все id случайные uuid, `created_at` одинаковый в пределах одной операции — порядок вставки не выдаёт связи;
- сообщения/события не содержат id автора-тайны, только роль (`author_role = 'santa'`);
- **дифференциальный тест**: две разные раскладки, один сценарий от лица каждого участника — всё, что он видит, кроме своей пары, обязано совпасть (`assets/supabase/tests/differential.example.mjs`).

## 4. Идемпотентность и гонки

- Операция «один раз» (жеребьёвка, оплата, закрытие) — `select ... for update` на родительскую строку + проверка статуса → `private.err('ALREADY_DONE')`.
- Счётчики и лимиты — `pg_advisory_xact_lock(hashtextextended(key, 0))`.
- Повтор от клиента (двойной клик, ретрай сети) — `client_id uuid` от клиента + `unique` на него.

## 5. pg_cron, pg_net, Vault

```sql
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'my-job';
    perform cron.schedule('my-job', '*/5 * * * *', 'select private.my_job()');
  end if;
end $$;
```

- Обёртка `if exists` позволяет той же миграции пройти на локальном Postgres без расширения.
- Время в cron — UTC.
- Внешние HTTP (почта, мессенджер) — очередь-таблица `private.outbox` + cron раз в минуту + `net.http_post`; ответы читаются из `net._http_response`.
- Ключи: `select decrypted_secret from vault.decrypted_secrets where name = 'mail_api_key'`. В Vault ключи кладёт человек через дашборд/SQL, не миграцией. Обрезай пробелы (`btrim`) — их часто вставляют вместе с ключом.
- Почта без своего домена: транзакционный API (например, Mailjet) с подтверждённым адресом отправителя; встроенный SMTP Supabase — несколько писем в час, для входа жюри не хватит. Коды входа — свой SMTP в настройках Auth.
- Частоту писем ограничивай (не чаще раза в 15 минут на чат и сторону).

## 6. Realtime

- В `supabase_realtime` добавляй только таблицы, где строку целиком можно отдать подписчику: Realtime отдаёт всю строку, а RLS проверяет только видимость.
- Тайные поля — в другой таблице, не в публикуемой.

## 7. Storage

- Приватный бакет, политики по пути `<user_id>/...`: `(storage.foldername(name))[1] = (select auth.uid())::text`.
- Ограничь `file_size_limit` и `allowed_mime_types` на бакете.
- Картинки пользователей перекодируй на клиенте в JPEG (убирает EXIF и SVG-скрипты); внешние URL картинок не принимай — только свои файлы.

## 8. Удаление аккаунта и ПДн

- RPC `delete_my_account()`: владельцы сущностей сначала передают права (`OWNER_MUST_TRANSFER`), участие помечается вышедшим, личные данные стираются.
- Не собирай телефон и адрес без необходимости; если бонус требует (доставка) — отдельная таблица, доступ только нужной стороне, автоудаление по cron.

## 9. Миграции

- Один способ на команду: файлы `supabase/migrations/<timestamp>_<name>.sql` + `supabase db push`.
- Если применяешь через MCP `apply_migration` — имя = имя файла без timestamp, и сразу проверь `list_migrations`.
- Миграция идемпотентна там, где это дёшево (`if not exists`, `create or replace`, `drop trigger if exists`).
- Каждую миграцию сначала прогоняй `pnpm test:db`.
- Демо-данные — функцией `private.seed_demo_data()`, которую можно вызвать снова, а не однократным insert.
