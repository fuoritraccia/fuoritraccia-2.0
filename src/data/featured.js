import { mulberry32 } from "./rotation";

/**
 * Pool curato per la vetrina "In evidenza adesso" della home: capisaldi noti
 * e chicche meno battute. Ogni album ha:
 *  - energy: 1 (quiete) → 4 (alta intensità)
 *  - tags: mood/atmosfera per il filtro contestuale
 *  - genre: etichetta breve mostrata sulla card
 */
export const FEATURED = [
  { artist: "Miles Davis", title: "Kind of Blue", year: "1959", genre: "Jazz", blurb: "Il jazz che respira: cinque respiri lunghi.", energy: 2, tags: ["notturno", "caldo", "intimo", "cerebrale"] },
  { artist: "Alice Coltrane", title: "Journey in Satchidananda", year: "1971", genre: "Jazz spirituale", blurb: "Arpa, sax e trance spirituale.", energy: 2, tags: ["ipnotico", "cerebrale", "caldo", "notturno"] },
  { artist: "Nick Drake", title: "Pink Moon", year: "1972", genre: "Folk", blurb: "Voce e chitarra, mezz'ora, niente di superfluo.", energy: 1, tags: ["acustico", "malinconico", "intimo", "invernale"] },
  { artist: "Joni Mitchell", title: "Blue", year: "1971", genre: "Folk", blurb: "Diario a cuore aperto, nessuna difesa.", energy: 1, tags: ["acustico", "malinconico", "intimo", "invernale"] },
  { artist: "Vashti Bunyan", title: "Just Another Diamond Day", year: "1970", genre: "Folk", blurb: "Folk pastorale, leggero come polline.", energy: 1, tags: ["acustico", "luminoso", "intimo", "primavera"] },
  { artist: "Brian Eno", title: "Ambient 1: Music for Airports", year: "1978", genre: "Ambient", blurb: "L'ambient inventato con una frase e molto silenzio.", energy: 1, tags: ["ipnotico", "cerebrale", "freddo", "notturno"] },
  { artist: "Steve Reich", title: "Music for 18 Musicians", year: "1978", genre: "Minimalismo", blurb: "Un'ora di pattern che si trasformano.", energy: 2, tags: ["ipnotico", "luminoso", "cerebrale"] },
  { artist: "Grouper", title: "Ruins", year: "2014", genre: "Ambient", blurb: "Piano e nastro, registrato di notte in Portogallo.", energy: 1, tags: ["intimo", "malinconico", "notturno", "invernale"] },
  { artist: "Talk Talk", title: "Laughing Stock", year: "1991", genre: "Post-rock", blurb: "Rock che si dissolve nel silenzio.", energy: 1, tags: ["freddo", "malinconico", "cerebrale", "invernale"] },
  { artist: "The Blue Nile", title: "Hats", year: "1989", genre: "Synth-pop", blurb: "Città bagnata, sintetizzatori e nostalgia.", energy: 2, tags: ["notturno", "malinconico", "freddo", "invernale"] },
  { artist: "Cocteau Twins", title: "Heaven or Las Vegas", year: "1990", genre: "Dream pop", blurb: "Chitarre come luce, voce come lingua inventata.", energy: 2, tags: ["ipnotico", "luminoso", "freddo"] },
  { artist: "Slowdive", title: "Souvlaki", year: "1993", genre: "Shoegaze", blurb: "Muri di riverbero e cuore spezzato.", energy: 2, tags: ["ipnotico", "malinconico", "freddo"] },
  { artist: "Portishead", title: "Dummy", year: "1994", genre: "Trip-hop", blurb: "Trip-hop nero fumo, come un film noir.", energy: 2, tags: ["notturno", "freddo", "cerebrale", "ipnotico"] },
  { artist: "Radiohead", title: "OK Computer", year: "1997", genre: "Alt rock", blurb: "L'ansia di fine millennio messa in musica.", energy: 3, tags: ["freddo", "cerebrale", "malinconico"] },
  { artist: "Broadcast", title: "Haha Sound", year: "2003", genre: "Electro-pop", blurb: "Pop elettronico che sogna gli anni Sessanta.", energy: 2, tags: ["elettronico", "cerebrale", "freddo"] },
  { artist: "Aphex Twin", title: "Selected Ambient Works 85-92", year: "1992", genre: "Ambient techno", blurb: "Techno da cameretta venuta dal futuro.", energy: 2, tags: ["elettronico", "ipnotico", "notturno", "cerebrale"] },
  { artist: "Arthur Russell", title: "World of Echo", year: "1986", genre: "Avant-folk", blurb: "Violoncello e voce sott'acqua.", energy: 1, tags: ["intimo", "cerebrale", "notturno", "freddo"] },
  { artist: "J Dilla", title: "Donuts", year: "2006", genre: "Hip hop strumentale", blurb: "31 miniature di soul spezzato.", energy: 3, tags: ["groove", "notturno", "cerebrale"] },
  { artist: "A Tribe Called Quest", title: "The Low End Theory", year: "1991", genre: "Hip hop", blurb: "Jazz e boom bap: il manuale del rap che ragiona.", energy: 3, tags: ["groove", "notturno", "cerebrale"] },
  { artist: "D'Angelo", title: "Voodoo", year: "2000", genre: "Neo-soul", blurb: "Groove liquido, il tempo che si piega.", energy: 2, tags: ["notturno", "groove", "caldo", "intimo"] },
  { artist: "Sault", title: "Untitled (Black Is)", year: "2020", genre: "Soul", blurb: "Soul, funk e rabbia lucida.", energy: 3, tags: ["groove", "caldo", "notturno"] },
  { artist: "Marvin Gaye", title: "What's Going On", year: "1971", genre: "Soul", blurb: "Il soul smette di cantare l'amore e guarda il mondo.", energy: 2, tags: ["caldo", "malinconico", "groove"] },
  { artist: "Stevie Wonder", title: "Innervisions", year: "1973", genre: "Soul", blurb: "Un uomo, una tastiera, un intero universo.", energy: 3, tags: ["groove", "solare", "caldo"] },
  { artist: "Shuggie Otis", title: "Inspiration Information", year: "1974", genre: "Psych-soul", blurb: "Soul psichedelico da tardo pomeriggio.", energy: 2, tags: ["groove", "solare", "caldo", "estivo"] },
  { artist: "Milton Nascimento & Lô Borges", title: "Clube da Esquina", year: "1972", genre: "MPB", blurb: "Il Brasile visto da una collina, al tramonto.", energy: 2, tags: ["caldo", "malinconico", "luminoso"] },
  { artist: "Caetano Veloso", title: "Transa", year: "1972", genre: "Tropicália", blurb: "Esilio, saudade e chitarra.", energy: 2, tags: ["caldo", "solare", "estivo", "groove"] },
  { artist: "Khruangbin", title: "Con Todo El Mundo", year: "2018", genre: "Psych-funk", blurb: "Groove da spiaggia con la testa altrove.", energy: 2, tags: ["groove", "estivo", "notturno", "ipnotico"] },
  { artist: "Bob Marley & The Wailers", title: "Exodus", year: "1977", genre: "Reggae", blurb: "Il reggae diventa messaggio universale.", energy: 3, tags: ["groove", "solare", "estivo", "caldo"] },
  { artist: "Fela Kuti", title: "Expensive Shit", year: "1975", genre: "Afrobeat", blurb: "Afrobeat: due brani, venticinque minuti, zero tregua.", energy: 4, tags: ["groove", "acceso", "caldo", "estivo"] },
  { artist: "Chic", title: "Risqué", year: "1979", genre: "Disco", blurb: "La disco fatta a regola d'arte.", energy: 4, tags: ["groove", "festa", "solare", "estivo"] },
  { artist: "Prince", title: "Sign o' the Times", year: "1987", genre: "Funk", blurb: "Doppio album, un genio che fa tutto da solo.", energy: 4, tags: ["groove", "acceso", "festa", "solare"] },
  { artist: "LCD Soundsystem", title: "Sound of Silver", year: "2007", genre: "Dance-punk", blurb: "Dance-punk che ti fa ballare e commuovere.", energy: 4, tags: ["elettronico", "acceso", "festa", "notturno"] },
  { artist: "Daft Punk", title: "Discovery", year: "2001", genre: "House", blurb: "Nostalgia disco filtrata, euforia pura.", energy: 4, tags: ["elettronico", "solare", "acceso", "festa"] },
  { artist: "The Chemical Brothers", title: "Dig Your Own Hole", year: "1997", genre: "Big beat", blurb: "Big beat che spacca i muri.", energy: 4, tags: ["elettronico", "acceso", "festa"] },
  { artist: "Black Sabbath", title: "Paranoid", year: "1970", genre: "Heavy metal", blurb: "Il riff che ha inventato il metal.", energy: 4, tags: ["acceso", "freddo"] },
  { artist: "Sleater-Kinney", title: "Dig Me Out", year: "1997", genre: "Punk", blurb: "Punk urgente, due chitarre e nessun basso.", energy: 4, tags: ["acceso"] },
  { artist: "Sufjan Stevens", title: "Illinois", year: "2005", genre: "Indie folk", blurb: "Folk-orchestra enciclopedico e commovente.", energy: 2, tags: ["acustico", "luminoso", "malinconico", "autunno"] },
  { artist: "The Beatles", title: "Revolver", year: "1966", genre: "Rock", blurb: "Lo studio di registrazione diventa strumento.", energy: 3, tags: ["luminoso", "solare"] },
];

