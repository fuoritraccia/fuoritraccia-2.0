-- =====================================================================
-- FUORITRACCIA — profilo utente: connessioni dati (per ora solo Discogs)
-- Da eseguire una volta nel SQL Editor di Supabase (dopo 0001 e 0002).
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

create policy "profilo: lettura propria"
  on public.user_profiles for select
  using (auth.uid() = user_id);

create policy "profilo: inserimento proprio"
  on public.user_profiles for insert
  with check (auth.uid() = user_id);

create policy "profilo: modifica propria"
  on public.user_profiles for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- set_updated_at() è già definita nella migration 0001
create trigger user_profiles_set_updated_at
  before update on public.user_profiles
  for each row execute function public.set_updated_at();
