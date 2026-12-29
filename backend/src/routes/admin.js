import express from "express";
import { requireRegistered } from "../middleware/requireRegistered.js";
import { requireAdmin } from "../middleware/requireAdmin.js";
import { createUserClient } from "../config/supabase.js";
import { notice } from "../utils/notice.js";
import reports from "./adminReports.js";

const router = express.Router();
router.use(requireRegistered, requireAdmin);

const sections = [
  { path: "korisnici", label: "Korisnici", description: "Pregled i pretraživanje korisničkih računa." },
  { path: "prijave", label: "Prijave", description: "Pregled prijavljenih objava, poruka i korisničkih profila." },
  { path: "statistika", label: "Statistika", description: "Pregled podataka o putovanjima, lokacijama i interesima." },
];

router.get("/", (req, res) => res.redirect("/admin/korisnici"));
const pageSize = 20;
router.get("/korisnici", async (req, res) => {
  const search = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const page = Number(req.query.page ?? 1);
  const terms = search.split(/\s+/).filter(Boolean);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000 ||
      search.length > 100 || terms.length > 8 || /[%"*\\\x00-\x1f]/.test(search)) {
    return notice(res, 400, "Provjeri broj stranice ili pojam pretrage.");
  }

  let query = createUserClient(req.session.accessToken)
    .from("KORISNIK")
    .select("id_korisnik,ime,prezime,email,uloga,status_korisnickog_racuna");
  // Svaka riječ mora odgovarati barem jednom polju, neovisno o redoslijedu.
  for (const term of terms) {
    const pattern = '"*' + term.replaceAll("_", "\\\\_") + '*"';
    query = query.or(["ime", "prezime", "email"].map(key => key + ".ilike." + pattern).join(","));
  }
  const start = (page - 1) * pageSize;
  const { data, error } = await query.order("prezime").order("ime").order("id_korisnik")
    .range(start, start + pageSize);
  if (error) return notice(res, 502, "Nije moguće učitati korisnike. Pokušaj ponovno.");

  res.render("admin", {
    sections, section: sections.find(item => item.path === "korisnici"),
    adminId: req.korisnik.id_korisnik,
    users: data.slice(0, pageSize), search, page, hasNext: data.length > pageSize,
  });
});

const transitions = {
  aktivan: { suspendiraj: "suspendiran", obrisi: "neaktivan" },
  suspendiran: { aktiviraj: "aktivan", obrisi: "neaktivan" },
};

router.patch("/korisnici/:id", async (req, res) => {
  const id = req.params.id.toLowerCase();
  const { action, status } = req.body ?? {};
  if (!req.is("application/json") ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) ||
      typeof status !== "string" || typeof action !== "string" ||
      !Object.hasOwn(transitions, status) || !Object.hasOwn(transitions[status], action)) {
    return res.status(400).json({ message: "Nedopuštena promjena statusa." });
  }
  if (id === req.korisnik.id_korisnik.toLowerCase()) {
    return res.status(403).json({ message: "Ne možeš mijenjati vlastiti račun." });
  }

  // Provjera starog statusa i promjena izvršavaju se u istom upitu.
  const { data, error } = await createUserClient(req.session.accessToken)
    .from("KORISNIK")
    .update({ status_korisnickog_racuna: transitions[status][action] })
    .eq("id_korisnik", id)
    .eq("status_korisnickog_racuna", status)
    .select("id_korisnik");
  if (error) return res.status(502).json({ message: "Baza nije potvrdila promjenu statusa." });
  if (!data?.length) {
    return res.status(409).json({ message: "Račun je promijenjen ili nedostupan. Osvježi popis." });
  }
  return res.sendStatus(204);
});

router.use("/prijave", reports(sections));

for (const section of sections.filter(item => item.path === "statistika")) {
  router.get("/" + section.path, (req, res) => {
    res.render("admin", { sections, section });
  });
}

export default router;