// --- Contesto (ora / giorno / stagione) ---

const GIORNI = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];

export function getContext(now = new Date()) {
  const h = now.getHours();
  const dow = now.getDay();
  const m = now.getMonth();

  const slot = h < 6 ? "notte" : h < 12 ? "mattina" : h < 18 ? "pomeriggio" : h < 23 ? "sera" : "notte";
  const weekend = dow === 0 || dow === 6 || (dow === 5 && h >= 18);
  const season =
    [11, 0, 1].includes(m) ? "inverno" :
    [2, 3, 4].includes(m) ? "primavera" :
    [5, 6, 7].includes(m) ? "estate" : "autunno";

  let label = slot === "notte" ? "Notte fonda" : `${GIORNI[dow]} ${slot}`;
  let hint;
  if (slot === "mattina") hint = "per iniziare piano";
  else if (slot === "pomeriggio") hint = "colonna sonora del pomeriggio";
  else if (slot === "sera") hint = weekend ? "qualcosa che accende la serata" : "per scaricare la giornata";
  else hint = "roba per le ore piccole";

  return { slot, weekend, season, label, hint };
}

const SLOT_RULES = {
  mattina: { emax: 3, prefer: ["luminoso", "caldo", "acustico", "solare", "intimo"], avoid: ["acceso", "festa", "notturno"] },
  pomeriggio: { emax: 4, prefer: ["luminoso", "groove", "solare", "cerebrale"], avoid: [] },
  sera: { emax: 4, prefer: ["caldo", "groove", "malinconico", "notturno"], avoid: [] },
  notte: { emax: 4, prefer: ["notturno", "ipnotico", "cerebrale", "elettronico", "intimo", "freddo"], avoid: ["solare", "estivo"] },
};

