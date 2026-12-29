import express from "express";
import { createUserClient } from "../config/supabase.js";
import { requireRegistered } from "../middleware/requireRegistered.js";
import { posaljiZahtjev, povuciZahtjev } from "../controllers/joinRequestController.js";

const router = express.Router();

// GET /discover
router.get("/", requireRegistered, async (req, res, next) => {
  try {
    const korisnickiSupabase = createUserClient(req.session.accessToken);
    const idKorisnik = req.korisnik.id_korisnik;

    // 1. Dohvat spremljenih objava trenutnog korisnika
    const { data: spremljeneObjave, error: spremljeneError } =
      await korisnickiSupabase
        .from("SPREMLJENA_OBJAVA")
        .select("id_objava")
        .eq("id_korisnik", idKorisnik);

    if (spremljeneError) return next(spremljeneError);

    const spremljeneObjaveIds = (spremljeneObjave || []).map(
      (objava) => objava.id_objava,
    );

    // 2. Dohvat zahtjeva za pridruživanje trenutnog korisnika
    const { data: mojiZahtjevi, error: zahtjeviError } =
      await korisnickiSupabase
        .from("ZAHTJEV_ZA_PRIDRUZIVANJE")
        .select("id_objava, status_zahtjeva")
        .eq("id_podnositelja", idKorisnik);

    if (zahtjeviError) return next(zahtjeviError);


    // 3. Dohvat tagova korisnika
    const { data: korisnikTagovi, error: tagoviError } =
      await korisnickiSupabase
        .from("KORISNIK_TAGOVI")
        .select("id_tag")
        .eq("id_korisnik", idKorisnik);

    if (tagoviError) return next(tagoviError);

    const tagIds = korisnikTagovi.map((t) => t.id_tag);

    let objave = [];
    let ukupnoPreporucenih = 0;

    // 4. Dohvat objava koje imaju barem jedan korisnikov tag
    if (tagIds.length > 0) {
      const { data: objavaTagovi, error: objTagError } =
        await korisnickiSupabase
          .from("OBJAVA_TAG")
          .select("id_objava")
          .in("id_tag", tagIds);

      if (objTagError) return next(objTagError);

      const objavaIds = [
        ...new Set(objavaTagovi.map((ot) => ot.id_objava)),
      ];

      // 5. Dohvat objava i povezanih podataka
      if (objavaIds.length > 0) {
        const { data: dohvaceneObjave, error: objavaError, count } =
          await korisnickiSupabase
            .from("OBJAVA")
            .select(`
              *,
              id_lokacije (
                ime_lokacije,
                ime_drzave
              ),
              id_autor (id_korisnik, ime, prezime, profilna_slika_url),
              OBJAVA_TAG (
                TAG (
                  ime_tag
                )
              ),
              OBJAVA_SLIKA (
                id_slika,
                url_slika
              )
            `)
            .in("id_objava", objavaIds)
            .eq("status_objave", "otvorena")
            .gt("preostalih_mjesta", 0)
            .gt("rok_prijave", new Date().toISOString())
            .neq("id_autor", idKorisnik);

        if (objavaError) return next(objavaError);

        objave = dohvaceneObjave || [];
      }
    }

    // 6. Prikaz Discover stranice
    return res.render("discover", {
      ime: req.korisnik.ime || "",
      email: req.korisnik.email || "",
      prezime: req.korisnik.prezime || "",
      birthday: req.korisnik.datum_rodenja || "",
      spol: req.korisnik.spol || "",
      smjestaji: objave,
      brojac: ukupnoPreporucenih,
      spremljeneObjaveIds: spremljeneObjaveIds,
      mojiZahtjevi: mojiZahtjevi || [],
      jeGost: false,
    });

  } catch (error) {
    console.error("Neočekivana greška u Discover ruti:", error);
    next(error);
  }
});


