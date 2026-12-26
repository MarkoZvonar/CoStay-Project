import express from "express";
import { requireRegistered } from "../middleware/requireRegistered.js";
import { requireAdmin } from "../middleware/requireAdmin.js";

const router = express.Router();
router.use(requireRegistered, requireAdmin);

const sections = [
  { path: "korisnici", label: "Korisnici", description: "Pregled i pretraživanje korisničkih računa." },
  { path: "prijave", label: "Prijave", description: "Pregled prijavljenih objava, poruka i korisničkih profila." },
  { path: "statistika", label: "Statistika", description: "Pregled podataka o putovanjima, lokacijama i interesima." },
];

router.get("/", (req, res) => res.redirect("/admin/korisnici"));
for (const section of sections) {
  router.get("/" + section.path, (req, res) => {
    res.render("admin", { sections, section });
  });
}

export default router;