const SEASON_TAGS = {
  inverno: ["invernale", "caldo", "malinconico", "intimo"],
  primavera: ["primavera", "luminoso", "acustico", "solare"],
  estate: ["estivo", "solare", "groove", "luminoso"],
  autunno: ["autunno", "malinconico", "caldo", "cerebrale"],
};

const overlap = (a, b) => a.reduce((n, t) => n + (b.includes(t) ? 1 : 0), 0);

function hashSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * n album per la vetrina, coerenti col contesto, che ruotano per fascia
 * oraria + data (+ eventuale offset per il pulsante "rimescola").
 */
export function pickFeatured(ctx, n = 3, salt = 0) {
  const slot = SLOT_RULES[ctx.slot] || SLOT_RULES.pomeriggio;
  const prefer = [...slot.prefer];
  if (ctx.weekend && (ctx.slot === "sera" || ctx.slot === "notte")) prefer.push("festa", "acceso", "groove");
  const seasonTags = SEASON_TAGS[ctx.season] || [];

  const scored = FEATURED.map((a) => {
    let s = 2 * overlap(a.tags, prefer) + overlap(a.tags, seasonTags);
    if (a.energy > slot.emax) s -= 3;
    s -= 2 * overlap(a.tags, slot.avoid);
    return { a, s };
  });

  const today = new Date().toISOString().slice(0, 10);
  const rand = mulberry32(hashSeed(`${today}|${ctx.slot}|${salt}`));
  scored.sort((x, y) => y.s - x.s || rand() - 0.5);

  const top = scored.slice(0, 10).map((x) => x.a);
  for (let i = top.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [top[i], top[j]] = [top[j], top[i]];
  }
  return top.slice(0, n);
}
