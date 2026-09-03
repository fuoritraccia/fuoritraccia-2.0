-- =====================================================================
-- FUORITRACCIA — cache delle copertine album
-- Da eseguire una volta nel SQL Editor di Supabase (dopo 0001–0003).
--
-- Popolata solo dalla funzione Netlify `cover` (netlify/functions/cover.js),
-- che scrive con la SERVICE ROLE key (bypassa la RLS). Il client non scrive
-- mai qui: legge le copertine sempre tramite la funzione.
--
-- artista_norm / album_norm sono le stringhe normalizzate (minuscole, senza
-- accenti, punteggiatura, articoli iniziali e suffissi tipo "Deluxe Edition").
-- cover_url NULL = "cercata ma non trovata": la funzione ritenta solo dopo
-- 30 giorni (NEGATIVE_TTL_DAYS nel codice).
-- =====================================================================

create table if not exists public.cover_cache (
  artista_norm  text not null,
  album_norm    text not null,
  cover_url     text,
  fonte         text not null default 'none',
  aggiornato_il timestamptz not null default now(),
  primary key (artista_norm, album_norm)
);

comment on table public.cover_cache is
  'Cache copertine album risolte da iTunes / MusicBrainz. Scritta solo dalla funzione Netlify cover (service role).';

alter table public.cover_cache enable row level security;

-- Lettura pubblica: sono URL di copertine, nessun dato sensibile.
create policy "cover_cache: lettura pubblica"
  on public.cover_cache for select
  using (true);

-- Nessuna policy di INSERT/UPDATE/DELETE: la scrittura avviene solo con la
-- service role key, che non e' soggetta alla RLS.
