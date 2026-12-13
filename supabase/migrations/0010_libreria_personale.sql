-- 0010 — Libreria personale: UN album, tante COPIE in formati diversi.
-- Sostituisce il vecchio modello "una riga per formato" (collection_items) e i
-- Preferiti separati. Additiva: le vecchie tabelle NON vengono toccate (la
-- pulizia si fa alla fine, quando il nuovo codice è in produzione).
--
--   user_albums         un album nella libreria dell'utente (salvato, anche senza copie)
--   user_album_formats  le singole copie: formato + stato (posseduto/desiderato) + dettagli

-- ---------------------------------------------------------------------
-- 1. norm_text(): normalizzazione di artista/titolo, IDENTICA a normalize()
--    di api/cover.js (la parità è verificata da test). Serve per riconoscere
--    lo stesso album scritto in modi diversi ("Rumours (Deluxe)" = "Rumours").
-- ---------------------------------------------------------------------
create or replace function public.norm_text(s text)
returns text language sql immutable set search_path = public, pg_catalog as $$
  select btrim(
    regexp_replace(
      btrim(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  regexp_replace(
                    normalize(lower(coalesce(s, '')), NFD),
                    '[\u0300-\u036f]', '', 'g'),
                  '\s*[\(\[][^)\]]*[\)\]]', ' ', 'g'),
                '\s+-\s+(single|ep|e\.p\.)\y.*$', ' ', 'gi'),
              '\y(remaster(ed)?|deluxe( edition)?|expanded( edition)?|anniversary( edition)?|super deluxe|special edition|collector''?s edition|bonus track version|bonus tracks?|mono version|stereo version|mono|stereo|the remasters|reissue|explicit|clean|single|e\.?p\.?)\y',
              ' ', 'g'),
            '&', ' and ', 'g'),
          '[^a-z0-9]+', ' ', 'g')),
      '^(the|a|an|il|lo|la|i|gli|le|un|uno|una)\s+', '', 'i'));
$$;

-- ---------------------------------------------------------------------
-- 2. Tabelle
-- ---------------------------------------------------------------------
create table if not exists public.user_albums (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  album_id   uuid not null references public.albums (id) on delete cascade,
  notes      text,
  rating     smallint check (rating is null or rating between 1 and 5),
  added_at   timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_albums_unique unique (user_id, album_id)
);
create index if not exists user_albums_user_idx on public.user_albums (user_id, added_at desc);

