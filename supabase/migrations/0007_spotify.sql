-- =====================================================================
-- FUORITRACCIA — Spotify: collegamento account e abbinamento dispositivi
-- Da eseguire nel SQL Editor di Supabase (dopo 0001..0006).
--
-- NATURA DI QUESTA MIGRATION. Le tre tabelle sono state create a mano
-- direttamente su Supabase, prima che esistesse questo file: qui lo schema
-- viene messo sotto controllo di versione, non introdotto. Colonne, vincoli
-- e policy riproducono la forma reale letta dal database il 2026-09-11 —
-- niente di inventato.
--
-- MA NON E' SOLO DOCUMENTAZIONE: va eseguita. Le tabelle create a mano sono
-- rimaste **senza privilegi per `service_role`**, quindi ogni query dalle
-- funzioni rispondeva:
--     42501 — permission denied for table spotify_oauth_state
-- Postgres blocca la query prima ancora di valutare la RLS: i GRANT non sono
-- un doppione delle policy, sono il controllo che viene prima. E' la stessa
-- lezione della migration 0003 su user_profiles. Finche' questa non gira, il
-- callback OAuth risponde sempre `?spotify_error=state_lookup_failed`.
--
-- Ri-eseguibile senza danni: `create table if not exists`, `drop policy if
-- exists` prima di ogni `create policy`, grant idempotenti per natura.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. spotify_oauth_state — state OAuth in attesa di callback (effimero)
-- ---------------------------------------------------------------------
-- Lega lo `state` dell'OAuth all'utente che ha avviato il collegamento: da
-- Spotify non torna nient'altro che lo identifichi. E' insieme la protezione
-- CSRF e il filo che ricuce il ritorno alla sessione giusta. Riga usa e
-- getta, TTL 10 minuti, consumata (delete) dal callback appena letta.
create table if not exists public.spotify_oauth_state (
  state      text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

comment on table public.spotify_oauth_state is
  'State OAuth Spotify in attesa di callback. Usa e getta, TTL 10 minuti. Solo il backend (service role) vi accede.';

-- RLS attiva e NESSUNA policy: e' voluto. Questa tabella non e' affare del
-- browser — nessun grant ad anon/authenticated, solo il service_role, che
-- alla RLS non e' soggetto.
alter table public.spotify_oauth_state enable row level security;

grant all on public.spotify_oauth_state to service_role;

-- ---------------------------------------------------------------------
-- 2. spotify_accounts — token per utente
-- ---------------------------------------------------------------------
-- `user_id` e' la PRIMARY KEY: e' su questo vincolo che si appoggia
-- l'upsert del callback (`onConflict: "user_id"`). Senza, ricollegare
-- Spotify aggiungerebbe una riga invece di aggiornarla, lasciando due token
-- buoni e nessun modo di sapere quale usare.
--
-- Attenzione a due NOT NULL, che vincolano il codice che ci scrive:
-- `refresh_token` e `scope`. Spotify li restituisce sempre allo scambio del
-- code (grant_type=authorization_code), ma NON sempre rimanda un
-- refresh_token quando si rinnova un token: chi scrivera' il refresh deve
-- omettere la colonna, non passarla a null, o l'update fallisce.
--
-- `client_id` e `client_secret_encrypted` esistono nello schema ma non sono
-- usate da api/spotify/*.js: sono lo spazio per credenziali Spotify per
-- singolo utente, se un giorno servira'.
create table if not exists public.spotify_accounts (
  user_id                 uuid primary key references auth.users (id) on delete cascade,
  access_token            text not null,
  refresh_token           text not null,
  expires_at              timestamptz not null,
  scope                   text not null,
  spotify_user_id         text,
  client_id               text,
  client_secret_encrypted text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

comment on table public.spotify_accounts is
  'Token Spotify per utente, scritti solo dal callback OAuth (service role). access_token e refresh_token non sono leggibili dal client: vedi i grant per colonna.';

alter table public.spotify_accounts enable row level security;

-- Policy gia' presente nel database, riprodotta qui con lo stesso nome.
-- `for all` copre select/insert/update/delete sulla propria riga.
drop policy if exists "utenti gestiscono i propri token spotify" on public.spotify_accounts;
create policy "utenti gestiscono i propri token spotify"
  on public.spotify_accounts for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant all on public.spotify_accounts to service_role;

-- GRANT PER COLONNA, ed e' una restrizione deliberata rispetto alla policy
-- qui sopra. La policy dice "la tua riga e' tua", ma una policy non concede
-- privilegi: senza GRANT il client non tocca niente comunque. Concediamo
-- quindi la sola lettura delle colonne che servono a mostrare "connesso
-- come ..." — e teniamo access_token e refresh_token fuori dalla portata del
-- browser. Un refresh token nelle mani del client sarebbe un accesso
-- permanente allo Spotify dell'utente, indipendente dalla nostra sessione e
-- non revocabile facendo logout.
-- Conseguenza pratica: dal client `select *` fallisce, vanno elencate le
-- colonne. Chi deve USARE il token passa da una funzione serverless.
-- Per dare al client pieno accesso alla propria riga (sconsigliato) basta
-- sostituire questa riga con: grant all on public.spotify_accounts to authenticated;
grant select (user_id, spotify_user_id, scope, expires_at, created_at, updated_at)
  on public.spotify_accounts to authenticated;

-- ---------------------------------------------------------------------
-- 3. device_pairings — abbinamento di un dispositivo a un account
-- ---------------------------------------------------------------------
-- Non ancora usata da nessuna funzione o isola: qui si versiona lo schema
-- esistente, l'uso arrivera' dopo. `pairing_code` e' unico perche' e' la
-- chiave che il dispositivo mostra e l'utente digita; `user_id` e' nullable
-- perche' la riga nasce prima che si sappia di chi sia — e' l'abbinamento a
-- riempirlo.
create table if not exists public.device_pairings (
  id           uuid primary key default gen_random_uuid(),
  pairing_code text not null,
  user_id      uuid references auth.users (id) on delete cascade,
  device_token text,
  status       text default 'pending',
  created_at   timestamptz default now(),
  expires_at   timestamptz not null,
  constraint device_pairings_pairing_code_key unique (pairing_code)
);

comment on table public.device_pairings is
  'Abbinamento di un dispositivo a un account via codice. user_id resta null finche'' l''abbinamento non e'' confermato.';

alter table public.device_pairings enable row level security;

-- Policy gia' presente nel database, riprodotta qui con lo stesso nome.
drop policy if exists "utenti vedono i propri pairing" on public.device_pairings;
create policy "utenti vedono i propri pairing"
  on public.device_pairings for select
  using (auth.uid() = user_id);

grant all on public.device_pairings to service_role;

-- La policy qui sopra e' di sola lettura, quindi al client basta il select.
-- Le righe le crea e le aggiorna il backend con la service role key.
grant select on public.device_pairings to authenticated;

-- ---------------------------------------------------------------------
-- Pulizia delle righe scadute
-- ---------------------------------------------------------------------
-- Non c'e' un job schedulato in questo progetto, e non serve: sia il
-- callback sia l'abbinamento controllano `expires_at` prima di fidarsi.
-- Sono righe inerti, non una falla. Volendo sfoltire ogni tanto:
--   delete from public.spotify_oauth_state where expires_at < now();
--   delete from public.device_pairings     where expires_at < now() and status = 'pending';
