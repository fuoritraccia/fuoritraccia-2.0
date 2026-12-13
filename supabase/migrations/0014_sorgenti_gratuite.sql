-- 0014 — Passaggio da Last.fm (chiavi a pagamento dal 1/12/2026) a MusicBrainz + ListenBrainz.
-- Rieseguibile. Cambia: nome della colonna popolarità, normalizzazione dei tag
-- MusicBrainz (che sono "voti", non percentuali), e due funzioni di servizio.

-- 1. La colonna popolarità non è più "di Last.fm": ora arriva da ListenBrainz.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'albums' and column_name = 'lastfm_listeners') then
    alter table public.albums rename column lastfm_listeners to listeners;
  end if;
end $$;
alter table public.albums add column if not exists listeners integer;  -- ascoltatori unici (ListenBrainz)

-- 2. La ricerca ordina per popolarità: ricreata con il nuovo nome di colonna.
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
  order by coalesce(m.total, 0) desc, a.listeners desc nulls last, a.id
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;
grant execute on function public.search_albums(text[], text[], text, smallint, smallint, smallint, text, integer, integer)
  to anon, authenticated;

-- 3. Rimappatura. I tag di MusicBrainz sono VOTI (1, 2, 5…), non percentuali:
--    li portiamo a 0-100 rispetto al tag più votato dello stesso album, e li
--    smorziamo se il tag migliore ha pochi voti (1 voto = 33, 2 voti = 67, 3+ = pieno).
--    Le altre fonti (peso già 0-100) restano com'erano.
create or replace function public.remap_album_tags(p_album uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.album_tags t where p_album is null or t.album_id = p_album;

  insert into public.album_tags (album_id, tag_id, weight)
  select x.album_id, x.tag_id, greatest(1, least(100, max(x.w)))::smallint
  from (
    select r.album_id, al.tag_id,
           case when r.source = 'musicbrainz'
                then round(100.0 * r.count / nullif(max(r.count) over (partition by r.album_id, r.source), 0)
                           * least(1.0, max(r.count) over (partition by r.album_id, r.source) / 3.0))
                else r.count end as w
    from public.album_raw_tags r
    join public.tag_aliases al on al.alias = r.raw_tag
    where p_album is null or r.album_id = p_album
  ) x
  where x.w >= 5
  group by x.album_id, x.tag_id;

  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.remap_album_tags(uuid) from public, anon, authenticated;
grant  execute on function public.remap_album_tags(uuid) to service_role;

-- 4. Aggiornamento in blocco della popolarità (una chiamata per ~50 album invece di 50).
create or replace function public.set_album_listeners(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.albums a
     set listeners = coalesce((r->>'l')::int, 0)
    from jsonb_array_elements(p_rows) r
   where a.mb_release_group_id = (r->>'mbid')::uuid;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.set_album_listeners(jsonb) from public, anon, authenticated;
grant  execute on function public.set_album_listeners(jsonb) to service_role;

-- 5. Potatura: tiene i N album più ascoltati e toglie gli altri, MAI quelli che
--    qualcuno ha nella propria libreria o in una lista. Ritorna quanti ne ha tolti.
create or replace function public.prune_catalog(p_keep integer)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if p_keep is null or p_keep < 100 then raise exception 'p_keep troppo basso'; end if;
  delete from public.albums a
   where a.id not in (select id from public.albums order by listeners desc nulls last, id limit p_keep)
     and not exists (select 1 from public.user_albums ua where ua.album_id = a.id)
     and not exists (select 1 from public.list_items li where li.album_id = a.id);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.prune_catalog(integer) from public, anon, authenticated;
grant  execute on function public.prune_catalog(integer) to service_role;

-- 6. Controllo avanzamento (ricreato con una colonna in più).
drop view if exists public.catalog_stats;
create view public.catalog_stats with (security_invoker = true) as
  select (select count(*) from public.albums)                                   as album_totali,
         (select count(*) from public.albums where tags_fetched_at is not null) as con_tag_scaricati,
         (select count(distinct album_id) from public.album_tags)               as con_tag_riconosciuti,
         (select count(distinct album_id) from public.album_mood_scores)        as con_mood,
         (select count(*) from public.albums where year is not null)            as con_anno,
         (select count(*) from public.albums where mb_release_group_id is not null) as con_id_musicbrainz,
         (select count(*) from public.albums where listeners is not null)       as con_popolarita;
revoke all on public.catalog_stats from public, anon, authenticated;
grant select on public.catalog_stats to service_role;
