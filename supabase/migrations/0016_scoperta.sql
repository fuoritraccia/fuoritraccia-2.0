-- 0016 — Motore di scoperta: dagli album "essenziali" alle chicche nascoste.
-- Rieseguibile. Contiene: famiglie di generi, fama relativa (percentile 0-100),
-- la funzione discover_albums() e remove_saved_album().
-- Dopo questo file si riesegue supabase/seed/taxonomy.sql (riempie le famiglie).

-- 1. Famiglie di generi (Jazz, Rock, Folk e cantautorato…). Lettura pubblica.
create table if not exists public.genre_families (
  key        text primary key,
  label      text not null,
  sort_order smallint not null default 0
);
create table if not exists public.tag_families (
  tag_id     integer not null references public.tags (id) on delete cascade,
  family_key text    not null references public.genre_families (key) on delete cascade,
  primary key (tag_id, family_key)
);
create index if not exists tag_families_family_idx on public.tag_families (family_key);

alter table public.genre_families enable row level security;
alter table public.tag_families   enable row level security;
drop policy if exists "famiglie: lettura pubblica" on public.genre_families;
create policy "famiglie: lettura pubblica" on public.genre_families for select using (true);
drop policy if exists "legami famiglie: lettura pubblica" on public.tag_families;
create policy "legami famiglie: lettura pubblica" on public.tag_families for select using (true);
grant select on public.genre_families, public.tag_families to anon, authenticated;
grant all    on public.genre_families, public.tag_families to service_role;

-- 2. Fama relativa: 100 = tra i più ascoltati del catalogo, 0 = tra i meno ascoltati.
alter table public.albums add column if not exists pop_pct smallint;
create index if not exists albums_pop_pct_idx on public.albums (pop_pct);

create or replace function public.refresh_pop_pct()
returns void language sql security definer set search_path = public as $$
  with r as (
    select id, round(100 * percent_rank() over (order by coalesce(listeners, 0)))::smallint as p
    from public.albums
  )
  update public.albums a set pop_pct = r.p
  from r where r.id = a.id and a.pop_pct is distinct from r.p;
$$;
revoke execute on function public.refresh_pop_pct() from public, anon, authenticated;
grant  execute on function public.refresh_pop_pct() to service_role;

-- refresh_album_mood_scores() (già chiamata dopo ogni importazione) aggiorna anche la fama.
create or replace function public.refresh_album_mood_scores()
returns void language plpgsql security definer set search_path = public as $$
begin
  refresh materialized view concurrently public.album_mood_scores;
  perform public.refresh_pop_pct();
end $$;
revoke execute on function public.refresh_album_mood_scores() from public, anon, authenticated;
grant  execute on function public.refresh_album_mood_scores() to service_role;

-- 3. discover_albums
--    p_moods / p_match : mood scelti; 'all' = tutti insieme, 'any' = almeno uno.
--    p_families        : famiglie di generi (almeno una); l'album deve avere un tag di quella famiglia.
--    p_tags            : (per usi futuri, es. la barra a parole) slug esatti dei tag.
--    p_depth           : 0 essenziali · 1 oltre i classici (esclude il top 10%) · 2 chicche (sotto il 60°
--                        percentile) · 3 sotterranei (sotto il 35°). Da 2 in su servono >= 10 ascoltatori.
--    p_exclude_saved   : true = nasconde gli album che l'utente ha già nel catalogo (salvati, posseduti, desiderati).
--                        Funziona grazie alla sicurezza per riga: ognuno vede solo i propri.
--    p_seed            : null = a pari affinità i più ascoltati prima; un numero = ordine mescolato
--                        (stesso numero = stesso ordine, quindi "mostrane altri" non ripete nulla).
--    L'affinità è a fasce di 20 punti: i dischi molto adatti restano in cima, fama o caso
--    decidono solo tra pari merito. Senza mood né generi si ordina solo per fama/caso.
drop function if exists public.discover_albums(text[], text[], text, smallint, smallint, integer, smallint, smallint, integer, integer);
drop function if exists public.discover_albums(text[], text[], text[], text, smallint, smallint, integer, smallint, smallint, integer, integer);
create or replace function public.discover_albums(
  p_moods     text[]   default null,
  p_families  text[]   default null,
  p_tags      text[]   default null,
  p_match     text     default 'all',
  p_min_score smallint default 50,
  p_depth     smallint default 0,
  p_seed      integer  default null,
  p_year_from smallint default null,
  p_year_to   smallint default null,
  p_limit     integer  default 24,
  p_offset    integer  default 0,
  p_exclude_saved boolean default false
)
returns table (album_id uuid, title text, artist text, year smallint,
               cover_url text, mood_score integer, pop_pct smallint)
