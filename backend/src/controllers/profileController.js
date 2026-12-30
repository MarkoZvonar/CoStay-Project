import { createUserClient } from "../config/supabase.js";
import { notice } from "../utils/notice.js";
import * as servis from "../services/profileService.js";
import * as postServis from "../services/postService.js";

//Kreiranje Supabase klijenta za prijavljenog korisnika
function klijent(req) {
  return createUserClient(req.session.accessToken);
}

//Prikaz korisničkog profila
export async function prikaziProfil(req, res) {
  if (!req.session.accessToken) {
    return notice(res, 401, "Odjavi se pa se ponovno prijavi.", "/logout");
  }

  const profil = await servis.dohvatiProfil(
    klijent(req),
    req.korisnik.id_korisnik,
  );

  if (!profil) {
    return notice(res, 404, "Profil nije pronađen.");
  }

  return res.render("profile", profil);
}

export async function prikaziTudiProfil(req, res) {
  const idKorisnik = req.params.id;

  //provjera ispravnosti identifikatora
  if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(idKorisnik)) {
    return res.status(400).json({
      error: "Neispravan identifikator korisnika."
    });
  }

  try {
    const profil = await servis.dohvatiTudiProfil(klijent(req), idKorisnik);
    if(!profil) {
      return res.status(404).json({
        error: "Profil korisnika nije dostupan."
      });
    }

    return res.json(profil);
  } catch (error) {
    console.error("Greška pri dohvaćanju profila: ", error);
    return res.status(500).json({
      error: "Dohvat profila nije uspio."
    });
  }
}

export async function prikaziTroskove(req, res) {
  res.set("Cache-Control", "no-store");
  try {
    const podaci = await servis.dohvatiTroskove(klijent(req), req.korisnik.id_korisnik);
    return res.json(podaci);
  } catch (error) {
    console.error("Dohvat troškova:", error.code);
    return res.status(503).json({ error: "Troškovi trenutačno nisu dostupni." });
  }
}

export async function platiTrosak(req, res) {
  res.set("Cache-Control", "no-store");
  if (!req.is("application/json")) {
    return res.status(415).json({ error: "Očekuje se JSON zahtjev." });
  }
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(req.params.id)) {
    return res.status(400).json({ error: "Nevaljan trošak." });
  }
  try {
    const uspjeh = await servis.simulirajPlacanje(klijent(req), req.params.id);
    if (!uspjeh) {
      return res.status(409).json({ error: "Trošak je već podmiren ili više nije dostupan." });
    }
    return res.json({ uspjeh });
  } catch (error) {
    console.error("Simulacija plaćanja:", error.code);
    return res.status(503).json({ error: "Plaćanje nije potvrđeno. Osvježi prikaz i pokušaj ponovno." });
  }
}

//Prikaz svih recenzija koje je korisnik primio
export async function prikaziRecenzije(req, res) {
  const podaci = await servis.dohvatiRecenzije(
    klijent(req),
    req.korisnik.id_korisnik,
  );
  return res.render("reviews", podaci);
}

export async function prikaziZavrsenaPutovanja(req, res) {
  try {
    const putovanja = await servis.dohvatiZavrsenaPutovanja(klijent(req), req.korisnik.id_korisnik);
    return res.render("completed-trips", { putovanja });
  } catch (error) {
    console.error("Greška pri dohvaćanju završenih putovanja: ", error);
    return notice(res, 500, "Dohvat završenih putovanja nije uspio.");
  }
}

export async function prikaziSuputnike(req, res) {
  const idObjava = req.params.idObjava;
  const idKorisnik = req.korisnik.id_korisnik;

  if(!UUID.test(idObjava)) {
    return res.status(400).json({error: "Neispravan identifikator objave."});
  }

  try {
    const suputnici = await servis.dohvatiSuputnike(
      klijent(req),
      idKorisnik,
      idObjava
    );

    if(!suputnici) {
      return res.status(404).json({error: "Putovanje nije dostupno za ocjenjivanje."});
    }
    return res.json({ suputnici });
  } catch (error) {
    console.error("Greška pri dohvaćanju suputnika: ", error);
    return res.status(500).json({error: "Dohvat suputnika nije uspio."});
  }
}

