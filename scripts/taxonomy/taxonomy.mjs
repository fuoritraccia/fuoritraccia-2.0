// Tassonomia di FUORITRACCIA: l'unica fonte di verità per tag e mood.
// Per cambiarla: modifica questo file, poi `node scripts/build-taxonomy-sql.mjs`
// e incolla supabase/seed/taxonomy.sql nell'editor SQL di Supabase (è rieseguibile).
//
// Pesi mood (1-100): 100 = il tag È quel mood · 80 = lo evoca quasi sempre ·
// 50 = spesso · 30 = a volte. Più mood per tag sono normali.
// Gli alias sono i tag grezzi (Last.fm ecc.) in MINUSCOLO; slug e slug-con-spazi
// sono alias impliciti.
import { ATMOSPHERES } from "../../src/data/atmospheres.js";

export const MOODS = ATMOSPHERES.map((a, i) => ({
  key: a.key, label: a.label, gloss: a.gloss, sort_order: i,
}));

const t = (slug, label, kind, moods = {}, aliases = []) => ({ slug, label, kind, moods, aliases });
const g = (slug, label, moods, aliases) => t(slug, label, "genre", moods, aliases);
const d = (slug, label, moods, aliases) => t(slug, label, "descriptor", moods, aliases);

export const TAGS = [
  // ---- generi di base (utili anche solo come filtro) ----
  g("rock", "Rock", { carica: 30 }, ["rock", "classic rock", "album rock"]),
  g("pop", "Pop", { buonumore: 30 }),
  g("electronic", "Elettronica", {}, ["electronic", "electronica", "electro"]),
  g("hip-hop", "Hip-hop", { carica: 50, buonumore: 30 }, ["hip-hop", "hip hop", "rap"]),
  g("jazz", "Jazz", { rilassante: 40, notturno: 30 }),
  g("classical", "Classica", { concentrato: 30, malinconico: 30 }, ["classical", "classical music"]),
  g("folk", "Folk", { rilassante: 60, malinconico: 40 }),
  g("blues", "Blues", { malinconico: 40, notturno: 30 }, ["blues", "chicago blues", "electric blues", "delta blues"]),
  g("indie", "Indie", {}, ["indie", "indie rock", "alternative/indie rock"]),
  g("alternative", "Alternativa", {}, ["alternative", "alternative rock", "alternative and punk"]),
  g("country", "Country", { rilassante: 30 }, ["country", "contemporary country"]),
  g("reggae", "Reggae", { buonumore: 70, rilassante: 40 }, ["reggae", "roots reggae"]),
  // ---- carica ----
  g("punk", "Punk", { carica: 90 }, ["punk", "punk rock"]),
  g("hardcore-punk", "Hardcore punk", { carica: 100 }, ["hardcore", "hardcore punk"]),
  g("metal", "Metal", { carica: 90 }, ["metal", "heavy metal", "thrash metal"]),
  g("hard-rock", "Hard rock", { carica: 80 }),
  g("garage-rock", "Garage rock", { carica: 80 }),
  g("drum-and-bass", "Drum & bass", { carica: 90, notturno: 30 }, ["drum and bass", "drum & bass", "dnb", "jungle"]),
  g("breakbeat", "Breakbeat", { carica: 80 }, ["breakbeat", "big beat"]),
  g("funk-rock", "Funk rock", { carica: 70, buonumore: 60 }),
  g("ska", "Ska", { carica: 60, buonumore: 80 }),
  g("rave", "Rave", { carica: 90 }, ["rave", "hardcore techno", "acid house"]),
  g("madchester", "Madchester", { carica: 60, buonumore: 70 }),
  // ---- buonumore ----
  g("funk", "Funk", { buonumore: 90, carica: 40 }, ["funk", "funk soul"]),
  g("disco", "Disco", { buonumore: 90, carica: 40 }),
  g("nu-disco", "Nu-disco", { buonumore: 90 }, ["nu disco", "nu-disco", "disco house"]),
  g("boogie", "Boogie", { buonumore: 80 }),
  g("soul", "Soul", { buonumore: 60, romantico: 60 }, ["soul", "northern soul", "classic soul"]),
  g("afrobeat", "Afrobeat", { buonumore: 90, carica: 50 }),
  g("highlife", "Highlife", { buonumore: 90 }),
  g("tropicalia", "Tropicália", { buonumore: 80 }, ["tropicalia", "tropicália"]),
  g("cumbia", "Cumbia", { buonumore: 90 }),
  g("sunshine-pop", "Sunshine pop", { buonumore: 100 }),
  g("city-pop", "City pop", { buonumore: 80, notturno: 40 }, ["city pop", "citypop"]),
  g("jangle-pop", "Jangle pop", { buonumore: 70 }),
  g("indie-pop", "Indie pop", { buonumore: 70, rilassante: 30 }, ["indie pop", "twee pop"]),
  // ---- rilassante ----
  g("acoustic", "Acustico", { rilassante: 90 }, ["acoustic"]),
  g("bossa-nova", "Bossa nova", { rilassante: 80, romantico: 80 }, ["bossa nova", "bossanova"]),
  g("lo-fi", "Lo-fi", { rilassante: 80, concentrato: 60 }, ["lo-fi", "lofi", "lo fi"]),
  g("neo-soul", "Neo-soul", { rilassante: 80, romantico: 70 }, ["neo soul", "neo-soul"]),
  g("cool-jazz", "Cool jazz", { rilassante: 80, notturno: 60 }, ["cool jazz"]),
  g("dream-pop", "Dream pop", { rilassante: 70, malinconico: 60, introspettivo: 40 }, ["dream pop", "dreampop"]),
  g("ambient-pop", "Ambient pop", { rilassante: 80 }),
  g("chamber-folk", "Chamber folk", { rilassante: 70, malinconico: 60 }, ["chamber folk", "chamber pop"]),
  g("singer-songwriter", "Cantautorato", { rilassante: 60, romantico: 50, malinconico: 50 }, ["singer-songwriter", "singer songwriter", "cantautore"]),
  // ---- romantico ----
  g("rnb", "R&B", { romantico: 80, rilassante: 50 }, ["r&b", "rnb", "rhythm and blues", "contemporary r&b", "alternative r&b", "rnb swing"]),
  g("slow-jam", "Slow jam", { romantico: 100 }, ["slow jam", "quiet storm"]),
  g("jazz-vocal", "Jazz vocale", { romantico: 90, notturno: 40 }, ["vocal jazz", "jazz vocal", "jazz vocals"]),
  g("crooner", "Crooner", { romantico: 90 }, ["crooner", "traditional pop", "easy listening"]),
  g("chanson", "Chanson", { romantico: 70, malinconico: 50 }, ["chanson", "french chanson", "chanson française", "chanson francaise"]),
  // ---- malinconico ----
  g("slowcore", "Slowcore", { malinconico: 100 }),
  g("sadcore", "Sadcore", { malinconico: 100 }),
  g("shoegaze", "Shoegaze", { malinconico: 70, introspettivo: 60 }),
  g("emo", "Emo", { malinconico: 80, carica: 30 }, ["emo", "midwest emo", "emo rock"]),
  g("doom-folk", "Doom folk", { malinconico: 100 }, ["doom folk", "dark folk"]),
  g("modern-classical", "Neoclassica", { malinconico: 80, concentrato: 70 }, ["modern classical", "neoclassical", "neo-classical", "contemporary classical"]),
  // ---- introspettivo ----
  g("prog-rock", "Prog rock", { introspettivo: 90 }, ["progressive rock", "prog rock", "prog"]),
  g("psychedelic-rock", "Rock psichedelico", { introspettivo: 90 }, ["psychedelic rock", "psychedelic", "psych rock", "psychedelia", "neo-psychedelia", "neopsychedelia"]),
  g("space-rock", "Space rock", { introspettivo: 90 }),
  g("krautrock", "Krautrock", { introspettivo: 80, concentrato: 40 }, ["krautrock", "kraut", "motorik"]),
  g("art-rock", "Art rock", { introspettivo: 80 }, ["art rock", "experimental rock"]),
  g("drone", "Drone", { introspettivo: 80, concentrato: 40 }),
  g("fourth-world", "Fourth world", { introspettivo: 90 }, ["fourth world", "new age"]),
  // ---- notturno ----
  g("trip-hop", "Trip-hop", { notturno: 100, rilassante: 40 }, ["trip-hop", "trip hop", "triphop"]),
  g("dub", "Dub", { notturno: 70, rilassante: 50 }),
  g("deep-house", "Deep house", { notturno: 90 }, ["deep house"]),
  g("dub-techno", "Dub techno", { notturno: 90, concentrato: 60 }, ["dub techno"]),
  g("downtempo", "Downtempo", { notturno: 80, rilassante: 70 }, ["downtempo"]),
  g("ambient-techno", "Ambient techno", { notturno: 80, concentrato: 60 }),
  g("jazz-noir", "Jazz noir", { notturno: 100 }, ["noir jazz", "jazz noir", "dark jazz"]),
  g("spiritual-jazz", "Spiritual jazz", { notturno: 60, introspettivo: 80 }, ["spiritual jazz"]),
  // ---- concentrato ----
  g("ambient", "Ambient", { concentrato: 90, rilassante: 70, introspettivo: 50 }),
  g("post-rock", "Post-rock", { concentrato: 80, malinconico: 50, introspettivo: 50 }, ["post-rock", "post rock"]),
  g("minimalism", "Minimalismo", { concentrato: 90, introspettivo: 50 }, ["minimalism", "minimal music", "minimalist"]),
  g("minimal-techno", "Minimal techno", { concentrato: 90 }, ["minimal techno", "minimal"]),
  g("idm", "IDM", { concentrato: 70 }, ["idm", "intelligent dance music"]),
  g("lo-fi-beats", "Lo-fi beats", { concentrato: 90, rilassante: 70 }, ["lofi beats", "lo-fi beats", "lofi hip hop", "chillhop"]),
  g("math-rock", "Math rock", { concentrato: 70 }, ["math rock", "mathrock"]),
  // ---- descrittori (tag-umore delle persone) ----
  d("melancholy", "Malinconico", { malinconico: 100 }, ["melancholy", "melancholic", "melancholia"]),
  d("sad", "Triste", { malinconico: 100 }, ["sad", "sadness", "depressing", "depressive"]),
  d("nostalgic", "Nostalgico", { malinconico: 70, rilassante: 30 }, ["nostalgic", "nostalgia"]),
  d("rainy-day", "Giorno di pioggia", { malinconico: 90, rilassante: 50 }, ["rainy day", "rainy", "rain", "autumn"]),
  d("emotional", "Emozionante", { malinconico: 60, romantico: 40 }, ["emotional", "emotive", "heartbreak", "heartbreaking"]),
  d("chillout", "Chill", { rilassante: 100 }, ["chill", "chillout", "chill-out", "chilled"]),
  d("mellow", "Soffuso", { rilassante: 100 }, ["mellow", "smooth"]),
  d("relaxing", "Rilassante", { rilassante: 100 }, ["relaxing", "relax", "relaxation", "calm", "calming", "soothing", "peaceful"]),
  d("sleep", "Per dormire", { rilassante: 90, notturno: 50 }, ["sleep", "lullaby", "bedtime"]),
  d("happy", "Allegro", { buonumore: 100 }, ["happy", "happiness", "cheerful", "joyful", "feel good", "feel-good", "feelgood"]),
  d("uplifting", "Solare", { buonumore: 90, carica: 40 }, ["uplifting", "upbeat", "positive"]),
  d("summer", "Estate", { buonumore: 90, rilassante: 30 }, ["summer", "summertime", "beach", "sunny"]),
  d("party", "Festa", { buonumore: 80, carica: 70 }, ["party", "dance", "danceable", "club"]),
  d("energetic", "Energico", { carica: 100 }, ["energetic", "energy", "high energy", "powerful", "aggressive"]),
  d("workout", "Allenamento", { carica: 90 }, ["workout", "gym", "running"]),
  d("romantic", "Romantico", { romantico: 100 }, ["romantic", "romance", "love", "love songs"]),
  d("sexy", "Sensuale", { romantico: 90, notturno: 40 }, ["sexy", "sensual", "seductive"]),
  d("intimate", "Intimo", { romantico: 70, rilassante: 60 }, ["intimate", "tender", "gentle"]),
  d("atmospheric", "Atmosferico", { introspettivo: 70, notturno: 40, concentrato: 40 }, ["atmospheric", "atmosphere", "ethereal"]),
  d("dreamy", "Sognante", { introspettivo: 70, rilassante: 60 }, ["dreamy", "dream", "dreamlike", "floating"]),
  d("trippy", "Psichedelico", { introspettivo: 90 }, ["trippy", "psychedelic trip", "mind-bending"]),
  d("spacey", "Spaziale", { introspettivo: 90 }, ["spacey", "space", "cosmic"]),
  d("hypnotic", "Ipnotico", { concentrato: 80, introspettivo: 60 }, ["hypnotic", "trance-like", "repetitive"]),
  d("cinematic", "Cinematico", { introspettivo: 60, malinconico: 40, concentrato: 40 }, ["cinematic", "soundtrack", "score", "film score"]),
  d("dark", "Oscuro", { notturno: 80, introspettivo: 50 }, ["dark", "darkness", "gloomy", "brooding"]),
  d("late-night", "Ore piccole", { notturno: 100 }, ["late night", "late-night", "night", "nighttime", "night drive", "midnight"]),
  d("study", "Studio", { concentrato: 100 }, ["study", "studying", "work music", "background"]),
  d("focus", "Focus", { concentrato: 100 }, ["focus", "concentration", "productivity"]),
  d("instrumental", "Strumentale", { concentrato: 60 }, ["instrumental", "instrumentals"]),

  // ---- aggiunte dopo il primo import: i tag più diffusi che non venivano riconosciuti ----
  // rock e dintorni
  g("pop-rock", "Pop rock", { buonumore: 50, carica: 30 }, ["pop rock", "pop/rock", "contemporary pop/rock"]),
  g("soft-rock", "Soft rock", { rilassante: 60, romantico: 50 }, ["soft rock", "adult contemporary"]),
  g("folk-rock", "Folk rock", { rilassante: 50, buonumore: 40 }),
  g("blues-rock", "Blues rock", { carica: 50, notturno: 30 }),
  g("country-rock", "Country rock", { rilassante: 40, buonumore: 40 }),
  g("grunge", "Grunge", { carica: 70, malinconico: 50 }),
  g("pop-punk", "Pop punk", { carica: 70, buonumore: 60 }),
  g("post-punk", "Post-punk", { notturno: 60, introspettivo: 50, carica: 30 }, ["post-punk", "post punk"]),
  g("new-wave", "New wave", { buonumore: 40, notturno: 40 }),
  g("dark-wave", "Dark wave", { notturno: 90, malinconico: 70 }, ["dark wave", "darkwave", "coldwave", "cold wave"]),
  g("stoner-rock", "Stoner rock", { carica: 60, introspettivo: 50 }, ["stoner rock", "stoner", "desert rock"]),
  g("experimental", "Sperimentale", { introspettivo: 60, concentrato: 30 }),
  g("noise", "Noise", { carica: 60, introspettivo: 40 }),
  g("industrial", "Industrial", { carica: 70, notturno: 50 }),
  // pop ed elettronica
  g("art-pop", "Art pop", { introspettivo: 50, rilassante: 30 }),
  g("alternative-pop", "Pop alternativo", { introspettivo: 30, rilassante: 30 }, ["alternative pop", "alternative pop/rock"]),
  g("indie-folk", "Indie folk", { rilassante: 80, malinconico: 40 }),
  g("dance-pop", "Dance pop", { buonumore: 80, carica: 50 }),
  g("electropop", "Electropop", { buonumore: 60, notturno: 30 }),
  g("synth-pop", "Synth-pop", { buonumore: 50, notturno: 40 }, ["synth-pop", "synthpop", "synth pop"]),
  g("synthwave", "Synthwave", { notturno: 80, carica: 40 }, ["synthwave", "retrowave", "outrun"]),
  g("vaporwave", "Vaporwave", { notturno: 60, rilassante: 60, introspettivo: 50 }),
  g("house", "House", { buonumore: 70, carica: 60 }),
  g("techno", "Techno", { carica: 70, concentrato: 50, notturno: 50 }),
  g("trance", "Trance", { carica: 60, introspettivo: 40, buonumore: 40 }),
  g("happy-hardcore", "Happy hardcore", { carica: 90, buonumore: 70 }),
  g("dark-ambient", "Dark ambient", { notturno: 90, introspettivo: 80, concentrato: 50 }),
  g("pop-rap", "Pop rap", { buonumore: 50, carica: 40 }),
  g("latin", "Latin", { buonumore: 70, carica: 30 }, ["latin", "latin pop", "latino"]),
  // metal
  g("alternative-metal", "Alternative metal", { carica: 80 }),
  g("nu-metal", "Nu metal", { carica: 90 }),
  g("death-metal", "Death metal", { carica: 100 }),
  g("black-metal", "Black metal", { carica: 80, notturno: 40 }),
  g("atmospheric-black-metal", "Atmospheric black metal", { introspettivo: 60, malinconico: 50, carica: 50 }),
  g("doom-metal", "Doom metal", { malinconico: 70, introspettivo: 50, carica: 40 }),
  g("progressive-metal", "Progressive metal", { carica: 70, introspettivo: 50 }, ["progressive metal", "prog metal"]),
  // jazz, classica
  g("jazz-funk", "Jazz-funk", { buonumore: 70, notturno: 30 }, ["jazz-funk", "jazz funk"]),
  g("contemporary-jazz", "Jazz contemporaneo", { rilassante: 60, notturno: 40 }, ["contemporary jazz", "smooth jazz"]),
  g("romantic-classical", "Classica romantica", { romantico: 60, malinconico: 50, rilassante: 50 }, ["romantic classical", "romantic era"]),
  // jazz e confini
  g("bebop", "Bebop", { carica: 50, notturno: 30 }),
  g("hard-bop", "Hard bop", { carica: 40, notturno: 40 }, ["hard bop", "hardbop"]),
  g("free-jazz", "Free jazz", { carica: 60, introspettivo: 60 }, ["free jazz", "avant-garde jazz", "avant garde jazz"]),
  g("jazz-fusion", "Jazz fusion", { carica: 50, introspettivo: 40 }, ["jazz fusion", "fusion", "jazz-rock"]),
  g("acid-jazz", "Acid jazz", { buonumore: 70, notturno: 30 }, ["acid jazz"]),
  g("jazz-rap", "Jazz rap", { carica: 50, notturno: 40, buonumore: 30 }, ["jazz rap", "jazz-hop", "jazz hop", "jazzy hip hop", "jazzy hip-hop"]),
  g("nu-jazz", "Nu jazz", { notturno: 50, rilassante: 40 }, ["nu jazz", "nujazz"]),
  g("swing", "Swing", { buonumore: 80, romantico: 30 }, ["swing", "big band", "swing jazz"]),
  // descrittori
  d("passionate", "Appassionato", { romantico: 70, carica: 40 }, ["passionate", "passion"]),
  d("rhythmic", "Ritmico", { carica: 50, buonumore: 40 }, ["rhythmic", "groovy", "groove"]),
  d("melodic", "Melodico", { rilassante: 40, buonumore: 30 }, ["melodic", "melodic rock", "melody"]),
];


