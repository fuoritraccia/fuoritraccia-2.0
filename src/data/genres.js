import { mulberry32, getSessionSeed } from "./rotation";

/**
 * Mappa curata dei generi musicali principali, con per ciascuno i tre album
 * considerati fondamentali. Lista statica (non generata al volo).
 * Usata dalla sezione /generi e dai "monoliti" di /scopri (invio a vuoto).
 */
export const GENRES = [
  {
    slug: "rock",
    name: "Rock",
    blurb:
      "La forma che ha definito il Novecento: chitarra, basso, batteria e l'idea che una band possa dire tutto. Dalla ruvidezza del garage all'ambizione del concept album.",
    mood: "Rock essenziale, band con chitarra basso e batteria, dai suoni ruvidi del garage all'ambizione del concept album.",
    albums: [
      { artist: "The Velvet Underground & Nico", title: "The Velvet Underground & Nico", year: "1967", description: "Il disco da cui è nato mezzo rock alternativo." },
      { artist: "The Beatles", title: "Revolver", year: "1966", description: "Lo studio di registrazione diventa strumento." },
      { artist: "Radiohead", title: "OK Computer", year: "1997", description: "L'ansia di fine millennio messa in musica." },
    ],
  },
  {
    slug: "jazz",
    name: "Jazz",
    blurb:
      "L'arte dell'improvvisazione e del dialogo tra musicisti. In cent'anni è passato dalle sale da ballo alla ricerca più radicale senza mai smettere di swingare.",
    mood: "Jazz nelle sue forme fondamentali: hard bop, modale, spirituale, con improvvisazione e interplay tra musicisti.",
    albums: [
      { artist: "Miles Davis", title: "Kind of Blue", year: "1959", description: "Il jazz modale: l'album più influente del genere." },
      { artist: "John Coltrane", title: "A Love Supreme", year: "1965", description: "Una preghiera in quattro movimenti." },
      { artist: "Charles Mingus", title: "Mingus Ah Um", year: "1959", description: "Gospel, blues e rabbia politica in un solo respiro." },
    ],
  },
  {
    slug: "hip-hop",
    name: "Hip Hop",
    blurb:
      "Parola, ritmo e campionamento: la cultura nata nel Bronx che ha riscritto il pop mondiale. Il beat come fondamenta, la voce come strumento principale.",
    mood: "Hip hop imprescindibile, produzioni basate sul campionamento, liriche dense, boom bap ed evoluzioni successive.",
    albums: [
      { artist: "A Tribe Called Quest", title: "The Low End Theory", year: "1991", description: "Jazz e boom bap: il manuale del rap che ragiona." },
      { artist: "Nas", title: "Illmatic", year: "1994", description: "Dieci tracce, zero grasso: New York in versi." },
      { artist: "Kendrick Lamar", title: "To Pimp a Butterfly", year: "2015", description: "Funk, free jazz e coscienza, tutto insieme." },
    ],
  },
  {
    slug: "elettronica",
    name: "Elettronica",
    blurb:
      "Musica costruita con sintetizzatori, drum machine e computer. Dalla pista da ballo all'ascolto in cuffia, un territorio che continua a inventarsi da zero.",
    mood: "Elettronica in tutte le sue anime: techno, ambient, IDM, house, musica costruita con sintetizzatori e drum machine.",
    albums: [
      { artist: "Aphex Twin", title: "Selected Ambient Works 85-92", year: "1992", description: "Techno da cameretta che sembra venuta dal futuro." },
      { artist: "Daft Punk", title: "Discovery", year: "2001", description: "Nostalgia disco filtrata, euforia pura." },
      { artist: "Boards of Canada", title: "Music Has the Right to Children", year: "1998", description: "Infanzia sfocata, sintetizzatori che ricordano male." },
    ],
  },
  {
    slug: "soul-rnb",
    name: "Soul & R&B",
    blurb:
      "Il gospel portato fuori dalla chiesa: voce, groove e sentimento. La colonna sonora dell'amore, della lotta e di tutto quello che sta in mezzo.",
    mood: "Soul e R&B con voce potente, groove organico e radici gospel, dai classici Motown al neo-soul.",
    albums: [
      { artist: "Marvin Gaye", title: "What's Going On", year: "1971", description: "Il soul smette di cantare l'amore e guarda il mondo." },
      { artist: "Stevie Wonder", title: "Innervisions", year: "1973", description: "Un uomo, una tastiera, un intero universo." },
      { artist: "D'Angelo", title: "Voodoo", year: "2000", description: "Groove liquido, il tempo che si piega." },
    ],
  },
  {
    slug: "folk",
    name: "Folk",
    blurb:
      "Voce e strumenti acustici, canzoni che sembrano esistere da sempre. La tradizione popolare come punto di partenza per raccontare il presente.",
    mood: "Folk e cantautorato acustico, voce e chitarra, canzoni intime dalla tradizione popolare.",
    albums: [
      { artist: "Bob Dylan", title: "Highway 61 Revisited", year: "1965", description: "Il folk si attacca alla corrente e non torna indietro." },
      { artist: "Joni Mitchell", title: "Blue", year: "1971", description: "Diario a cuore aperto, nessuna difesa." },
      { artist: "Nick Drake", title: "Pink Moon", year: "1972", description: "Voce e chitarra, mezz'ora, niente di superfluo." },
    ],
  },
  {
    slug: "cantautorato-italiano",
    name: "Cantautorato italiano",
    blurb:
      "La canzone d'autore come piccola letteratura: testi che pesano quanto la melodia. Una scuola che ha dato all'Italia i suoi poeti più ascoltati.",
    mood: "Cantautorato italiano d'autore, testi importanti e melodie memorabili, la grande canzone italiana.",
    albums: [
      { artist: "Fabrizio De André", title: "Creuza de mä", year: "1984", description: "Il Mediterraneo cantato in genovese, senza confini." },
      { artist: "Lucio Battisti", title: "Anima latina", year: "1974", description: "Il pop italiano che si perde nella psichedelia." },
      { artist: "Rino Gaetano", title: "Mio fratello è figlio unico", year: "1976", description: "Ironia amara su un'Italia che non cambia." },
    ],
  },
  {
    slug: "punk-post-punk",
    name: "Punk & Post-punk",
    blurb:
      "Prima la scarica di energia e il rifiuto di ogni regola, poi la stessa urgenza raffreddata in geometrie spigolose e atmosfere tese.",
    mood: "Punk e post-punk, energia diretta e chitarre spigolose, bassi in evidenza e atmosfere urgenti.",
    albums: [
      { artist: "The Clash", title: "London Calling", year: "1979", description: "Punk che divora reggae, ska e rockabilly senza scusarsi." },
      { artist: "Joy Division", title: "Unknown Pleasures", year: "1979", description: "Il freddo di Manchester diventa suono." },
      { artist: "Television", title: "Marquee Moon", year: "1977", description: "Due chitarre che si rincorrono per dieci minuti." },
    ],
  },
  {
    slug: "metal",
    name: "Metal",
    blurb:
      "Volume, distorsione e virtuosismo al servizio di qualcosa di più grande della vita. Dal riff pesante come il piombo alle architetture più estreme.",
    mood: "Metal nelle sue pietre miliari: heavy, thrash, doom, riff pesanti e virtuosismo.",
    albums: [
      { artist: "Black Sabbath", title: "Paranoid", year: "1970", description: "Il riff che ha inventato il metal, dalla nebbia industriale di Birmingham." },
      { artist: "Metallica", title: "Master of Puppets", year: "1986", description: "Il thrash diventa opera: otto brani, nessun cedimento." },
      { artist: "Slayer", title: "Reign in Blood", year: "1986", description: "Ventinove minuti a velocità impossibile, senza un attimo di respiro." },
    ],
  },
  {
    slug: "pop",
    name: "Pop",
    blurb:
      "L'arte di scrivere la canzone perfetta: tre minuti che restano in testa per sempre. Sotto la superficie levigata, spesso, un lavoro di studio maniacale.",
    mood: "Pop d'autore e classici senza tempo, canzoni perfette con produzioni curate nei minimi dettagli.",
    albums: [
      { artist: "The Beach Boys", title: "Pet Sounds", year: "1966", description: "Armonie vocali come cattedrali, malinconia sotto il sole della California." },
      { artist: "Michael Jackson", title: "Thriller", year: "1982", description: "Il disco più venduto di sempre, ancora una lezione di ritmo e produzione." },
      { artist: "Kate Bush", title: "Hounds of Love", year: "1985", description: "Una facciata di singoli perfetti, l'altra un poema sonoro." },
    ],
  },
  {
    slug: "reggae-dub",
    name: "Reggae & Dub",
    blurb:
      "Il contrattempo della Giamaica e la sua eco: basso profondo, spazio e riverbero. Il dub è il momento in cui il mixer diventa strumento.",
    mood: "Reggae e dub giamaicano, basso profondo, contrattempo, spazio e riverbero, il mixer come strumento.",
    albums: [
      { artist: "Bob Marley & The Wailers", title: "Exodus", year: "1977", description: "Il reggae diventa messaggio universale senza perdere il groove." },
      { artist: "Augustus Pablo", title: "King Tubby Meets Rockers Uptown", year: "1976", description: "Il dub allo stato puro: melodica, eco e vuoto che diventano musica." },
      { artist: "Burning Spear", title: "Marcus Garvey", year: "1975", description: "Roots reggae ipnotico e spirituale, la storia raccontata in trance." },
    ],
  },
  {
    slug: "ambient-sperimentale",
    name: "Ambient & Sperimentale",
    blurb:
      "Musica pensata come spazio più che come brano: texture, durata, silenzio. Dischi da attraversare, non da canticchiare.",
    mood: "Ambient e musica sperimentale, texture e durata, dischi immersivi da attraversare a occhi chiusi.",
    albums: [
      { artist: "Brian Eno", title: "Ambient 1: Music for Airports", year: "1978", description: "L'ambient inventato con una frase e molto silenzio." },
      { artist: "William Basinski", title: "The Disintegration Loops", year: "2002", description: "Nastri che si sbriciolano mentre suonano: il tempo in diretta." },
      { artist: "Talk Talk", title: "Spirit of Eden", year: "1988", description: "Rock che si dissolve nel silenzio e nell'improvvisazione." },
    ],
  },
];

export const GENRE_NAMES = GENRES.map((g) => g.name);

/**
 * Un album per genere, quale ruota per sessione (stesso seed dei mood).
 * Sincrono, nessuna chiamata esterna. Usato per l'invio a vuoto in /scopri.
 */
export function pickMonoliti() {
  const rand = mulberry32((getSessionSeed() ^ 0x9e3779b9) >>> 0);
  return GENRES.map((g) => {
    const pick = g.albums[Math.floor(rand() * g.albums.length)] || g.albums[0];
    return { ...pick, genre: g.name };
  });
}
