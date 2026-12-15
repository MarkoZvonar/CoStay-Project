import express from "express";
import multer from "multer";
import { requireRegistered } from "../middleware/requireRegistered.js";
import * as profil from "../controllers/profileController.js";

const router = express.Router();

// Postavke za učitavanje profilne slike
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // maksimalno 5 MB
  },
  fileFilter(req, file, cb) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return cb(new Error("Dozvoljene su samo JPG, PNG i WEBP slike."));
    }

    cb(null, true);
  },
});

// Prikaz korisničkog profila
router.get("/", requireRegistered, profil.prikaziProfil);

// Prikaz svih primljenih recenzija
router.get("/reviews", requireRegistered, profil.prikaziRecenzije);

// Dohvat svih dostupnih tagova
router.get("/tags", requireRegistered, profil.popisTagova);

// Dodavanje taga na profil
router.post("/tags", requireRegistered, profil.dodajTag);

// Brisanje taga s profila
router.delete("/tags/:id", requireRegistered, profil.obrisiTag);

// Prikaz stranice za uređivanje profila
router.get("/edit", requireRegistered, profil.prikaziUredivanje);

// Spremanje izmjena profila
router.post("/edit", requireRegistered, upload.single("profilnaSlika"), profil.spremiProfil);

//Prihvacanje ili odbijanje pristiglog zahtjeva
router.patch("/zahtjevi/:id", requireRegistered, profil.obradiPristigliZahtjev);

export default router;