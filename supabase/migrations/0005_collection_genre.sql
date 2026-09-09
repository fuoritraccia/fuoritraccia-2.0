-- =====================================================================
-- FUORITRACCIA — Collezione: genere del disco
-- Da eseguire una volta nel SQL Editor di Supabase (dopo 0001..0004).
--
-- Il genere arriva da Discogs (basic_information.genres, con fallback su
-- styles) durante la sincronizzazione, oppure a mano dal form. Testo
-- libero, non un enum: la tassonomia Discogs cambia e non vogliamo che un
-- CHECK faccia scartare righe durante un import.
-- =====================================================================

alter table public.collection_items
  add column if not exists genre text;

comment on column public.collection_items.genre is
  'Genere musicale (da Discogs o inserito a mano). Testo libero, usato dal filtro in Collezione.';

-- filtro per genere nella vista Collezione
create index if not exists collection_items_user_genre_idx
  on public.collection_items (user_id, genre);
