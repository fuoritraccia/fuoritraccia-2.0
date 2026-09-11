-- =====================================================================
-- FUORITRACCIA — Preferiti legati all'account
-- Da eseguire una volta nel SQL Editor di Supabase (dopo 0001..0005).
--
-- Sostituisce il vecchio salvataggio in localStorage (chiave
-- `fuoritraccia_library`, src/lib/library.js), che era per-browser e
-- sopravviveva al logout. Da qui in poi: senza login non si salva.
--
-- Distinta da `collection_items` di proposito. Lì ci sono i dischi FISICI
-- posseduti (formato, condizione, prezzo, stampa Discogs, import Excel,
-- sync Discogs); qui gli album che l'utente vuole ricordare. Due concetti
-- diversi, due tabelle: mischiarli farebbe comparire i preferiti nello
-- scaffale dei vinili veri.
--
-- album_key è lo stesso slug prodotto da albumId() lato client
-- ("artista--titolo"): identità stabile, e il "già salvato?" diventa una
-- lookup secca invece di un confronto fuzzy.
-- =====================================================================

create extension if not exists pgcrypto;

create table if not exists public.favorites (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,

  album_key   text not null,
  artist      text not null,
  title       text not null,

  genre       text,
  year        text,   -- testo, non smallint: dal modello arrivano anche "1973-74"
  description text,
  cover_url   text,

  saved_at    timestamptz not null default now(),

  constraint favorites_user_album_key unique (user_id, album_key)
);

comment on table public.favorites is
  'Preferiti dell''utente (album salvati da Scopri o Libreria). Non sono dischi posseduti: quelli stanno in collection_items.';

comment on column public.favorites.album_key is
  'Slug "artista--titolo" generato da albumId() lato client. Chiave di identità e di deduplica.';

-- ordinamento della Libreria (più recenti in cima)
create index if not exists favorites_user_saved_idx
  on public.favorites (user_id, saved_at desc);

alter table public.favorites enable row level security;

-- I privilegi di tabella servono ESPLICITAMENTE: senza, Postgres blocca la
-- query prima ancora di valutare le policy RLS, con "permission denied for
-- table favorites" (SQLSTATE 42501). Stessa lezione della migration 0003.
-- `anon` non compare di proposito: senza login non si salva niente, ed è
-- tutto il punto di questa tabella.
-- Niente `update`: un preferito si aggiunge e si toglie, non si modifica.
grant select, insert, delete on public.favorites to authenticated;
grant all                    on public.favorites to service_role;

drop policy if exists "preferiti: lettura propria" on public.favorites;
create policy "preferiti: lettura propria"
  on public.favorites for select
  using (auth.uid() = user_id);

drop policy if exists "preferiti: inserimento proprio" on public.favorites;
create policy "preferiti: inserimento proprio"
  on public.favorites for insert
  with check (auth.uid() = user_id);

drop policy if exists "preferiti: cancellazione propria" on public.favorites;
create policy "preferiti: cancellazione propria"
  on public.favorites for delete
  using (auth.uid() = user_id);