// Famiglie di generi: servono alla schermata Esplora ("jazz", "cantautorato"…).
// Un tag può stare in più famiglie. Ogni slug deve esistere in TAGS (lo controlla validate()).
export const FAMILIES = [
  { key: "rock", label: "Rock", tags: ["rock", "hard-rock", "garage-rock", "pop-rock", "soft-rock", "folk-rock", "blues-rock", "country-rock", "grunge", "stoner-rock", "alternative", "art-rock", "prog-rock", "psychedelic-rock", "space-rock", "krautrock", "funk-rock", "madchester"] },
  { key: "indie", label: "Indie e post-rock", tags: ["indie", "indie-pop", "jangle-pop", "dream-pop", "shoegaze", "slowcore", "sadcore", "emo", "post-rock", "math-rock", "indie-folk", "lo-fi"] },
  { key: "punk", label: "Punk e new wave", tags: ["punk", "hardcore-punk", "pop-punk", "post-punk", "new-wave", "dark-wave", "ska"] },
  { key: "metal", label: "Metal", tags: ["metal", "alternative-metal", "nu-metal", "death-metal", "black-metal", "atmospheric-black-metal", "doom-metal", "progressive-metal"] },
  { key: "pop", label: "Pop", tags: ["pop", "sunshine-pop", "city-pop", "art-pop", "alternative-pop", "dance-pop", "electropop", "synth-pop", "ambient-pop", "crooner"] },
  { key: "elettronica", label: "Elettronica", tags: ["electronic", "house", "deep-house", "techno", "trance", "drum-and-bass", "breakbeat", "rave", "happy-hardcore", "idm", "minimal-techno", "dub-techno", "ambient-techno", "downtempo", "trip-hop", "synthwave", "vaporwave", "nu-disco", "disco", "lo-fi-beats", "industrial"] },
  { key: "ambient", label: "Ambient e sperimentale", tags: ["ambient", "dark-ambient", "drone", "fourth-world", "minimalism", "experimental", "noise"] },
  { key: "jazz", label: "Jazz", tags: ["jazz", "cool-jazz", "jazz-vocal", "jazz-noir", "spiritual-jazz", "jazz-funk", "contemporary-jazz", "bebop", "hard-bop", "free-jazz", "jazz-fusion", "acid-jazz", "jazz-rap", "nu-jazz", "swing"] },
  { key: "soul", label: "Soul, funk e R&B", tags: ["soul", "neo-soul", "rnb", "slow-jam", "funk", "boogie", "disco", "nu-disco"] },
  { key: "hiphop", label: "Hip-hop", tags: ["hip-hop", "pop-rap", "jazz-rap"] },
  { key: "folk", label: "Folk e cantautorato", tags: ["folk", "singer-songwriter", "chamber-folk", "indie-folk", "acoustic", "doom-folk", "country", "country-rock", "chanson", "folk-rock"] },
  { key: "classica", label: "Classica e colonne sonore", tags: ["classical", "modern-classical", "romantic-classical", "cinematic"] },
  { key: "blues", label: "Blues", tags: ["blues", "blues-rock"] },
  { key: "mondo", label: "Reggae e musica del mondo", tags: ["reggae", "dub", "afrobeat", "highlife", "tropicalia", "cumbia", "bossa-nova", "latin"] },
];