language sql stable security invoker set search_path = public as $$
  with m as (
    select s.album_id, sum(s.score)::int as total, count(*) as n
    from public.album_mood_scores s
    where p_moods is not null and cardinality(p_moods) > 0
      and s.mood_key = any (p_moods) and s.score >= p_min_score
    group by s.album_id
  ), base as (
    select a.id, a.title, a.artist, a.year, a.cover_url, a.pop_pct, a.listeners,
           coalesce(m.total, 0)::int as score
    from public.albums a
    left join m on m.album_id = a.id
    where (p_moods is null or cardinality(p_moods) = 0
           or (m.album_id is not null and (p_match = 'any' or m.n = cardinality(p_moods))))
      and (p_families is null or cardinality(p_families) = 0
           or exists (select 1
                      from public.album_tags x
                      join public.tag_families f on f.tag_id = x.tag_id
                      where x.album_id = a.id and f.family_key = any (p_families) and x.weight >= 25))
      and (p_tags is null or cardinality(p_tags) = 0
           or (select count(distinct t.slug)
               from public.album_tags x join public.tags t on t.id = x.tag_id
               where x.album_id = a.id and t.slug = any (p_tags))
              >= case when p_match = 'any' then 1 else cardinality(p_tags) end)
      and (p_year_from is null or a.year >= p_year_from)
      and (p_year_to   is null or a.year <= p_year_to)
      and (not coalesce(p_exclude_saved, false)
           or not exists (select 1 from public.user_albums ua where ua.album_id = a.id))
      and case coalesce(p_depth, 0)
            when 0 then true
            when 1 then coalesce(a.pop_pct, 0) <= 90
            when 2 then coalesce(a.pop_pct, 0) <= 60 and coalesce(a.listeners, 0) >= 10
            else        coalesce(a.pop_pct, 0) <= 35 and coalesce(a.listeners, 0) >= 10
          end
  )
  select id, title, artist, year, cover_url, score, pop_pct
  from base
  order by (score / 20) desc,
           case when p_seed is null then null else md5(id::text || p_seed::text) end,
           listeners desc nulls last, id
  limit least(greatest(p_limit, 1), 60) offset greatest(p_offset, 0);
$$;
grant execute on function public.discover_albums(text[], text[], text[], text, smallint, smallint, integer, smallint, smallint, integer, integer, boolean)
  to anon, authenticated;

-- 4. Toglie un album dalla libreria SOLO se non ha copie (usata quando si toglie un cuore da Scopri).
create or replace function public.remove_saved_album(p_title text, p_artist text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Utente non autenticato'; end if;
  delete from public.user_albums ua
  using public.albums a
  where ua.user_id = auth.uid() and ua.album_id = a.id
    and a.title_norm = public.norm_text(p_title) and a.artist_norm = public.norm_text(p_artist)
    and not exists (select 1 from public.user_album_formats f where f.user_album_id = ua.id);
end $$;
revoke execute on function public.remove_saved_album(text, text) from public, anon;
grant  execute on function public.remove_saved_album(text, text) to authenticated;