// GET /discover/ostale-objave
// Dohvat ostalih objava u grupama od najviše 10
router.get(
  "/ostale-objave",
  requireRegistered,
  async (req, res, next) => {
    try {
      const korisnickiSupabase = createUserClient(req.session.accessToken);
      const idKorisnik = req.korisnik.id_korisnik;

      // 1. Određivanje početka i veličine stranice
      const offset = Math.max(0, Number.parseInt(req.query.offset, 10) || 0);
      const limit = 12;

      const preporucene = req.query.vrsta === "preporucene";

      // 2. Dohvat tagova trenutnog korisnika
      const { data: korisnikTagovi, error: tagoviError } =
        await korisnickiSupabase
          .from("KORISNIK_TAGOVI")
          .select("id_tag")
          .eq("id_korisnik", idKorisnik);

      if (tagoviError) return next(tagoviError);

      const tagIds = (korisnikTagovi || []).map(t => t.id_tag);

      // 3. Dohvat ID-eva objava koje odgovaraju korisnikovim tagovima
      let objavaIdsSTagovima = [];

      if (tagIds.length > 0) {
        const { data: objavaTagovi, error: objavaTagoviError } =
          await korisnickiSupabase
            .from("OBJAVA_TAG")
            .select("id_objava")
            .in("id_tag", tagIds);

        if (objavaTagoviError) return next(objavaTagoviError);

        objavaIdsSTagovima = [
          ...new Set((objavaTagovi || []).map(ot => ot.id_objava))
        ];
      }

      // 4. Dohvat ostalih otvorenih objava
      let upit = korisnickiSupabase
        .from("OBJAVA")
        .select(`
          *,
          id_lokacije (
            ime_lokacije,
            ime_drzave
          ),
          id_autor (id_korisnik, ime, prezime, profilna_slika_url),
          OBJAVA_TAG (
            TAG (
              ime_tag
            )
          ),
          OBJAVA_SLIKA (
            id_slika,
            url_slika
          )
        `)
        .eq("status_objave", "otvorena")
        .gt("preostalih_mjesta", 0)
        .gt("rok_prijave", new Date().toISOString())
        .neq("id_autor", idKorisnik)
        .order("id_objava", { ascending: false })
        .range(offset, offset + limit - 1);

      // Izbacujemo objave koje su već prikazane u prvom dijelu

      if (preporucene) {

        // Učitavamo samo objave koje odgovaraju tagovima

        if (objavaIdsSTagovima.length === 0) {
          return res.json({
            html: "",
            imaJos: false,
            sljedeciOffset: offset
          });
        }

        upit = upit.in(
          "id_objava",
          objavaIdsSTagovima
        );

      } else if (objavaIdsSTagovima.length > 0) {

        // Učitavamo objave koje ne odgovaraju tagovima

        upit = upit.not(
          "id_objava",
          "in",
          `(${objavaIdsSTagovima.join(",")})`
        );

      }


      const { data: objave, error: objaveError } = await upit;

      if (objaveError) return next(objaveError);

      // 5. Dohvat spremljenih objava korisnika
      const { data: spremljeneObjave, error: spremljeneError } =
        await korisnickiSupabase
          .from("SPREMLJENA_OBJAVA")
          .select("id_objava")
          .eq("id_korisnik", idKorisnik);

      if (spremljeneError) return next(spremljeneError);

      const spremljeneObjaveIds = (spremljeneObjave || []).map(
        objava => objava.id_objava
      );

      // 6. Dohvat zahtjeva za pridruživanje korisnika
      const { data: mojiZahtjevi, error: zahtjeviError } =
        await korisnickiSupabase
          .from("ZAHTJEV_ZA_PRIDRUZIVANJE")
          .select("id_objava, status_zahtjeva")
          .eq("id_podnositelja", idKorisnik);

      if (zahtjeviError) return next(zahtjeviError);

      // 7. Pretvaranje svake objave u HTML pomoću postojeće EJS komponente
      const htmlKartice = [];

      for (const smjestaj of (objave || [])) {
        const html = await new Promise((resolve, reject) => {
          res.render(
            "../components/objavaKartica",
            {
              smjestaj,
              spremljeneObjaveIds,
              mojiZahtjevi: mojiZahtjevi || [],
              jeGost: false
            },
            (error, html) => {
              if (error) {
                reject(error);
              } else {
                resolve(html);
              }
            }
          );
        });

        htmlKartice.push(html);
      }

      // 8. Slanje rezultata frontend dijelu
      return res.json({
        html: htmlKartice.join(""),
        imaJos: (objave || []).length === limit,
        sljedeciOffset: offset + (objave || []).length
      });

    } catch (error) {
      console.error("Greška kod dohvata ostalih objava:", error);
      next(error);
    }
  }
);



// POST /discover/spremi/:idObjava
// Spremanje objave
router.post(
  "/spremi/:idObjava",
  requireRegistered,
  async (req, res, next) => {
    try {
      const korisnickiSupabase = createUserClient(req.session.accessToken);

      const { error } = await korisnickiSupabase
        .from("SPREMLJENA_OBJAVA")
        .insert({
          id_korisnik: req.korisnik.id_korisnik,
          id_objava: req.params.idObjava,
        });

      // Ako je objava već spremljena, ne tretiramo to kao grešku
      if (error && error.code !== "23505") {
        return next(error);
      }

      return res.json({ uspjeh: true });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /discover/spremi/:idObjava
// Uklanjanje spremljene objave
router.delete(
  "/spremi/:idObjava",
  requireRegistered,
  async (req, res, next) => {
    try {
      const korisnickiSupabase = createUserClient(req.session.accessToken);

      const { error } = await korisnickiSupabase
        .from("SPREMLJENA_OBJAVA")
        .delete()
        .eq("id_korisnik", req.korisnik.id_korisnik)
        .eq("id_objava", req.params.idObjava);

      if (error) return next(error);

      return res.json({ uspjeh: true });
    } catch (error) {
      next(error);
    }
  },
);


router.post("/pridruzi-se/:idObjava", requireRegistered, posaljiZahtjev);

router.patch("/pridruzi-se/:idObjava", requireRegistered, povuciZahtjev);

export default router;