// Controllo di coerenza: slug e alias unici, mood esistenti, pesi validi.
export function validate() {
  const known = new Set(TAGS.map((x) => x.slug));
  for (const f of FAMILIES) {
    for (const sl of f.tags) if (!known.has(sl)) throw new Error("famiglia " + f.key + ": tag sconosciuto " + sl);
  }
  const moodKeys = new Set(MOODS.map((m) => m.key));
  const slugs = new Set();
  const aliasOwner = new Map();
  for (const tag of TAGS) {
    if (slugs.has(tag.slug)) throw new Error(`slug duplicato: ${tag.slug}`);
    slugs.add(tag.slug);
    for (const [mk, w] of Object.entries(tag.moods)) {
      if (!moodKeys.has(mk)) throw new Error(`${tag.slug}: mood sconosciuto "${mk}"`);
      if (!Number.isInteger(w) || w < 1 || w > 100) throw new Error(`${tag.slug}: peso non valido per ${mk}`);
    }
    for (const a of aliasesOf(tag)) {
      const prev = aliasOwner.get(a);
      if (prev && prev !== tag.slug) throw new Error(`alias "${a}" è in "${prev}" e in "${tag.slug}"`);
      aliasOwner.set(a, tag.slug);
    }
  }
}

export function aliasesOf(tag) {
  const all = new Set([tag.slug, tag.slug.replace(/-/g, " "), ...tag.aliases].map((s) => s.toLowerCase().trim()));
  return [...all].filter(Boolean);
}
