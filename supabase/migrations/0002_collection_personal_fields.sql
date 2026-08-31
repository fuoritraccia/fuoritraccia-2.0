-- =====================================================================
-- FUORITRACCIA — Collezione: campi "personali" + collegamento a Discogs
-- Da eseguire una volta nel SQL Editor di Supabase (dopo 0001).
-- =====================================================================

alter table public.collection_items
  add column if not exists acquired_from      text,          -- dove l'hai preso
  add column if not exists price_paid         numeric(10, 2),-- prezzo pagato
  add column if not exists price_currency     text default 'EUR',
  add column if not exists discogs_release_id bigint,        -- id release Discogs
  add column if not exists discogs_url        text;

alter table public.collection_items
  drop constraint if exists collection_items_price_currency_check;
alter table public.collection_items
  add constraint collection_items_price_currency_check check (
    price_currency is null or price_currency in ('EUR', 'USD', 'GBP')
  );

alter table public.collection_items
  drop constraint if exists collection_items_price_paid_check;
alter table public.collection_items
  add constraint collection_items_price_paid_check check (
    price_paid is null or price_paid >= 0
  );

create index if not exists collection_items_discogs_idx
  on public.collection_items (user_id, discogs_release_id);
