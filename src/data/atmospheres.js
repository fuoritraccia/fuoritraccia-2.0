// Le 8 atmosfere, in ordine di progressione energia/mood (l'ordine conta per
// come sono STATE PENSATE, ma non per come vengono MOSTRATE: vedi
// `atmosferePerOra`). `prompts` è la lista di varianti passate a Gemini
// via ?atmo=<key>: ad ogni click ne viene pescata una a caso, così la stessa
// atmosfera non restituisce sempre gli stessi 3 album. Ogni variante è
// un'angolazione diversa dello stesso mood (ritmica, strumentazione, epoca,
// scena…). `prompt` (singolare) = la prima variante, tenuta per
// retrocompatibilità con eventuali link ?mood= vecchi.
// `bgClass` è una classe Tailwind letterale (serve che compaia così nel
// sorgente perché il JIT la generi).
//
// `label` è volutamente POETICA e ambigua (2026-09-29: erano aggettivi
// diretti — "Carica", "Malinconico" — sostituiti perché generici, la stessa
// scelta di qualunque app di mood). Anche `gloss` è poetico (2026-09-30):
// per un giorno ha portato i nomi dei generi, per spiegare una label
// ambigua, ma su un telefono veniva troncato a metà parola e il registro da
// tag stonava coi titoli. Ora è una frase COMPLETA, e deve stare per intero
// in due righe della tile: su 390px sono ~137px di testo a 12px, cioè
// **al massimo 36 caratteri**. `npm run test:atmosfere` lo controlla.
export const ATMOSPHERES = [
  {
    key: "carica",
    label: "Fiamma viva",
    gloss: "Da ascoltare a volume alto.",
    bgClass: "bg-atmo-carica",
    prompts: [
      "Musica ad alto ritmo, adrenalinica ed energizzante. Rock, metal, punk, hip-hop tirato, elettronica spinta o pop ritmato.",
      "Dischi trascinati da batteria e percussioni: groove martellanti, ritmica in primo piano. Funk-rock, afrobeat veloce, drum & bass, breakbeat, batteristi da spavento.",
      "Carica portata da fiati e ottoni: sezioni di trombe e sax che spingono. Big band tirata, ska, soul in levare, jazz-funk energico, brass band di New Orleans.",
      "La spinta di una scena e di un'epoca precisa: hardcore punk anni '80, Madchester, big beat di fine anni '90, garage rock dei primi 2000, rave.",
    ],
  },
  {
    key: "rilassante",
    label: "Respiro lento",
    gloss: "Per quando il mondo rallenta.",
    bgClass: "bg-atmo-rilassante",
    prompts: [
      "Musica morbida, avvolgente, acustica o soffusa. Neo-soul, jazz serale, folk acustico, lo-fi, R&B o slow pop.",
      "Solo chitarra acustica e voce, fingerpicking, arrangiamenti spogli. Folk intimista, songwriting da cameretta, American Primitive, ballate essenziali.",
      "Il volume basso di un piano bar a fine serata: jazz cameristico, piano trio delicato, standard sussurrati, cool jazz, bossa nova pacata.",
      "Suoni tiepidi e ovattati per rallentare: ambient pop, dream pop lento, chamber folk, Balearic in minore, R&B alternativo notturno.",
    ],
  },
  {
    key: "buonumore",
    label: "Sole alto",
    gloss: "Groove che non ti lasciano fermo.",
    bgClass: "bg-atmo-buonumore",
    prompts: [
      "Dischi che mettono di buonumore: solari, spensierati, con groove contagiosi. Funk, soul allegro, nu-disco, pop luminoso, afrobeat, reggae in levare.",
      "Groove da pista che fanno sorridere: funk classico, disco filtrata, boogie, soul-funk anni '70, basi con lo slap.",
      "Ritmi solari da ogni parte del mondo: afrobeat, highlife, tropicália, cumbia, MPB allegra, sound caraibico.",
      "Pop luminoso e spensierato di un'epoca precisa: sunshine pop anni '60, city pop giapponese, jangle pop anni '80, indie pop estivo dei 2000.",
    ],
  },
  {
    key: "romantico",
    label: "Luci soffuse",
    gloss: "Da ascoltare in due, vicini.",
    bgClass: "bg-atmo-romantico",
    prompts: [
      "Musica per due, calda e sensuale. Soul e R&B intimo, jazz vocale, ballate d'autore, bossa nova, slow jam, songwriting amoroso.",
      "Slow jam e quiet storm: R&B lento e sensuale, soul da camera, falsetti, drum machine morbide, atmosfere da luci basse.",
      "Voci e standard d'amore: jazz vocale, crooner, orchestrazioni di archi, ballate del Great American Songbook, torch songs.",
      "Canzoni d'amore d'autore e ritmi caldi: bossa nova, samba-canção, chanson, cantautorato intimo, folk romantico.",
    ],
  },
  {
    key: "malinconico",
    label: "Pioggia sul vetro",
    gloss: "Quando la malinconia fa compagnia.",
    bgClass: "bg-atmo-malinconico",
    prompts: [
      "Musica malinconica e commovente, che sa di nostalgia e pioggia. Slowcore, sadcore, folk triste, indie doloroso, cantautorato brumoso, piano solitario.",
      "Lentissimo e a cuore aperto: slowcore, sadcore, doom folk, cantautorato brumoso, chitarre che si trascinano.",
      "Malinconia da piano solo e archi: modern classical, neoclassica, colonne sonore struggenti, minimalismo dolente.",
      "Dischi di pioggia e nostalgia da un'epoca: dream pop anni '90, emo lo-fi, indie rock lacrimoso dei 2000, shoegaze malinconico.",
    ],
  },
  {
    key: "introspettivo",
    label: "Fuori orbita",
    gloss: "Viaggi da fare a occhi chiusi.",
    bgClass: "bg-atmo-introspettivo",
    prompts: [
      "Musica espansiva e immersiva, viaggi sonori a occhi chiusi. Prog rock, psichedelia, space rock, art rock, kraut, atmosfere oniriche e filosofiche.",
      "Lunghe suite e viaggi strumentali: prog rock, krautrock, space rock, motorik, jam psichedeliche che non finiscono mai.",
      "Psichedelia lisergica e spiritualità: raga rock, folk psichedelico, drone acustico, esotismo, mantra elettrici.",
      "Musica-ambiente da attraversare: fourth world, ambient concettuale, minimalismo ipnotico, new age d'autore, field recording.",
    ],
  },
  {
    key: "notturno",
    label: "Ore piccole",
    gloss: "Quando la città dorme e tu no.",
    bgClass: "bg-atmo-notturno",
    prompts: [
      "Colonna sonora delle ore piccole: musica notturna, ovattata, cittadina. Trip-hop, dub, deep house lenta, jazz noir, downtempo, ambient techno.",
      "Trip-hop e downtempo da centro città di notte: beat rallentati, bassi profondi, voci ovattate, campionamenti fumosi.",
      "Il battito lento del clubbing a fine nottata: deep house, dub techno, microhouse, ambient techno, minimal caldo.",
      "Notturno di fiati e riverberi: jazz noir, dub in levare, spiritual jazz notturno, soundtrack poliziesche, cool jazz da locale.",
    ],
  },
  {
    key: "concentrato",
    label: "Testa bassa",
    gloss: "Suono che lavora con te.",
    bgClass: "bg-atmo-concentrato",
    prompts: [
      "Musica strumentale e ipnotica per concentrarsi, senza voci invadenti. Ambient, post-rock, minimalismo, classica contemporanea, minimal techno, lo-fi beats.",
      "Strumentale con crescendo lenti: post-rock, math rock morbido, chitarre a delay, build-up cinematografici.",
      "Pattern ripetuti che tengono il focus: minimalismo, phase music, classica contemporanea, pianoforte preparato, systems music.",
      "Ritmo costante e ipnotico per lavorare: minimal techno, dub techno, lo-fi beats strumentali, IDM tranquilla, ambient ritmica.",
    ],
  },
];

