// Le 8 atmosfere, in ordine di progressione energia/mood (l'ordine conta).
// `prompt` è il testo passato a Gemini via ?mood= — non cambiarlo senza motivo.
// `bgClass` è una classe Tailwind letterale (serve che compaia così nel sorgente
// perché il JIT la generi). `gloss` è la riga di sottotitolo sulla tile.
export const ATMOSPHERES = [
  {
    key: "carica",
    label: "Carica",
    gloss: "Ritmo alto, adrenalina, niente pause.",
    bgClass: "bg-atmo-carica",
    prompt:
      "Musica ad alto ritmo, adrenalinica ed energizzante. Rock, Metal, Punk, Hip-Hop tirato, Elettronica spinta o Pop ritmato.",
  },
  {
    key: "rilassante",
    label: "Rilassante",
    gloss: "Acustica e soffusa, volume basso.",
    bgClass: "bg-atmo-rilassante",
    prompt:
      "Musica morbida, avvolgente, acustica o soffusa. Neo-Soul, Jazz serale, Folk acustico, Lo-Fi, R&B o Slow Pop.",
  },
  {
    key: "buonumore",
    label: "Buonumore",
    gloss: "Solare e spensierata, groove contagiosi.",
    bgClass: "bg-atmo-buonumore",
    prompt:
      "Dischi che mettono di buonumore: solari, spensierati, con groove contagiosi. Funk, Soul allegro, Nu-Disco, Pop luminoso, Afrobeat, Reggae in levare.",
  },
  {
    key: "romantico",
    label: "Romantico",
    gloss: "Calda e sensuale, musica per due.",
    bgClass: "bg-atmo-romantico",
    prompt:
      "Musica per due, calda e sensuale. Soul e R&B intimo, Jazz vocale, ballate d'autore, Bossa Nova, Slow Jam, songwriting amoroso.",
  },
  {
    key: "malinconico",
    label: "Malinconico",
    gloss: "Nostalgia e pioggia, dischi che commuovono.",
    bgClass: "bg-atmo-malinconico",
    prompt:
      "Musica malinconica e commovente, che sa di nostalgia e pioggia. Slowcore, Sadcore, Folk triste, Indie doloroso, cantautorato brumoso, piano solitario.",
  },
  {
    key: "introspettivo",
    label: "Introspettivo",
    gloss: "Viaggi sonori a occhi chiusi.",
    bgClass: "bg-atmo-introspettivo",
    prompt:
      "Musica espansiva e immersiva, viaggi sonori a occhi chiusi. Prog rock, psichedelia, space rock, art rock, kraut, atmosfere oniriche e filosofiche.",
  },
  {
    key: "notturno",
    label: "Notturno",
    gloss: "Ore piccole, suono ovattato e cittadino.",
    bgClass: "bg-atmo-notturno",
    prompt:
      "Colonna sonora delle ore piccole: musica notturna, ovattata, cittadina. Trip-Hop, Dub, Deep House lenta, Jazz noir, Downtempo, Ambient Techno.",
  },
  {
    key: "concentrato",
    label: "Concentrato",
    gloss: "Strumentale e ipnotica, nessuna voce a distrarre.",
    bgClass: "bg-atmo-concentrato",
    prompt:
      "Musica strumentale e ipnotica per concentrarsi, senza voci invadenti. Ambient, Post-Rock, minimalismo, Classica contemporanea, Minimal Techno, Lo-Fi beats.",
  },
];

/** Pick casuale "Fidati della puntina" — striscia in cima a /scopri. */
export const SURPRISE_PROMPT =
  "Sorprendimi con un genere o un'epoca inaspettata, lontana dal mainstream. Qualcosa di eclettico, imprevedibile, fuori dagli schemi soliti — un disco che difficilmente avrei scoperto da solo.";
