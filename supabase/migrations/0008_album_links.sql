-- =====================================================================
-- FUORITRACCIA — cache dei link di ascolto per album
-- Da eseguire una volta nel SQL Editor di Supabase (dopo 0001–0007).
--
-- Stesso mestiere di `cover_cache` (migration 0004): un album si risolve una
-- volta sola e non si torna piu' a chiedere alle API esterne. Qui pero' non
-- e' un'ottimizzazione, e' un vincolo: la YouTube Data API v3 concede ~100
-- ricerche al giorno nel piano gratuito. Senza questa tabella bastano poche
-- decine di schede aperte per esaurire la quota di un'intera giornata.
--
-- UNA RIGA PER PIATTAFORMA, non una colonna per piattaforma. Le tre fonti
-- falliscono in momenti diversi e con tempi di recupero diversi: Spotify puo'
-- non trovare un match (definitivo, si ritenta fra 30 giorni), YouTube puo'
-- restare senza quota (transitorio, si ritenta domani). Con una riga per
-- piattaforma ognuna porta il proprio `stato` e il proprio `riprova_dopo`, e
-- aggiungere una fonte domani non richiede una migration.
--
-- Scritta SOLO da api/links.js con la SERVICE ROLE key (bypassa la RLS). Il
-- client non scrive mai qui e non legge mai direttamente: passa dalla
-- funzione, come per le copertine.
--
-- artista_norm / album_norm sono le stringhe normalizzate dalla funzione
-- (minuscole, senza accenti, punteggiatura, articoli iniziali e code tipo
-- "Deluxe Edition"): la stessa normalizzazione di `cover_cache`, cosi' le due
-- cache parlano della stessa cosa quando parlano dello stesso disco.
--
-- Ri-eseguibile senza danni.
-- =====================================================================

create table if not exists public.album_links (
  artista_norm  text not null,
  album_norm    text not null,
  -- 'spotify' | 'apple' | 'youtube'. La riga 'youtube' serve DUE pulsanti:
  -- da un solo video id nascono sia youtube.com sia music.youtube.com, ed e'
  -- il motivo per cui la chiamata all'API e' una sola.
  piattaforma   text not null,
  -- NULL quando stato <> 'ok': si e' cercato e non si e' trovato niente di
  -- sicuro, oppure la ricerca non e' andata in porto.
  url           text,
  -- 'ok'      = link verificato, non si ricontrolla piu'
  -- 'none'    = cercato, nessun match affidabile (meglio nessun pulsante che
  --             un pulsante sull'album sbagliato)
  -- 'riprova' = la ricerca non e' arrivata in fondo (quota esaurita, rete,
  --             5xx). Non e' una prova di inesistenza, si ritenta.
  stato         text not null default 'none',
  -- Prima di questo istante non si richiama l'API esterna. Per 'ok' resta
  -- NULL (non si ritenta mai), per 'none' e' ~30 giorni, per 'riprova' e' il
  -- prossimo azzeramento della quota o un'ora.
  riprova_dopo  timestamptz,
  aggiornato_il timestamptz not null default now(),
  primary key (artista_norm, album_norm, piattaforma)
);

comment on table public.album_links is
  'Cache dei link di ascolto per album (Spotify, Apple Music, YouTube). Scritta solo dalla funzione Vercel api/links.js con la service role key. Una riga per piattaforma: stati e tempi di ritentativo sono indipendenti.';

comment on column public.album_links.stato is
  'ok = link verificato | none = cercato senza match affidabile | riprova = ricerca non riuscita (quota, rete)';

alter table public.album_links enable row level security;

-- Lettura pubblica: sono link a pagine pubbliche, nessun dato personale.
-- Stessa scelta di cover_cache. Il client comunque non legge di qui.
drop policy if exists "album_links: lettura pubblica" on public.album_links;
create policy "album_links: lettura pubblica"
  on public.album_links for select
  using (true);

-- Nessuna policy di INSERT/UPDATE/DELETE: scrive solo la service role key,
-- che alla RLS non e' soggetta.

-- I GRANT vengono PRIMA della RLS: senza, Postgres blocca la query con
-- 42501 senza nemmeno valutare le policy. E' la lezione della 0003 e della
-- 0007 — li' erano mancati e il callback OAuth rispondeva sempre errore.
grant all on public.album_links to service_role;
grant select on public.album_links to anon, authenticated;