//Spremanje recenzije suputnika
export async function spremiRecenziju(req, res) {
  const idObjava = req.params.idObjava;
  const idAutor = req.korisnik.id_korisnik;
  const {idPrimatelj, ocjena, komentar} = req.body ?? {};

  if(!UUID.test(idObjava) || typeof idPrimatelj !== "string" || !UUID.test(idPrimatelj)) {
    return res.status(400).json({ error: "Neispravan identifikator objave ili korisnika."});
  }
  if(idAutor === idPrimatelj) {
    return res.status(400).json({ error: "Ne možeš ocijeniti samoga sebe."});
  }
  if(!Number.isInteger(ocjena) || ocjena < 1 || ocjena > 5) {
    return res.status(400).json({ error: "Ocjena mora biti cijeli broj od 1 do 5."});
  }
  if(komentar != null && typeof komentar !== "string") {
    return res.status(400).json({ error: "Neispravan komentar."});
  }

  try {
    const rezultat = await servis.spremiRecenziju(
      klijent(req),
      idAutor,
      idObjava,
      idPrimatelj,
      ocjena,
      komentar?.trim()
    );

    if(!rezultat) {
      return res.status(403).json({ error: "Nije moguće ocijeniti ovog korisnika."});
    }
    if(rezultat.vecOcijenjen) {
      return res.status(409).json({ error: "Već si ocijenio ovog korisnika."});
    }
    return res.status(201).json({message: "Recenzija je uspješno spremljena."})
  } catch (error) {
    if(error.code === "23505"){
      return res.status(409).json({error: "Već si ocijenio ovog suputnika."});
    }
    console.error("Greška pri spremanju recenzije: ", error);
    return res.status(500).json({ error: "Spremanje recenzije nije uspjelo."});
  }
}

//Dohvat svih dostupnih tagova u JSON obliku
export async function popisTagova(req, res) {
  try {
    const tagovi = await servis.dohvatiTagove(klijent(req));

    return res.json({ tagovi });
  } catch (error) {
    console.error("Dohvat tagova nije uspio:", error.message);

    return res.status(500).json({
      error: "Failed to load available tags.",
    });
  }
}

//Dodavanje taga na profil
export async function dodajTag(req, res) {
  const tagId = req.body?.id_tag;

  if (typeof tagId !== "string" || !tagId.trim()) {
    return res.status(400).json({
      error: "Choose from available tags.",
    });
  }

  const tag = await servis.dodajTag(
    klijent(req),
    req.korisnik.id_korisnik,
    tagId,
  );

  if (!tag) {
    return res.status(404).json({
      error: "The selected tag is not available.",
    });
  }

  return res.status(201).json({ tag });
}

//Brisanje taga s profila
export async function obrisiTag(req, res) {
  await servis.obrisiTag(
    klijent(req),
    req.korisnik.id_korisnik,
    req.params.id,
  );

  return res.status(204).end();
}

//Prikaz stranice za uređivanje profila
export async function prikaziUredivanje(req, res) {
  const profil = await servis.osnovniPodaci(
    klijent(req),
    req.korisnik.id_korisnik,
  );

  if (!profil) {
    return notice(res, 404, "Profil nije pronađen.");
  }

  return res.render("edit-profile", profil);
}

//Spremanje izmjena korisničkog profila
export async function spremiProfil(req, res, next) {
  const podaci = servis.pripremiPodatke(req.body ?? {});

  if (!podaci) {
    return notice(res, 400, "Unesi ime, prezime i mjesto stanovanja.", "/profile/edit");
  }

  const ukloniSliku = req.body.ukloniSliku === "true";
  const zapis = await servis.azurirajProfil(
    klijent(req),
    req.korisnik.id_korisnik,
    podaci,
    req.file,
    ukloniSliku,
  );

  if (!zapis) {
    return notice(res, 403, "Promjene profila nisu spremljene.", "/profile/edit");
  }

  //Ažuriranje podataka koje druge stranice čitaju iz sesije
  Object.assign(req.session, podaci);

  req.session.save((error) => {
    if (error) return next(error);

    return res.redirect(303, "/profile");
  });
}

