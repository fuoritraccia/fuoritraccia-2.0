-- =====================================================================
-- FUORITRACCIA — profilo utente: connessioni dati (per ora solo Discogs)
-- Da eseguire nel SQL Editor di Supabase (dopo 0001 e 0002).
-- Ri-eseguibile senza danni: ogni oggetto viene ricreato, non duplicato.
-- =====================================================================

create table if not exists public.user_profiles (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  discogs_username  text,
  discogs_linked_at timestamptz,
  updated_at        timestamptz not null default now()
);

comment on table public.user_profiles is
  'Preferenze/connessioni per utente. discogs_username: collezione pubblica da sincronizzare.';

alter table public.user_profiles enable row level security;

-- Privilegi di tabella. Servono ESPLICITAMENTE: senza questi Postgres blocca
-- la query prima ancora di valutare le policy RLS, con "permission denied for
-- table user_profiles" (SQLSTATE 42501). Non è un doppione della RLS — sono
-- due controlli in cascata: prima il GRANT, poi la policy.
-- `anon` non compare di proposito: un profilo si legge solo da loggati.
grant select, insert, update on public.user_profiles to authenticated;
grant all    on public.user_profiles to service_role;

drop policy if exists "profilo: lettura propria" on public.user_profiles;
create policy "profilo: lettura propria"
  on public.user_profiles for select
  using (auth.uid() = user_id);

drop policy if exists "profilo: inserimento proprio" on public.user_profiles;
create policy "profilo: inserimento proprio"
  on public.user_profiles for insert
  with check (auth.uid() = user_id);

drop policy if exists "profilo: modifica propria" on public.user_profiles;
create policy "profilo: modifica propria"
  on public.user_profiles for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- set_updated_at() è già definita nella migration 0001
drop trigger if exists user_profiles_set_updated_at on public.user_profiles;
create trigger user_profiles_set_updated_at
  before update on public.user_profiles
  for each row execute function public.set_updated_at();
