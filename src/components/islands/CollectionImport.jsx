import { useMemo, useState } from "react";
import { DB_FIELDS, buildRow, bulkInsert } from "../../lib/collection";

const IGNORE = "__ignore__";

function norm(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]/g, "");
}

const SYNONYMS = {
  title: ["titolo", "title", "album", "nome", "titoloalbum"],
  artist: ["artista", "artist", "autore", "band", "interprete", "gruppo"],
  original_year: ["anno", "year", "annouscita", "annoalbum", "originalyear", "released", "releaseyear"],
  edition_year: ["annoedizione", "editionyear", "annostampa", "pressingyear", "annoristampa"],
  edition_desc: ["edizione", "edition", "versione", "version", "noteedizione"],
  format: ["formato", "format", "supporto", "media", "tipo", "tipodisco"],
  label: ["etichetta", "label", "casadiscografica", "publisher"],
  catalog_number: ["catalogo", "numerocatalogo", "catalog", "catno", "catalognumber", "matrice"],
  country: ["paese", "country", "nazione", "paesestampa", "paesedistampa"],
  media_condition: ["condizionedisco", "condizionemedia", "mediacondition", "condizione", "condizioni", "statodisco", "vinylcondition"],
  sleeve_condition: ["condizionecopertina", "sleevecondition", "statocopertina", "covercondition", "condizionebusta"],
  is_sealed: ["sigillato", "sealed", "nuovo", "new", "incelophanato"],
  cover_url: ["copertina", "cover", "immagine", "image", "coverurl", "artwork", "coverimage"],
  notes: ["note", "notes", "commenti", "annotazioni", "commento"],
  added_at: ["dataaggiunta", "added", "dateadded", "dataacquisto", "purchasedate", "acquistato"],
};

function autoMap(headers) {
  const normed = headers.map((h) => ({ raw: h, n: norm(h) }));
  const mapping = {};
  for (const field of DB_FIELDS) {
    const syns = SYNONYMS[field.key] || [field.key];
    let hit = normed.find((h) => syns.includes(h.n));
    if (!hit) hit = normed.find((h) => syns.some((s) => h.n.includes(s) || s.includes(h.n)));
    if (hit) mapping[field.key] = hit.raw;
  }
  return mapping;
}