// Compat: `prompt` singolare = prima variante.
for (const a of ATMOSPHERES) a.prompt = a.prompts[0];

/** Atmosfera per chiave, o null. */
export function getAtmosphere(key) {
  return ATMOSPHERES.find((a) => a.key === key) || null;
}

/** Pesca una variante di prompt a caso per l'atmosfera indicata (stringa vuota se la chiave non esiste). */
export function pickAtmospherePrompt(key) {
  const a = getAtmosphere(key);
  if (!a) return "";
  const list = a.prompts && a.prompts.length ? a.prompts : [a.prompt];
  return list[Math.floor(Math.random() * list.length)];
}

function mescola(lista, rand = Math.random) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/**
 * Le quattro atmosfere più adatte a ogni fascia dell'ora LOCALE, la prima è
 * quella col badge "per quest'ora". `da` incluso, `a` escluso; le fasce che
 * scavalcano la mezzanotte hanno `da > a`. Coprono tutte le 24 ore senza
 * sovrapporsi (lo controlla `npm run test:atmosfere`).
 *
 * "Pioggia sul vetro" non è MAI la prima, di proposito: la malinconia non è
 * un'ora del giorno, e il segnale giusto per lei sarebbe il meteo, non
 * l'orologio. Compare fra le quattro di sera e di notte, senza badge.
 */
