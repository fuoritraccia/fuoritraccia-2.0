-- 0015 — La vista dei tag non riconosciuti ignora anche i tag non musicali
-- (lingua, nazionalità, tipo di voce, classifiche): così in cima restano solo
-- i tag davvero utili da aggiungere alla tassonomia. Rieseguibile.
create or replace view public.unmapped_raw_tags with (security_invoker = true) as
  select r.raw_tag, count(*) as albums, sum(r.count) as peso_totale
  from public.album_raw_tags r
  left join public.tag_aliases al on al.alias = r.raw_tag
  where al.alias is null
    and r.raw_tag not in (
      -- non musicali
      'seen live','favorites','favourites','favorite','favourite','albums i own','owned','own','awesome','good',
      'best','cool','check out','my music','under 2000 listeners','offizielle charts',
      -- tipo di voce
      'male vocalist','female vocalist','male vocalists','female vocalists',
      -- lingua e nazionalità
      'english','american','british','german','french','italian','spanish','swedish','japanese','canadian',
      'australian','irish','scottish','finnish','norwegian','brazilian','russian','dutch','polish','korean',
      'usa','uk','deutsch','italiano','français','español'
    )
  group by r.raw_tag
  order by sum(r.count) desc;
