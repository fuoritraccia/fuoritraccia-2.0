-- 0011 — Travasa i dati esistenti nella nuova libreria (0010).
-- NON cancella nulla: collection_items e favorites restano intatte.
-- Rieseguibile senza duplicare (legacy_item_id e i vincoli unici lo impediscono).
-- Legge le colonne con to_jsonb(...)->>'nome': funziona anche se nel database
-- reale alcune colonne (status, downloaded, ecc.) non esistono.

-- 1) Album nel catalogo, uno per (artista, titolo) normalizzati
insert into public.albums (title, artist, title_norm, artist_norm, year, cover_url)
select distinct on (public.norm_text(ci.artist), public.norm_text(ci.title))
  btrim(ci.title), btrim(ci.artist),
  public.norm_text(ci.title), public.norm_text(ci.artist),
  case when (to_jsonb(ci)->>'original_year') ~ '^\d{4}$'
        and (to_jsonb(ci)->>'original_year')::int between 1860 and 2100
       then (to_jsonb(ci)->>'original_year')::smallint end,
  nullif(to_jsonb(ci)->>'cover_url', '')
from public.collection_items ci
where public.norm_text(ci.title) <> '' and public.norm_text(ci.artist) <> ''
order by public.norm_text(ci.artist), public.norm_text(ci.title), ci.id
on conflict (artist_norm, title_norm) do update
  set cover_url = coalesce(public.albums.cover_url, excluded.cover_url),
      year      = coalesce(public.albums.year, excluded.year);

-- 2) Album nella libreria di ciascun utente
insert into public.user_albums (user_id, album_id, added_at)
select ci.user_id, a.id,
       min(coalesce((to_jsonb(ci)->>'added_at')::timestamptz, now()))
from public.collection_items ci
join public.albums a
  on a.artist_norm = public.norm_text(ci.artist) and a.title_norm = public.norm_text(ci.title)
group by ci.user_id, a.id
on conflict (user_id, album_id) do nothing;

-- 3) Le copie (una per vecchia riga), con formato e stato tradotti
insert into public.user_album_formats
  (user_album_id, user_id, format, status, edition_desc, edition_year, label, catalog_number,
   country, media_condition, sleeve_condition, is_sealed, price_paid, price_currency,
   acquired_from, acquired_at, notes, legacy_item_id)
select ua.id, ci.user_id,
  case
    when lower(coalesce(ci.format,'')) ~ '^(vinil|vinyl|lp)' then 'vinile'
    when lower(coalesce(ci.format,'')) ~ '^cd'               then 'cd'
    when lower(coalesce(ci.format,'')) like '%cassett%'      then 'cassetta'
    when lower(coalesce(ci.format,'')) ~ '^(mp3|digital|file|flac)' then 'digitale'
    else 'altro'
  end,
  case when lower(coalesce(to_jsonb(ci)->>'status','')) = 'wishlist'
        and coalesce(to_jsonb(ci)->>'downloaded','false') <> 'true'
       then 'desiderato' else 'posseduto' end,
  nullif(to_jsonb(ci)->>'edition_desc',''),
  case when (to_jsonb(ci)->>'edition_year') ~ '^\d{4}$'
        and (to_jsonb(ci)->>'edition_year')::int between 1860 and 2100
       then (to_jsonb(ci)->>'edition_year')::smallint end,
  nullif(to_jsonb(ci)->>'label',''),
  nullif(to_jsonb(ci)->>'catalog_number',''),
  nullif(to_jsonb(ci)->>'country',''),
  case when to_jsonb(ci)->>'media_condition'  in ('M','NM','VG+','VG','G+','G','F','P') then to_jsonb(ci)->>'media_condition' end,
  case when to_jsonb(ci)->>'sleeve_condition' in ('M','NM','VG+','VG','G+','G','F','P') then to_jsonb(ci)->>'sleeve_condition' end,
  coalesce((to_jsonb(ci)->>'is_sealed')::boolean, false),
  case when (to_jsonb(ci)->>'price_paid') ~ '^\d+(\.\d+)?$' then (to_jsonb(ci)->>'price_paid')::numeric(10,2) end,
  case when to_jsonb(ci)->>'price_currency' in ('EUR','USD','GBP') then to_jsonb(ci)->>'price_currency' else 'EUR' end,
  nullif(to_jsonb(ci)->>'acquired_from',''),
  (to_jsonb(ci)->>'added_at')::timestamptz::date,
  nullif(to_jsonb(ci)->>'notes',''),
  ci.id
from public.collection_items ci
join public.albums a
  on a.artist_norm = public.norm_text(ci.artist) and a.title_norm = public.norm_text(ci.title)
join public.user_albums ua on ua.user_id = ci.user_id and ua.album_id = a.id
on conflict (legacy_item_id) where legacy_item_id is not null do nothing;

-- 4) Preferiti: diventano album "salvati" (senza copie) e si collegano al catalogo
insert into public.albums (title, artist, title_norm, artist_norm, year, cover_url)
select distinct on (public.norm_text(f.artist), public.norm_text(f.title))
  btrim(f.title), btrim(f.artist),
  public.norm_text(f.title), public.norm_text(f.artist),
  case when substring(f.year from '(\d{4})') is not null
        and substring(f.year from '(\d{4})')::int between 1860 and 2100
       then substring(f.year from '(\d{4})')::smallint end,
  nullif(f.cover_url, '')
from public.favorites f
where public.norm_text(f.title) <> '' and public.norm_text(f.artist) <> ''
order by public.norm_text(f.artist), public.norm_text(f.title), f.saved_at
on conflict (artist_norm, title_norm) do update
  set cover_url = coalesce(public.albums.cover_url, excluded.cover_url),
      year      = coalesce(public.albums.year, excluded.year);

update public.favorites f set album_id = a.id
from public.albums a
where f.album_id is null
  and a.artist_norm = public.norm_text(f.artist) and a.title_norm = public.norm_text(f.title);

insert into public.user_albums (user_id, album_id, added_at)
select f.user_id, f.album_id, f.saved_at
from public.favorites f
where f.album_id is not null
on conflict (user_id, album_id) do nothing;