export const FASCE_ORARIE = [
  { da: 6, a: 10, chiavi: ["buonumore", "rilassante", "concentrato", "carica"] },
  { da: 10, a: 14, chiavi: ["concentrato", "buonumore", "carica", "rilassante"] },
  { da: 14, a: 18, chiavi: ["carica", "concentrato", "buonumore", "introspettivo"] },
  { da: 18, a: 21, chiavi: ["rilassante", "romantico", "buonumore", "malinconico"] },
  { da: 21, a: 23, chiavi: ["romantico", "rilassante", "malinconico", "introspettivo"] },
  { da: 23, a: 1, chiavi: ["introspettivo", "notturno", "malinconico", "romantico"] },
  { da: 1, a: 6, chiavi: ["notturno", "malinconico", "introspettivo", "rilassante"] },
];

/** La fascia che contiene l'ora `h` (0-23). */
export function fasciaPerOra(h) {
  return FASCE_ORARIE.find((f) =>
    f.da < f.a ? h >= f.da && h < f.a : h >= f.da || h < f.a
  );
}

/**
 * Le 8 atmosfere ordinate per l'ora di `data`, TUTTE presenti:
 *   - `consigliata`: la chiave col badge;
 *   - `inVista`: le quattro da mostrare subito, la consigliata per prima e
 *     le altre tre mescolate fra loro;
 *   - `altre`: le quattro dietro "Altre atmosfere", mescolate.
 * Il mescolamento resta (era stato chiesto: "ogni tanto cambino ordine"), ma
 * dentro i due gruppi, non fra di loro: chi apre Scopri alle undici di sera
 * deve trovare Luci soffuse in vista, non un'atmosfera pescata a caso.
 *
 * Chi la chiama lo faccia DOPO il montaggio, mai durante il render: l'HTML
 * di /scopri è generato al build, che non sa che ore sono per l'utente né
 * può ripetere lo stesso ordine casuale. Calcolata in render, dava un
 * errore di idratazione a ogni caricamento (React #418/#425, poi #423: la
 * pagina d'atterraggio ridisegnata da zero). Vedi ScopriApp.
 */
export function atmosferePerOra(data = new Date(), rand = Math.random) {
  const fascia = fasciaPerOra(data.getHours());
  const perChiave = (k) => ATMOSPHERES.find((a) => a.key === k);
  const [prima, ...seguenti] = fascia.chiavi;
  const inVista = [perChiave(prima), ...mescola(seguenti.map(perChiave), rand)];
  const altre = mescola(
    ATMOSPHERES.filter((a) => !fascia.chiavi.includes(a.key)),
    rand
  );
  return { consigliata: prima, inVista, altre };
}

/** Pick casuale "Fidati della puntina" — striscia in cima a /scopri. */
export const SURPRISE_PROMPT =
  "Sorprendimi con un genere o un'epoca inaspettata, lontana dal mainstream. Qualcosa di eclettico, imprevedibile, fuori dagli schemi soliti. Un disco che difficilmente avrei scoperto da solo.";