create table if not exists public.user_album_formats (
  id            uuid primary key default gen_random_uuid(),
  user_album_id uuid not null references public.user_albums (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  format        text not null check (format in ('vinile','cd','digitale','cassetta','altro')),
  status        text not null check (status in ('posseduto','desiderato')),
  -- dettagli dell'edizione (tutti facoltativi)
  edition_desc     text,          -- "Ristampa 180g", "Deluxe 2CD", vinile colorato…
  edition_year     smallint check (edition_year is null or edition_year between 1860 and 2100),
  label            text,
  catalog_number   text,
  country          text,
  media_condition  text check (media_condition  is null or media_condition  in ('M','NM','VG+','VG','G+','G','F','P')),
  sleeve_condition text check (sleeve_condition is null or sleeve_condition in ('M','NM','VG+','VG','G+','G','F','P')),
  is_sealed        boolean not null default false,
  price_paid       numeric(10,2) check (price_paid is null or price_paid >= 0),
  price_currency   text default 'EUR' check (price_currency is null or price_currency in ('EUR','USD','GBP')),
  acquired_from    text,
  acquired_at      date,
  file_ref         text,          -- digitale: riferimento al file (lo userà il player)
  notes            text,
  legacy_item_id   uuid,          -- traccia del vecchio collection_items (backfill); da togliere a fine pulizia
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists uaf_user_fmt_idx    on public.user_album_formats (user_id, format, status);
create index if not exists uaf_user_album_idx  on public.user_album_formats (user_album_id);
create unique index if not exists uaf_legacy_uq on public.user_album_formats (legacy_item_id) where legacy_item_id is not null;

drop trigger if exists user_albums_set_updated_at on public.user_albums;
create trigger user_albums_set_updated_at before update on public.user_albums
  for each row execute function public.set_updated_at();
drop trigger if exists uaf_set_updated_at on public.user_album_formats;
create trigger uaf_set_updated_at before update on public.user_album_formats
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 3. add_to_library(): aggiunge un album alla libreria, creandolo nel
--    catalogo se ancora non c'è (così il catalogo cresce da solo).
--    Opzionalmente crea subito la prima copia.
-- ---------------------------------------------------------------------
create or replace function public.add_to_library(
  p_title      text,
  p_artist     text,
  p_year       smallint default null,
  p_cover_url  text     default null,
  p_format     text     default null,   -- null = solo "salvato"
  p_status     text     default 'desiderato'
) returns uuid
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_uid uuid := auth.uid();
  v_album uuid;
  v_ua uuid;
  v_tn text := norm_text(p_title);
  v_an text := norm_text(p_artist);
begin
  if v_uid is null then raise exception 'Utente non autenticato'; end if;
  if coalesce(btrim(p_title),'') = '' or coalesce(btrim(p_artist),'') = ''
     or char_length(p_title) > 200 or char_length(p_artist) > 200
     or v_tn = '' or v_an = '' then
    raise exception 'Titolo o artista non validi';
  end if;
  if p_format is not null and p_format not in ('vinile','cd','digitale','cassetta','altro') then
    raise exception 'Formato non valido';
  end if;
  if p_status not in ('posseduto','desiderato') then raise exception 'Stato non valido'; end if;

  insert into albums (title, artist, title_norm, artist_norm, year, cover_url)
  values (btrim(p_title), btrim(p_artist), v_tn, v_an, p_year, p_cover_url)
  on conflict (artist_norm, title_norm) do update
    set cover_url = coalesce(albums.cover_url, excluded.cover_url),
        year      = coalesce(albums.year, excluded.year)
  returning id into v_album;

  insert into user_albums (user_id, album_id) values (v_uid, v_album)
  on conflict (user_id, album_id) do update set updated_at = now()
  returning id into v_ua;

  if p_format is not null then
    insert into user_album_formats (user_album_id, user_id, format, status)
    values (v_ua, v_uid, p_format, p_status);
  end if;
  return v_ua;
end $$;
revoke all on function public.add_to_library(text,text,smallint,text,text,text) from public;
grant execute on function public.add_to_library(text,text,smallint,text,text,text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. RLS: ognuno vede e modifica solo la propria libreria
-- ---------------------------------------------------------------------
alter table public.user_albums        enable row level security;
alter table public.user_album_formats enable row level security;
grant select, insert, update, delete on public.user_albums, public.user_album_formats to authenticated;
grant all on public.user_albums, public.user_album_formats to service_role;

drop policy if exists "libreria: lettura propria" on public.user_albums;
create policy "libreria: lettura propria" on public.user_albums for select using (auth.uid() = user_id);
drop policy if exists "libreria: inserimento proprio" on public.user_albums;
create policy "libreria: inserimento proprio" on public.user_albums for insert with check (auth.uid() = user_id);
drop policy if exists "libreria: modifica propria" on public.user_albums;
create policy "libreria: modifica propria" on public.user_albums for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "libreria: cancellazione propria" on public.user_albums;
create policy "libreria: cancellazione propria" on public.user_albums for delete using (auth.uid() = user_id);

drop policy if exists "copie: lettura propria" on public.user_album_formats;
create policy "copie: lettura propria" on public.user_album_formats for select using (auth.uid() = user_id);
drop policy if exists "copie: inserimento proprio" on public.user_album_formats;
create policy "copie: inserimento proprio" on public.user_album_formats for insert
  with check (auth.uid() = user_id and exists (
    select 1 from public.user_albums ua where ua.id = user_album_id and ua.user_id = auth.uid()));
drop policy if exists "copie: modifica propria" on public.user_album_formats;
create policy "copie: modifica propria" on public.user_album_formats for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and exists (
    select 1 from public.user_albums ua where ua.id = user_album_id and ua.user_id = auth.uid()));
drop policy if exists "copie: cancellazione propria" on public.user_album_formats;
create policy "copie: cancellazione propria" on public.user_album_formats for delete using (auth.uid() = user_id);