export default function CollectionImport({ onClose, onImported }) {
  const [phase, setPhase] = useState("select"); // select | mapping | importing | done
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState([]);
  const [rows, setRows] = useState([]); // array di oggetti { colonna: valore }
  const [mapping, setMapping] = useState({});
  const [error, setError] = useState("");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [report, setReport] = useState(null);

  async function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setFileName(file.name);
    setPhase("parsing");
    try {
      const XLSX = await import("xlsx"); // caricato solo ora (~1MB)
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array", cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, blankrows: false, defval: "" });
      if (!matrix.length) throw new Error("Il file sembra vuoto.");
      const hdr = matrix[0].map((h, i) => (String(h).trim() || `Colonna ${i + 1}`));
      const objs = matrix.slice(1).map((arr) => {
        const o = {};
        hdr.forEach((h, i) => (o[h] = arr[i] ?? ""));
        return o;
      });
      setHeaders(hdr);
      setRows(objs);
      setMapping(autoMap(hdr));
      setPhase("mapping");
    } catch (err) {
      setError(err.message || "Impossibile leggere il file.");
      setPhase("select");
    }
  }

  const preview = useMemo(() => {
    if (phase !== "mapping") return [];
    return rows.slice(0, 8).map((r) => buildRow(r, mapping));
  }, [phase, rows, mapping]);

  const mappedFields = DB_FIELDS.filter((f) => mapping[f.key]);
  const titleMapped = Boolean(mapping.title);
  const artistMapped = Boolean(mapping.artist);

  async function runImport() {
    setPhase("importing");
    setProgress({ done: 0, total: rows.length });

    const valid = [];
    const skipped = [];
    rows.forEach((raw, i) => {
      const { row, errors } = buildRow(raw, mapping);
      if (errors.length) skipped.push({ line: i + 2, reason: errors.join("; ") });
      else valid.push(row);
    });

    let inserted = 0;
    let failed = [];
    try {
      const res = await bulkInsert(valid, {
        batchSize: 500,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      inserted = res.inserted;
      failed = res.failed.map((f) => ({ line: "—", reason: f.message }));
    } catch (err) {
      failed = [{ line: "—", reason: err.message || "Errore di inserimento" }];
    }

    setReport({
      total: rows.length,
      inserted,
      skipped,
      failed,
    });
    setPhase("done");
    if (inserted > 0) onImported?.();
  }

  const box = "glass w-full sm:max-w-2xl sm:rounded-2xl rounded-t-2xl flex flex-col max-h-[92vh]";
  const sel = "bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-base focus:outline-none focus:border-accent";

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm px-0 sm:px-4" onClick={onClose}>
      <div className={box} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-white/10">
          <h2 className="font-bold">Importa da Excel / CSV</h2>
          <button onClick={onClose} aria-label="Chiudi" className="p-2 text-zinc-400 hover:text-zinc-100">
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {/* STEP 1 — scelta file */}
          {(phase === "select" || phase === "parsing") && (
            <div className="text-center py-8">
              <label className="inline-flex flex-col items-center gap-3 cursor-pointer">
                <span className="w-16 h-16 rounded-2xl bg-accent/10 border border-accent/25 flex items-center justify-center text-accent text-2xl">
                  <i className={`fa-solid ${phase === "parsing" ? "fa-circle-notch fa-spin" : "fa-file-arrow-up"}`}></i>
                </span>
                <span className="text-sm font-semibold">
                  {phase === "parsing" ? "Lettura del file…" : "Scegli un file .xlsx o .csv"}
                </span>
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={onFile} disabled={phase === "parsing"} />
              </label>
              <p className="text-xs text-zinc-500 mt-4 max-w-sm mx-auto">
                La prima riga del file deve contenere i nomi delle colonne. Al passo successivo
                colleghi ogni colonna al campo giusto della collezione.
              </p>
              {error && <p className="text-sm text-red-400 mt-4">{error}</p>}
            </div>
          )}

          {/* STEP 2 — mappatura */}
          {phase === "mapping" && (
            <>
              <p className="text-sm text-zinc-400 mb-4">
                <i className="fa-solid fa-file-lines text-accent mr-1.5"></i>
                <span className="font-semibold text-zinc-200">{fileName}</span> — {rows.length} righe,{" "}
                {headers.length} colonne. Associa le colonne del file ai campi della collezione:
              </p>

              <div className="grid sm:grid-cols-2 gap-x-4 gap-y-2.5 mb-5">
                {DB_FIELDS.map((f) => (
                  <label key={f.key} className="flex items-center justify-between gap-2 text-sm">
                    <span className={f.required ? "font-semibold" : "text-zinc-300"}>
                      {f.label}{f.required && <span className="text-accent"> *</span>}
                    </span>
                    <select
                      className={sel}
                      value={mapping[f.key] || IGNORE}
                      onChange={(e) =>
                        setMapping((m) => {
                          const next = { ...m };
                          if (e.target.value === IGNORE) delete next[f.key];
                          else next[f.key] = e.target.value;
                          return next;
                        })
                      }
                    >
                      <option value={IGNORE}>(ignora)</option>
                      {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </label>
                ))}
              </div>

              {(!titleMapped || !artistMapped) && (
                <p className="text-sm text-amber-400 mb-3">
                  <i className="fa-solid fa-triangle-exclamation mr-1.5"></i>
                  Devi mappare almeno <b>Titolo</b> e <b>Artista</b>: le righe senza questi valori verranno scartate.
                </p>
              )}

              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">Anteprima (prime righe)</p>
              <div className="overflow-x-auto border border-white/10 rounded-lg mb-2">
                <table className="text-xs whitespace-nowrap">
                  <thead className="bg-white/5">
                    <tr>{mappedFields.map((f) => <th key={f.key} className="text-left font-semibold px-2.5 py-1.5">{f.label}</th>)}</tr>
                  </thead>
                  <tbody>
                    {preview.map((p, i) => (
                      <tr key={i} className={`border-t border-white/5 ${p.errors.length ? "bg-red-500/10" : ""}`}>
                        {mappedFields.map((f) => (
                          <td key={f.key} className="px-2.5 py-1.5 text-zinc-300">
                            {p.row[f.key] === null || p.row[f.key] === undefined
                              ? <span className="text-zinc-600">—</span>
                              : String(p.row[f.key])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-zinc-500">Le righe evidenziate in rosso verranno scartate (dati obbligatori mancanti).</p>
            </>
          )}

          {/* STEP 3 — import in corso */}
          {phase === "importing" && (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold mb-4">Inserimento in corso…</p>
              <div className="h-2 bg-white/5 rounded-full overflow-hidden max-w-sm mx-auto">
                <div className="h-full bg-accent transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
              </div>
              <p className="text-xs text-zinc-500 mt-2 font-mono">{progress.done} / {progress.total}</p>
            </div>
          )}

          {/* STEP 4 — report */}
          {phase === "done" && report && (
            <div className="py-4">
              <div className="grid grid-cols-3 gap-3 mb-5 text-center">
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-3">
                  <p className="text-2xl font-extrabold text-emerald-400">{report.inserted}</p>
                  <p className="text-[11px] uppercase tracking-wider text-zinc-400">importate</p>
                </div>
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 p-3">
                  <p className="text-2xl font-extrabold text-amber-400">{report.skipped.length}</p>
                  <p className="text-[11px] uppercase tracking-wider text-zinc-400">scartate</p>
                </div>
                <div className="rounded-xl border border-red-500/25 bg-red-500/8 p-3">
                  <p className="text-2xl font-extrabold text-red-400">{report.failed.length}</p>
                  <p className="text-[11px] uppercase tracking-wider text-zinc-400">fallite</p>
                </div>
              </div>

              {(report.skipped.length > 0 || report.failed.length > 0) && (
                <div className="max-h-52 overflow-y-auto border border-white/10 rounded-lg text-xs divide-y divide-white/5">
                  {report.skipped.map((s, i) => (
                    <div key={`s${i}`} className="px-3 py-1.5 flex gap-3">
                      <span className="font-mono text-zinc-500 shrink-0">riga {s.line}</span>
                      <span className="text-amber-300">{s.reason}</span>
                    </div>
                  ))}
                  {report.failed.map((s, i) => (
                    <div key={`f${i}`} className="px-3 py-1.5 flex gap-3">
                      <span className="font-mono text-zinc-500 shrink-0">riga {s.line}</span>
                      <span className="text-red-300">{s.reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-white/10 flex justify-end gap-2">
          {phase === "mapping" && (
            <>
              <button onClick={() => setPhase("select")} className="px-4 py-2.5 rounded-lg text-sm text-zinc-400 hover:text-zinc-100">Indietro</button>
              <button
                onClick={runImport}
                disabled={!titleMapped || !artistMapped}
                className="bg-accent hover:bg-accent-hover text-ink font-semibold text-sm px-5 py-2.5 rounded-lg transition disabled:opacity-40"
              >
                Importa {rows.length} righe
              </button>
            </>
          )}
          {phase === "done" && (
            <button onClick={onClose} className="bg-accent hover:bg-accent-hover text-ink font-semibold text-sm px-5 py-2.5 rounded-lg transition">
              Chiudi
            </button>
          )}
          {(phase === "select" || phase === "parsing") && (
            <button onClick={onClose} className="px-4 py-2.5 rounded-lg text-sm text-zinc-400 hover:text-zinc-100">Annulla</button>
          )}
        </div>
      </div>
    </div>
  );
}
