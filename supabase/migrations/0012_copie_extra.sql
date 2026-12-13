-- 0012 — Stato "da vendere" e flag "scaricato" sulle copie.
-- Il vecchio codice della Collezione aveva "Da Vendere" e "Scaricato DAP" (per
-- gli mp3): senza questi due campi il nuovo modello perderebbe quelle funzioni.
-- Additiva e rieseguibile.

alter table public.user_album_formats
  drop constraint if exists user_album_formats_status_check;
alter table public.user_album_formats
  add constraint user_album_formats_status_check
  check (status in ('posseduto','desiderato','da_vendere'));

alter table public.user_album_formats
  add column if not exists downloaded boolean not null default false;  -- digitale: file già scaricato/caricato sul player
