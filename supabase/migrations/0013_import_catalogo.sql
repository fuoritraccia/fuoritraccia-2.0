-- 0013 — Strumenti per l'importazione del catalogo + pulizia dei permessi.
-- Additiva e rieseguibile.

-- 1. Colonna di avanzamento per la fase "anni" (MusicBrainz) + indici delle code di lavoro
alter table public.albums add column if not exists mb_checked_at timestamptz;
create index if not exists albums_tags_pending_idx
  on public.albums (created_at) where tags_fetched_at is null;
create index if not exists albums_mb_pending_idx
  on public.albums (lastfm_listeners desc nulls last) where mb_checked_at is null;

-- 2. Rimappatura tag grezzi -> tag curati. Si rilancia dopo OGNI modifica alla
--    tassonomia (senza richiamare le API):  select remap_album_tags();
--    Ignora i tag grezzi con peso < 5 (rumore).
create or replace function public.remap_album_tags(p_album uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.album_tags t where p_album is null or t.album_id = p_album;
  insert into public.album_tags (album_id, tag_id, weight)
  select r.album_id, al.tag_id, greatest(1, least(100, max(r.count)))::smallint
  from public.album_raw_tags r
  join public.tag_aliases al on al.alias = r.raw_tag
  where r.count >= 5 and (p_album is null or r.album_id = p_album)
  group by r.album_id, al.tag_id;
  get diagnostics n = row_count;
  return n;
end $$;

-- 3. Viste di controllo (solo per te, dall'editor SQL di Supabase)
--    unmapped_raw_tags: i tag più diffusi che la tassonomia NON riconosce ancora
--    (esclusi quelli non musicali tipo "seen live" o "favorites").
create or replace view public.unmapped_raw_tags with (security_invoker = true) as
  select r.raw_tag, count(*) as albums, sum(r.count) as peso_totale
  from public.album_raw_tags r
  left join public.tag_aliases al on al.alias = r.raw_tag
  where al.alias is null
    and r.raw_tag not in ('seen live','favorites','favourites','favorite','favourite','albums i own',
                          'owned','own','awesome','good','best','cool','check out','my music','under 2000 listeners')
  group by r.raw_tag
  order by sum(r.count) desc;

--    catalog_stats: a che punto è l'importazione.
create or replace view public.catalog_stats with (security_invoker = true) as
  select (select count(*) from public.albums)                                   as album_totali,
         (select count(*) from public.albums where tags_fetched_at is not null) as con_tag_scaricati,
         (select count(distinct album_id) from public.album_tags)               as con_tag_riconosciuti,
         (select count(distinct album_id) from public.album_mood_scores)        as con_mood,
         (select count(*) from public.albums where year is not null)            as con_anno,
         (select count(*) from public.albums where mb_checked_at is not null)   as controllati_musicbrainz;

-- 4. Permessi: su Supabase le funzioni nascono eseguibili da anon e authenticated.
--    Togliamo quello che non deve essere pubblico.
revoke all on public.unmapped_raw_tags, public.catalog_stats from public, anon, authenticated;
grant select on public.unmapped_raw_tags, public.catalog_stats to service_role;

revoke execute on function public.remap_album_tags(uuid) from public, anon, authenticated;
grant  execute on function public.remap_album_tags(uuid) to service_role;

revoke execute on function public.refresh_album_mood_scores() from public, anon, authenticated;
grant  execute on function public.refresh_album_mood_scores() to service_role;

revoke execute on function public.add_to_library(text,text,smallint,text,text,text) from public, anon;
grant  execute on function public.add_to_library(text,text,smallint,text,text,text) to authenticated;
