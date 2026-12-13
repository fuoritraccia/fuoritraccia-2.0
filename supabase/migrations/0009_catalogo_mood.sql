-- 0009 — Catalogo album condiviso, tag, mood, liste personali, wishlist/digitale.
-- SOLO ADDITIVA e idempotente: nuove tabelle + colonne con "if not exists".
-- Nessun dato esistente viene cancellato o riscritto.
--
-- ATTENZIONE: il codice dell'app (CollectionApp) usa già collection_items.status
-- ('In Collezione' | 'Wishlist'), .downloaded e format 'vinile'|'cd'|'mp3', ma
-- le migrazioni 0001-0008 non li definiscono. Qui li dichiariamo con
-- "if not exists": se esistono già nel database reale, restano come sono.

create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------
-- 1. MOOD (le 8 atmosfere) e TAG
-- ---------------------------------------------------------------------
create table if not exists public.moods (
  key        text primary key,            -- = chiave in src/data/atmospheres.js
  label      text not null,
  gloss      text,
  sort_order smallint not null default 0
);

create table if not exists public.tags (
  id          integer generated always as identity primary key,
  slug        text not null unique,
  label       text not null,
  kind        text not null check (kind in ('genre','descriptor','scene','era')),
  description text
);

-- Alias grezzi (es. i tag di Last.fm, in minuscolo) -> tag curato.
create table if not exists public.tag_aliases (
  alias  text primary key,
  tag_id integer not null references public.tags (id) on delete cascade
);
create index if not exists tag_aliases_tag_idx on public.tag_aliases (tag_id);

-- Quanto un tag "porta" verso un mood (1-100). È la regola che sostituisce l'IA.
create table if not exists public.tag_moods (
  tag_id   integer not null references public.tags (id) on delete cascade,
  mood_key text    not null references public.moods (key) on delete cascade,
  weight   smallint not null check (weight between 1 and 100),
  primary key (tag_id, mood_key)
);
create index if not exists tag_moods_mood_idx on public.tag_moods (mood_key);

-- ---------------------------------------------------------------------
-- 2. CATALOGO ALBUM
-- ---------------------------------------------------------------------
create table if not exists public.albums (
  id                    uuid primary key default gen_random_uuid(),
  title                 text not null,
  artist                text not null,
  -- stessa normalizzazione di cover_cache / album_links (api/cover.js normalize())
  title_norm            text not null,
  artist_norm           text not null,
  year                  smallint check (year is null or year between 1860 and 2100),
  cover_url             text,
  mb_release_group_id   uuid unique,
  discogs_master_id     bigint unique,
  lastfm_listeners      integer,           -- popolarità, per l'ordinamento
  tags_fetched_at       timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint albums_artist_title_unique unique (artist_norm, title_norm)
);
create index if not exists albums_year_idx        on public.albums (year);
create index if not exists albums_artist_trgm_idx on public.albums using gin (artist_norm gin_trgm_ops);
create index if not exists albums_title_trgm_idx  on public.albums using gin (title_norm gin_trgm_ops);

drop trigger if exists albums_set_updated_at on public.albums;
create trigger albums_set_updated_at
  before update on public.albums
  for each row execute function public.set_updated_at();

-- Tag grezzi come arrivano dalla fonte: permettono di RIMAPPARE la tassonomia
-- senza richiamare le API.
create table if not exists public.album_raw_tags (
  album_id uuid not null references public.albums (id) on delete cascade,
  raw_tag  text not null,
  count    integer not null default 0,
  source   text not null default 'lastfm',
  primary key (album_id, raw_tag)
);

-- Tag curati assegnati all'album (risultato della mappatura).
create table if not exists public.album_tags (
  album_id uuid not null references public.albums (id) on delete cascade,
  tag_id   integer not null references public.tags (id) on delete cascade,
  weight   smallint not null check (weight between 1 and 100),
  primary key (album_id, tag_id)
);
create index if not exists album_tags_tag_idx on public.album_tags (tag_id, weight desc);

-- Punteggio album x mood, ricalcolato dopo ogni import/rimappatura.
-- La formula sta SOLO qui: si cambia senza toccare i dati.
create materialized view if not exists public.album_mood_scores as
  select at.album_id,
         tm.mood_key,
         least(100, round(sum(at.weight * tm.weight) / 100.0))::smallint as score
  from public.album_tags at
  join public.tag_moods tm on tm.tag_id = at.tag_id
  group by at.album_id, tm.mood_key;
create unique index if not exists album_mood_scores_pk   on public.album_mood_scores (album_id, mood_key);
create index        if not exists album_mood_scores_mood on public.album_mood_scores (mood_key, score desc);

create or replace function public.refresh_album_mood_scores()
returns void language plpgsql security definer set search_path = public as $$
begin
  refresh materialized view concurrently public.album_mood_scores;
end $$;
revoke all on function public.refresh_album_mood_scores() from public;
grant execute on function public.refresh_album_mood_scores() to service_role;

-- ---------------------------------------------------------------------
-- 3. RICERCA (nessuna IA): mood + tag + anno + testo
--    p_match: 'all' = servono tutti i mood/tag richiesti; 'any' = almeno uno.
-- ---------------------------------------------------------------------
create or replace function public.search_albums(
  p_moods     text[]   default null,
  p_tags      text[]   default null,
  p_match     text     default 'all',
  p_min_score smallint default 40,
  p_year_from smallint default null,
  p_year_to   smallint default null,
  p_q         text     default null,
  p_limit     integer  default 24,
  p_offset    integer  default 0
)
returns table (album_id uuid, title text, artist text, year smallint,
               cover_url text, mood_score integer)
