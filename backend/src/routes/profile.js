import express from "express";
import { requireRegistered } from "../middleware/requireRegistered.js";
import { kreirajUpload, primiSlikeObjave } from "../middleware/uploadSlika.js";
import * as profil from "../controllers/profileController.js";

const router = express.Router();

// Ograničenje profilne slike prema postavkama Supabase Storagea
const upload = kreirajUpload(3);

// Prikaz korisničkog profila
router.get("/", requireRegistered, profil.prikaziProfil);

//Dohvat podataka tudeg profila
router.get("/korisnik/:id", requireRegistered, profil.prikaziTudiProfil);

router.get("/troskovi", requireRegistered, profil.prikaziTroskove);
router.post("/troskovi/:id/plati", requireRegistered, profil.platiTrosak);

// Prikaz svih primljenih recenzija
router.get("/reviews", requireRegistered, profil.prikaziRecenzije);

//Prikaz završenih putovanja korisnika
router.get("/completed-trips", requireRegistered, profil.prikaziZavrsenaPutovanja);

//Dohvat suputnika zavrsenog putovanja
router.get("/completed-trips/:idObjava/participants", requireRegistered, profil.prikaziSuputnike);

//Dodavanje recenzije suputnika
router.post("/completed-trips/:idObjava/reviews", requireRegistered, profil.spremiRecenziju);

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

// Odluka autora o putovanju: pregled i provođenje (nastavak ili otkazivanje)
router.get("/objave/:idObjava/odluka", requireRegistered, profil.prikaziPregledOdluke);
router.post("/objave/:idObjava/odluka", requireRegistered, profil.donesiOdlukuOPutovanju);

//Prikaz stranice za uređivanje vlastite objave
router.get("/edit/:idObjava", requireRegistered, profil.prikaziUredivanjeObjave);

//Spremanje izmjena vlastite objave
router.post("/edit/:idObjava", requireRegistered, primiSlikeObjave,profil.spremiIzmjeneObjave);
export default router;