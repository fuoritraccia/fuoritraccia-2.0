import { mulberry32, getSessionSeed } from "./rotation";

/**
 * I "monoliti": i dischi imprescindibili di ogni grande genere. Lista curata
 * (non generata dall'IA) — vedi README. Ogni album passa comunque per
 * l'approfondimento IA on-demand del pannello "i".
 */
export const MONOLITI = [
  {
    genre: "Rock",
    albums: [
      { artist: "The Velvet Underground & Nico", title: "The Velvet Underground & Nico", year: "1967", description: "Il disco da cui è nato mezzo rock alternativo." },
      { artist: "The Beatles", title: "Revolver", year: "1966", description: "Lo studio di registrazione diventa strumento." },
      { artist: "Radiohead", title: "OK Computer", year: "1997", description: "L'ansia di fine millennio messa in musica." },
    ],
  },
  {
    genre: "Jazz",
    albums: [
      { artist: "Miles Davis", title: "Kind of Blue", year: "1959", description: "Il jazz modale: l'album più influente del genere." },
      { artist: "John Coltrane", title: "A Love Supreme", year: "1965", description: "Una preghiera in quattro movimenti." },
      { artist: "Charles Mingus", title: "Mingus Ah Um", year: "1959", description: "Gospel, blues e rabbia politica in un solo respiro." },
    ],
  },
  {
    genre: "Hip Hop",
    albums: [
      { artist: "A Tribe Called Quest", title: "The Low End Theory", year: "1991", description: "Jazz e boom bap: il manuale del rap che ragiona." },
      { artist: "Nas", title: "Illmatic", year: "1994", description: "Dieci tracce, zero grasso: New York in versi." },
      { artist: "Kendrick Lamar", title: "To Pimp a Butterfly", year: "2015", description: "Funk, free jazz e coscienza, tutto insieme." },
    ],
  },
  {
    genre: "Elettronica",
    albums: [
      { artist: "Aphex Twin", title: "Selected Ambient Works 85-92", year: "1992", description: "Techno da cameretta che sembra venuta dal futuro." },
      { artist: "Daft Punk", title: "Discovery", year: "2001", description: "Nostalgia disco filtrata, euforia pura." },
      { artist: "Boards of Canada", title: "Music Has the Right to Children", year: "1998", description: "Infanzia sfocata, sintetizzatori che ricordano male." },
    ],
  },
  {
    genre: "Soul & R&B",
    albums: [
      { artist: "Marvin Gaye", title: "What's Going On", year: "1971", description: "Il soul smette di cantare l'amore e guarda il mondo." },
      { artist: "Stevie Wonder", title: "Innervisions", year: "1973", description: "Un uomo, una tastiera, un intero universo." },
      { artist: "D'Angelo", title: "Voodoo", year: "2000", description: "Groove liquido, il tempo che si piega." },
    ],
  },
  {
    genre: "Folk",
    albums: [
      { artist: "Bob Dylan", title: "Highway 61 Revisited", year: "1965", description: "Il folk si attacca alla corrente e non torna indietro." },
      { artist: "Joni Mitchell", title: "Blue", year: "1971", description: "Diario a cuore aperto, nessuna difesa." },
      { artist: "Nick Drake", title: "Pink Moon", year: "1972", description: "Voce e chitarra, mezz'ora, niente di superfluo." },
    ],
  },
  {
    genre: "Cantautorato italiano",
    albums: [
      { artist: "Fabrizio De André", title: "Creuza de mä", year: "1984", description: "Il Mediterraneo cantato in genovese, senza confini." },
      { artist: "Lucio Battisti", title: "Anima latina", year: "1974", description: "Il pop italiano che si perde nella psichedelia." },
      { artist: "Rino Gaetano", title: "Mio fratello è figlio unico", year: "1976", description: "Ironia amara su un'Italia che non cambia." },
    ],
  },
  {
    genre: "Punk & Post-punk",
    albums: [
      { artist: "The Clash", title: "London Calling", year: "1979", description: "Punk che divora reggae, ska e rockabilly senza scusarsi." },
      { artist: "Joy Division", title: "Unknown Pleasures", year: "1979", description: "Il freddo di Manchester diventa suono." },
      { artist: "Television", title: "Marquee Moon", year: "1977", description: "Due chitarre che si rincorrono per dieci minuti." },
    ],
  },
  {
    genre: "Ambient & Sperimentale",
    albums: [
      { artist: "Brian Eno", title: "Ambient 1: Music for Airports", year: "1978", description: "L'ambient inventato con una frase e molto silenzio." },
      { artist: "William Basinski", title: "The Disintegration Loops", year: "2002", description: "Nastri che si sbriciolano mentre suonano: il tempo in diretta." },
      { artist: "Talk Talk", title: "Spirit of Eden", year: "1988", description: "Rock che si dissolve nel silenzio e nell'improvvisazione." },
    ],
  },
];

export const MONOLITI_GENRES = MONOLITI.map((g) => g.genre);

/**
 * Un album per genere, quale ruota per sessione (stesso seed dei mood).
 * Sincrono, nessuna chiamata IA.
 */
export function pickMonoliti() {
  const rand = mulberry32((getSessionSeed() ^ 0x9e3779b9) >>> 0);
  return MONOLITI.map((g) => {
    const pick = g.albums[Math.floor(rand() * g.albums.length)] || g.albums[0];
    return { ...pick, genre: g.genre };
  });
}
