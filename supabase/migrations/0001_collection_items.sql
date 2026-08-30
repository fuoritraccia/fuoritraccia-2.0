-- =====================================================================
-- FUORITRACCIA — Collezione (dischi fisici posseduti dall'utente)
-- Distinta e non collegata ai "Preferiti" (che restano su localStorage
-- lato client, vedi src/lib/library.js).
--
-- Esecuzione: Supabase Dashboard -> SQL Editor -> incolla ed esegui.
-- Oppure con la CLI: supabase db push
-- =====================================================================

create extension if not exists pgcrypto;

create table public.collection_items (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,

  -- identificazione album
  title              text not null,
  artist             text not null,
  original_year      smallint,        -- anno di uscita originale dell'album
  edition_year       smallint,        -- anno della stampa / edizione posseduta
  edition_desc       text,            -- es. "Ristampa 180g", "Deluxe 2CD", "Mono", vinile colorato

  -- supporto fisico
  format             text,            -- valori canonici, vedi CHECK
  label              text,            -- etichetta discografica
  catalog_number     text,            -- numero di catalogo
  country            text,            -- paese di stampa

  -- stato di conservazione (scala Discogs, media e copertina separati)
  media_condition    text,            -- M, NM, VG+, VG, G+, G, F, P
  sleeve_condition   text,            -- M, NM, VG+, VG, G+, G, F, P
  is_sealed          boolean not null default false,   -- nuovo / ancora sigillato

  -- extra
  cover_url          text,
  notes              text,

  -- meta
  added_at           timestamptz not null default now(),   -- "data di aggiunta" (modificabile)
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint collection_items_format_check check (
    format is null or format in (
      'Vinile 33 giri', 'Vinile 45 giri', 'Vinile 78 giri',
      'CD', 'Musicassetta', 'Altro'
    )
  ),
  constraint collection_items_media_condition_check check (
    media_condition is null or media_condition in ('M','NM','VG+','VG','G+','G','F','P')
  ),
  constraint collection_items_sleeve_condition_check check (
    sleeve_condition is null or sleeve_condition in ('M','NM','VG+','VG','G+','G','F','P')
  ),
  constraint collection_items_original_year_check check (
    original_year is null or original_year between 1860 and 2100
  ),
  constraint collection_items_edition_year_check check (
    edition_year is null or edition_year between 1860 and 2100
  )
);

comment on table public.collection_items is
  'Dischi fisici posseduti dall''utente (Collezione). Non collegata ai Preferiti.';

-- indici per i filtri della pagina /collezione
create index collection_items_user_id_idx     on public.collection_items (user_id);
create index collection_items_user_artist_idx on public.collection_items (user_id, artist);
create index collection_items_user_format_idx on public.collection_items (user_id, format);
create index collection_items_user_year_idx   on public.collection_items (user_id, original_year);

-- ricerca testuale (titolo + artista + etichetta + note + catalogo)
create index collection_items_search_idx on public.collection_items
  using gin (to_tsvector('simple',
    coalesce(title,'')          || ' ' ||
    coalesce(artist,'')         || ' ' ||
    coalesce(label,'')          || ' ' ||
    coalesce(catalog_number,'') || ' ' ||
    coalesce(notes,'')));

-- updated_at automatico
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger collection_items_set_updated_at
  before update on public.collection_items
  for each row execute function public.set_updated_at();

-- =====================================================================
-- RLS: ogni utente vede/modifica SOLO i propri dischi. Nessuna lettura
-- pubblica. (La condivisione futura tra account si farà con una tabella
-- collection_shares + una policy select aggiuntiva, senza toccare questa.)
-- =====================================================================
alter table public.collection_items enable row level security;

create policy "collezione: lettura propria"
  on public.collection_items for select
  using (auth.uid() = user_id);

create policy "collezione: inserimento proprio"
  on public.collection_items for insert
  with check (auth.uid() = user_id);

create policy "collezione: modifica propria"
  on public.collection_items for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "collezione: cancellazione propria"
  on public.collection_items for delete
  using (auth.uid() = user_id);
