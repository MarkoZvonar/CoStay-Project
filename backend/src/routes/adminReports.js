import express from "express";
import { createUserClient } from "../config/supabase.js";
import { notice } from "../utils/notice.js";

const table = "PRIJAVA_NEPRIMJERENOG_SADRZAJA";
const open = ["zaprimljena", "u_obradi"];
const decisions = ["prihvacena", "odbijena"];
const pageSize = 10;

// Dohvaćamo samo sadržaj prijava na prikazanoj stranici, uz ovlasti administratora.
async function previews(db, rows, type, source, key, fields, relations) {
  const targets = rows.filter(row => row.tip_prijave === type);
  const id = row => type === "korisnicki_profil"
    ? row.id_prijavljenog_korisnika ?? row.id_prijavljenog_sadrzaja
    : row.id_prijavljenog_sadrzaja;
  const ids = targets.map(id).filter(Boolean);
  if (!ids.length) return;
  const load = columns => db.from(source).select(key + "," + columns).in(key, ids);
  let { data, error } = await load(fields + "," + relations);
  // Ako povezana tablica nije dostupna, zadrži barem osnovni sadržaj.
  if (error) ({ data, error } = await load(fields));
  if (error) return;
  const byId = new Map(data.map(item => [item[key], item]));
  for (const row of targets) row.content = byId.get(id(row));
}

function webUrl(value) {
  try {
    const url = new URL(value);
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    return null;
  }
}

export default function reports(sections) {
  const router = express.Router();
  const section = sections.find(item => item.path === "prijave");
  router.get("/", async (req, res) => {
    const history = req.query.view === "obradene";
    const page = Number(req.query.page ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) {
      return notice(res, 400, "Neispravan broj stranice.");
    }
    const db = createUserClient(req.session.accessToken);
    const start = (page - 1) * pageSize;
    const query = db.from(table)
      .select("id_prijava,tip_prijave,id_prijavljenog_sadrzaja,id_prijavljenog_korisnika,razlog,opis,vrijeme_stvaranja_prijave,status_prijave,poduzeta_mjera");
    // Obrazac ne šalje status. Baza ga može ostaviti praznim.
    if (history) query.in("status_prijave", [...decisions, "rijesena"]);
    else query.or(`status_prijave.in.(${open.join(",")}),status_prijave.is.null`);
    const { data, error } = await query
      .order("vrijeme_stvaranja_prijave", { ascending: false }).order("id_prijava")
      .range(start, start + pageSize);
    if (error) return notice(res, 502, "Nije moguće učitati prijave.");
    const rows = data.slice(0, pageSize);
    await Promise.all([
      previews(db, rows, "objava", "OBJAVA", "id_objava",
        "opis,check_in,check_out,rok_prijave,ukupna_cijena,ukupni_kapacitet,preostalih_mjesta,booking_url,status_objave",
        "lokacija:LOKACIJA(ime_lokacije,ime_drzave),autor:KORISNIK!id_autor(ime,prezime),slike:OBJAVA_SLIKA(url_slika),oznake:OBJAVA_TAG(TAG(ime_tag))"),
      previews(db, rows, "poruka", "PORUKA", "id_poruka", "poruka,vrijeme_slanja",
        "posiljatelj:KORISNIK(ime,prezime)"),
      previews(db, rows, "korisnicki_profil", "KORISNIK", "id_korisnik",
        "ime,prezime,opis,profilna_slika_url,mjesto_stanovanja",
        "oznake:KORISNIK_TAGOVI(TAG(ime_tag))"),
    ]);
    res.render("admin", { sections, section, rows, history, page, webUrl, hasNext: data.length > pageSize });
  });

  router.patch("/:id", async (req, res) => {
    const { decision, status, reason } = req.body ?? {};
    if (!req.is("application/json") || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(req.params.id)
        || !decisions.includes(decision) || (status !== null && !open.includes(status))
        || typeof reason !== "string" || !reason.trim() || reason.length > 1000) {
      return res.status(400).json({ message: "Provjeri odluku i unesi obrazloženje do 1000 znakova." });
    }
    const update = createUserClient(req.session.accessToken).from(table)
      .update({ status_prijave: decision, poduzeta_mjera: reason.trim() })
      .eq("id_prijava", req.params.id);
    if (status === null) update.is("status_prijave", null);
    else update.eq("status_prijave", status);
    const { data, error } = await update.select("id_prijava");
    if (error) return res.status(502).json({ message: "Spremanje odluke nije potvrđeno." });
    if (!data?.length) return res.status(409).json({ message: "Prijava je promijenjena ili nedostupna. Osvježi popis." });
    res.sendStatus(204);
  });
  return router;
}