language sql stable security invoker set search_path = public as $$
  with m as (
    select s.album_id, sum(s.score)::int as total, count(*) as n
    from public.album_mood_scores s
    where p_moods is not null and cardinality(p_moods) > 0
      and s.mood_key = any (p_moods) and s.score >= p_min_score
    group by s.album_id
  )
  select a.id, a.title, a.artist, a.year, a.cover_url, coalesce(m.total, 0)::int
  from public.albums a
  left join m on m.album_id = a.id
  where (p_moods is null or cardinality(p_moods) = 0
         or (m.album_id is not null
             and (p_match = 'any' or m.n = cardinality(p_moods))))
    and (p_tags is null or cardinality(p_tags) = 0
         or (select count(distinct t.slug)
             from public.album_tags x join public.tags t on t.id = x.tag_id
             where x.album_id = a.id and t.slug = any (p_tags))
            >= case when p_match = 'any' then 1 else cardinality(p_tags) end)
    and (p_year_from is null or a.year >= p_year_from)
    and (p_year_to   is null or a.year <= p_year_to)
    and (p_q is null or p_q = ''
         or a.artist_norm ilike '%' || lower(p_q) || '%'
         or a.title_norm  ilike '%' || lower(p_q) || '%')
  order by coalesce(m.total, 0) desc, a.lastfm_listeners desc nulls last, a.id
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;
grant execute on function public.search_albums(text[], text[], text, smallint, smallint, smallint, text, integer, integer)
  to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Lato utente: collegamento al catalogo, wishlist, digitale
-- ---------------------------------------------------------------------
alter table public.collection_items
  add column if not exists status     text    default 'In Collezione',  -- 'In Collezione' | 'Wishlist'
  add column if not exists downloaded boolean default false,
  add column if not exists album_id   uuid references public.albums (id) on delete set null;

-- Il vecchio vincolo sui formati (0001) non ammette 'vinile'/'cd'/'mp3' che
-- l'app scrive: lo rimuoviamo. I valori canonici li gestisce l'app.
alter table public.collection_items
  drop constraint if exists collection_items_format_check;

create index if not exists collection_items_user_status_idx on public.collection_items (user_id, status);
create index if not exists collection_items_album_idx       on public.collection_items (album_id);

alter table public.favorites
  add column if not exists album_id uuid references public.albums (id) on delete set null;
create index if not exists favorites_album_idx on public.favorites (album_id);

-- ---------------------------------------------------------------------
-- 5. Liste personali
-- ---------------------------------------------------------------------
create table if not exists public.lists (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  description text,
  is_public   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists lists_user_idx on public.lists (user_id);

drop trigger if exists lists_set_updated_at on public.lists;
create trigger lists_set_updated_at
  before update on public.lists
  for each row execute function public.set_updated_at();

create table if not exists public.list_items (
  id          uuid primary key default gen_random_uuid(),
  list_id     uuid not null references public.lists (id) on delete cascade,
  album_id    uuid references public.albums (id) on delete cascade,
  favorite_id uuid references public.favorites (id) on delete cascade,
  position    integer not null default 0,
  added_at    timestamptz not null default now(),
  constraint list_items_one_ref check ((album_id is not null)::int + (favorite_id is not null)::int = 1)
);
create unique index if not exists list_items_album_uq    on public.list_items (list_id, album_id)    where album_id is not null;
create unique index if not exists list_items_favorite_uq on public.list_items (list_id, favorite_id) where favorite_id is not null;

-- ---------------------------------------------------------------------
-- 6. RLS e permessi
-- ---------------------------------------------------------------------
-- Catalogo, tag e mood: lettura pubblica, scrittura solo service_role.
do $$
declare t text;
begin
  foreach t in array array['moods','tags','tag_moods','albums','album_tags'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: lettura pubblica" on public.%I', t, t);
    execute format('create policy "%s: lettura pubblica" on public.%I for select using (true)', t, t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Solo import/backend.
alter table public.tag_aliases   enable row level security;
alter table public.album_raw_tags enable row level security;
grant all on public.tag_aliases, public.album_raw_tags to service_role;

grant select on public.album_mood_scores to anon, authenticated;
grant all    on public.album_mood_scores to service_role;

-- Liste: ciascuno le sue; quelle pubbliche le legge chiunque.
alter table public.lists      enable row level security;
alter table public.list_items enable row level security;
grant select, insert, update, delete on public.lists, public.list_items to authenticated;
grant select on public.lists, public.list_items to anon;
grant all on public.lists, public.list_items to service_role;

drop policy if exists "liste: lettura" on public.lists;
create policy "liste: lettura" on public.lists for select
  using (auth.uid() = user_id or is_public);
drop policy if exists "liste: inserimento proprio" on public.lists;
create policy "liste: inserimento proprio" on public.lists for insert
  with check (auth.uid() = user_id);
drop policy if exists "liste: modifica propria" on public.lists;
create policy "liste: modifica propria" on public.lists for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "liste: cancellazione propria" on public.lists;
create policy "liste: cancellazione propria" on public.lists for delete
  using (auth.uid() = user_id);

drop policy if exists "voci lista: lettura" on public.list_items;
create policy "voci lista: lettura" on public.list_items for select
  using (exists (select 1 from public.lists l
                 where l.id = list_id and (l.user_id = auth.uid() or l.is_public)));
drop policy if exists "voci lista: scrittura propria" on public.list_items;
create policy "voci lista: scrittura propria" on public.list_items for all
  using (exists (select 1 from public.lists l where l.id = list_id and l.user_id = auth.uid()))
  with check (exists (select 1 from public.lists l where l.id = list_id and l.user_id = auth.uid()));
