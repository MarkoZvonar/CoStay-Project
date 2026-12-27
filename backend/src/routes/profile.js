import express from "express";
import multer from "multer";
import { requireRegistered } from "../middleware/requireRegistered.js";
import * as profil from "../controllers/profileController.js";

const router = express.Router();

// Konfiguracija učitavanja fotografija
function kreirajUpload(maksimalnaVelicinaMB) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maksimalnaVelicinaMB * 1024 * 1024,
    },
    fileFilter(req, file, cb) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
        return cb(new Error("Dozvoljene su samo JPG, PNG i WEBP slike."));
      }

      cb(null, true);
    },
  });
}

// Ograničenja prema postavkama Supabase Storagea
const upload = kreirajUpload(3);
const uploadObjave = kreirajUpload(4);

// Prikaz korisničkog profila
router.get("/", requireRegistered, profil.prikaziProfil);

//Dohvat podataka tudeg profila
router.get("/korisnik/:id", requireRegistered, profil.prikaziTudiProfil);

router.get("/troskovi", requireRegistered, profil.prikaziTroskove);
router.post("/troskovi/:id/plati", requireRegistered, profil.platiTrosak);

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

//Prikaz stranice za uređivanje vlastite objave
router.get("/edit/:idObjava", requireRegistered, profil.prikaziUredivanjeObjave);

//Spremanje izmjena vlastite objave
router.post("/edit/:idObjava", requireRegistered, uploadObjave.array("slikeSmjestaja", 10), profil.spremiIzmjeneObjave);
export default router;