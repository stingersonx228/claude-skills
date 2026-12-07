-- Фундамент: схема private для внутренней логики, коды ошибок, требование входа, лимиты тяжёлых API.
-- Переименуй файл в <timestamp>_foundation.sql (supabase migration new foundation) и положи этот текст внутрь.

create extension if not exists pgcrypto with schema extensions;

-- private не видна через PostgREST (её нет в exposed schemas), но функции в ней можно звать из RPC.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Ошибка с кодом контракта: фронт переводит message, detail — какое поле не прошло.
create or replace function private.err(p_code text, p_detail text default null, p_hint text default null)
returns void language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = p_code, detail = coalesce(p_detail, ''), hint = coalesce(p_hint, '');
end $$;

create or replace function private.require_auth() returns uuid
language plpgsql stable set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then perform private.err('NOT_AUTHENTICATED'); end if;
  return v;
end $$;

-- ---------------------------------------------------------------- пример таблицы и RLS
-- Шаблон для каждой новой таблицы: RLS включён, всё отозвано, выдано только нужное, запись — через RPC.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(btrim(display_name)) <= 50),
  locale text not null default 'ru' check (locale in ('ru', 'kk', 'en')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, locale) on public.profiles to authenticated;

create policy profiles_read_own on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Профиль создаётся триггером при регистрации.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------- лимит тяжёлых API
-- Счётчик в базе общий для всех инстансов Vercel и не обнуляется при холодном старте.

create table if not exists private.api_hits (
  user_id uuid not null,
  kind text not null,
  at timestamptz not null default now()
);
create index if not exists api_hits_user_kind_at on private.api_hits (user_id, kind, at);
alter table private.api_hits enable row level security;
revoke all on private.api_hits from public, anon, authenticated;

create or replace function public.api_rate_hit(p_kind text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_auth();
  v_limit int;
  v_window interval;
  v_count int;
begin
  -- Лимиты зашиты здесь: клиент выбирает только вид запроса.
  case p_kind
    when 'ai' then v_limit := 6; v_window := interval '10 minutes';
    else perform private.err('VALIDATION_FAILED', 'kind');
  end case;

  -- Параллельные запросы одного пользователя не проскочат мимо счётчика.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || p_kind, 0));
  delete from private.api_hits where user_id = v_user and kind = p_kind and at < now() - v_window;
  select count(*) into v_count from private.api_hits where user_id = v_user and kind = p_kind;
  if v_count >= v_limit then return false; end if;
  insert into private.api_hits (user_id, kind) values (v_user, p_kind);
  return true;
end $$;

revoke execute on function public.api_rate_hit(text) from public, anon;
grant execute on function public.api_rate_hit(text) to authenticated;

-- ---------------------------------------------------------------- шаблон RPC
-- create or replace function public.do_something(p_x uuid) returns ...
-- language plpgsql security definer set search_path = '' as $$
-- declare v_uid uuid := private.require_auth();
-- begin
--   -- 1) валидация входа → private.err('VALIDATION_FAILED', 'x')
--   -- 2) проверка прав (участник? владелец?) → private.err('FORBIDDEN')
--   -- 3) блокировка строки for update, если операция должна быть идемпотентной
--   -- 4) запись; возвращать только то, что вызывающему можно видеть
-- end $$;
-- revoke execute on function public.do_something(uuid) from public, anon;
-- grant execute on function public.do_something(uuid) to authenticated;
