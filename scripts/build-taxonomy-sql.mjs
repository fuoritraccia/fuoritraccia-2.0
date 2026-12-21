// Genera supabase/seed/taxonomy.sql dalla tassonomia. Rieseguibile in sicurezza.
import { writeFileSync } from "node:fs";
import { MOODS, TAGS, FAMILIES, validate, aliasesOf } from "./taxonomy/taxonomy.mjs";

validate();
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const out = [];
out.push("-- GENERATO da scripts/build-taxonomy-sql.mjs — non modificare a mano.");
out.push("-- Rieseguibile: aggiorna mood, tag, alias e pesi senza toccare gli album.");
out.push("begin;");

out.push("insert into public.moods (key, label, gloss, sort_order) values");
out.push(MOODS.map((m) => `  (${q(m.key)}, ${q(m.label)}, ${q(m.gloss)}, ${m.sort_order})`).join(",\n"));
out.push("on conflict (key) do update set label = excluded.label, gloss = excluded.gloss, sort_order = excluded.sort_order;");

out.push("insert into public.tags (slug, label, kind) values");
out.push(TAGS.map((x) => `  (${q(x.slug)}, ${q(x.label)}, ${q(x.kind)})`).join(",\n"));
out.push("on conflict (slug) do update set label = excluded.label, kind = excluded.kind;");

const slugs = TAGS.map((x) => q(x.slug)).join(", ");
out.push(`delete from public.tag_moods where tag_id in (select id from public.tags where slug in (${slugs}));`);
const tm = TAGS.flatMap((x) => Object.entries(x.moods).map(([mk, w]) => `  (${q(x.slug)}, ${q(mk)}, ${w})`));
out.push("insert into public.tag_moods (tag_id, mood_key, weight)");
out.push("select t.id, v.mood_key, v.weight from (values");
out.push(tm.join(",\n"));
out.push(") as v(slug, mood_key, weight) join public.tags t on t.slug = v.slug;");

const al = TAGS.flatMap((x) => aliasesOf(x).map((a) => `  (${q(a)}, ${q(x.slug)})`));
out.push("insert into public.tag_aliases (alias, tag_id)");
out.push("select v.alias, t.id from (values");
out.push(al.join(",\n"));
out.push(") as v(alias, slug) join public.tags t on t.slug = v.slug");
out.push("on conflict (alias) do update set tag_id = excluded.tag_id;");

out.push("insert into public.genre_families (key, label, sort_order) values");
out.push(FAMILIES.map((f, i) => `  (${q(f.key)}, ${q(f.label)}, ${i})`).join(",\n"));
out.push("on conflict (key) do update set label = excluded.label, sort_order = excluded.sort_order;");
out.push("delete from public.tag_families;");
const tf = FAMILIES.flatMap((f) => f.tags.map((sl) => `  (${q(sl)}, ${q(f.key)})`));
out.push("insert into public.tag_families (tag_id, family_key)");
out.push("select t.id, v.family_key from (values");
out.push(tf.join(",\n"));
out.push(") as v(slug, family_key) join public.tags t on t.slug = v.slug;");

out.push("commit;");
writeFileSync(new URL("../supabase/seed/taxonomy.sql", import.meta.url), out.join("\n") + "\n");
writeFileSync(
  new URL("../src/data/genre-families.js", import.meta.url),
  "// GENERATO da scripts/build-taxonomy-sql.mjs — non modificare a mano.\n// Famiglie di generi mostrate nella schermata Esplora.\nexport const GENRE_FAMILIES = " +
    JSON.stringify(FAMILIES.map((f) => ({ key: f.key, label: f.label })), null, 2) + ";\n"
);
console.log(`moods: ${MOODS.length} · tag: ${TAGS.length} · pesi mood: ${tm.length} · alias: ${al.length} · famiglie: ${FAMILIES.length} (${tf.length} legami)`);