//Prihvacanje ili odbijanje pristiglog zahtjeva
export async function obradiPristigliZahtjev(req, res) {
  const idZahtjev = req.params.id;
  const noviStatus = req.body?.status;

  //jesu li poslani potrebni podaci?
  if(!idZahtjev || !noviStatus){
    return res.status(400).json({
      uspjeh:false,
      poruka: "Nedostaju podaci za obradu zahtjeva."
    });
  }

  //pozivanje servisa za obradu zahtjeva
  const rezultat = await servis.obradiPristigliZahtjev(
    klijent(req),
    req.korisnik.id_korisnik,
    idZahtjev,
    noviStatus
  );

  //Neuspjesni zahtjev
  if(!rezultat.uspjeh){
    return res.status(rezultat.status).json({
      uspjeh: false,
      poruka: rezultat.poruka
    });
  }

  //vracanje azuriranih podataka frontendu
  return res.status(200).json({
    uspjeh: true,
    zahtjev: rezultat.zahtjev,
    preostalihMjesta: rezultat.preostalihMjesta,
    poruka: rezultat.poruka
  });
}

// ---------------- Odluka o putovanju ----------------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Podaci za sučelje odluke (broj sudionika, cijena po osobi)
export async function prikaziPregledOdluke(req, res) {
  res.set("Cache-Control", "no-store");

  if (!UUID.test(req.params.idObjava)) {
    return res.status(400).json({ uspjeh: false, poruka: "Neispravna objava." });
  }

  const rezultat = await servis.dohvatiPregledOdluke(
    klijent(req),
    req.korisnik.id_korisnik,
    req.params.idObjava,
  );

  if (!rezultat.uspjeh) {
    return res.status(rezultat.status).json({ uspjeh: false, poruka: rezultat.poruka });
  }

  return res.json({ uspjeh: true, ...rezultat.pregled });
}

// Nastavak putovanja (s manjom grupom) ili otkazivanje
export async function donesiOdlukuOPutovanju(req, res) {
  if (!UUID.test(req.params.idObjava)) {
    return res.status(400).json({ uspjeh: false, poruka: "Neispravna objava." });
  }

  const rezultat = await servis.donesiOdlukuOPutovanju(
    klijent(req),
    req.params.idObjava,
    req.body?.odluka,
  );

  if (!rezultat.uspjeh) {
    return res.status(rezultat.status).json({ uspjeh: false, poruka: rezultat.poruka });
  }

  return res.json({ uspjeh: true, status: rezultat.status, poruka: rezultat.poruka });
}

export async function prikaziUredivanjeObjave(req, res) {
  const idObjava = req.params.idObjava;
  const podaci = await postServis.dohvatiObjavuZaUredivanje(
    klijent(req),
    req.korisnik.id_korisnik,
    idObjava
  );

  if(!podaci) {
    return res.status(400).send("Objava nije pronađena ili nemate pravo uređivanja.");
  }

  return res.render("edit-post", podaci);
}

export async function spremiIzmjeneObjave(req, res) {
  const idObjava = req.params.idObjava;
  const idKorisnik = req.korisnik.id_korisnik;
  const forma = req.body;
  const noveSlike = req.files ?? [];

  //povezivanje srvisa za azuriranje objave
  const rezultat = await postServis.azurirajObjavu(
    klijent(req),
    idKorisnik,
    idObjava,
    forma, 
    noveSlike
  );

  //neuspjesno spremanje
  if(!rezultat.uspjeh){
    return res.status(rezultat.status).json({
      uspjeh: false,
      poruka: rezultat.poruka
    });
  }
  return res.status(200).json({
    uspjeh: true,
    poruka: "Izmjene objave uspješno su spremljene"
  });
}