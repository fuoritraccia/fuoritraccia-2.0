-- 0017 — Ricerca testuale nel catalogo (per "Aggiungi" nel Catalogo, al posto di Discogs).
-- Cerca per parole: tutte le parole scritte devono comparire in artista + titolo, in
-- qualunque ordine ("portishead dummy", "dummy portishead", "bjork" per Björk).
-- Rieseguibile.
create or replace function public.search_catalog_text(p_q text, p_limit integer default 12)
returns table (album_id uuid, title text, artist text, year smallint, cover_url text)
language sql stable security invoker set search_path = public as $$
  select a.id, a.title, a.artist, a.year, a.cover_url
  from public.albums a
  where btrim(coalesce(public.norm_text(p_q), '')) <> ''
    and (a.artist_norm || ' ' || a.title_norm) ilike all (
      select '%' || w || '%'
      from unnest(regexp_split_to_array(btrim(public.norm_text(p_q)), ' +')) as w
      where w <> ''
    )
  order by a.listeners desc nulls last, a.id
  limit least(greatest(p_limit, 1), 30);
$$;
grant execute on function public.search_catalog_text(text, integer) to anon, authenticated;
