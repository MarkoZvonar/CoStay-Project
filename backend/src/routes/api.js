import express from "express";
import { createUserClient } from "../config/supabase.js";
import { requireRegistered } from "../middleware/requireRegistered.js";
import { provjeriObjavu } from "../utils/postValidation.js";
import { prijaviSadrzaj } from "../controllers/reportController.js";
import { primiSlikeObjave } from "../middleware/uploadSlika.js";
import {
  provjeriNoveSlike,
  pripremiIdTagova,
  spremiSlikeNoveObjave,
} from "../services/postService.js";

const router = express.Router();

// Ruta za kreiranje objave zaštićena s requireRegistered middlewareom.
// Forma se šalje kao multipart/form-data kako bi mogla sadržavati fotografije.
router.post("/posts", requireRegistered, primiSlikeObjave, async (req, res) => {
  try {
    // 1. Budući da requireRegistered već provjerava sesiju, token i identitet,
    // ID prijavljenog korisnika sigurno imamo u req.session.user.id,
    // a token nam je dostupan u req.session.accessToken.
    const autorId = req.session.user.id;
    const accessToken = req.session.accessToken;

    // Stvaranje korisničkog klijenta sa specifičnim tokenom (kako bi RLS politike u bazi propustile upis)
    const korisnickiSupabase = createUserClient(accessToken);

    // 2. Provjera svih podataka poslanih s forme: lokacija, koordinate,
    // datumi, rok prijave, cijena, kapacitet, opis, poveznica i oznake
    const noveSlike = req.files ?? [];

    const provjera = provjeriObjavu(req.body);
    if (provjera.error) {
      return res.status(400).json({ error: provjera.error });
    }
    const podaci = provjera.podaci;

    // Fotografije (broj, format, sadržaj i veličina) provjeravamo
    // prije stvaranja objave
    const greskaSlika = provjeriNoveSlike(noveSlike);
    if (greskaSlika) {
      return res.status(400).json({ error: greskaSlika });
    }

    // Oznake pretvaramo u zapise iz tablice TAG prije stvaranja objave,
    // kako neispravna oznaka ne bi ostavila napola spremljenu objavu
    const tagoviRezultat = await pripremiIdTagova(korisnickiSupabase, podaci.tagovi);
    if (tagoviRezultat.error) {
      return res.status(400).json({ error: tagoviRezultat.error });
    }

    // 3. Pronalazak grada u tablici LOKACIJA ili dodavanje novog grada
    let { data: lokacijaIzBaze, error: lokacijaQueryError } =
      await korisnickiSupabase
        .from("LOKACIJA")
        .select("id_lokacije")
        .eq("ime_lokacije", podaci.lokacija)
        .maybeSingle();

    if (lokacijaQueryError) {
      throw lokacijaQueryError;
    }

    if (!lokacijaIzBaze) {
      // Grad još ne postoji u bazi pa ga dodajemo.
      // (LOKACIJA nema koordinate; točne koordinate spremaju se uz objavu.)
      const { data: novaLokacija, error: lokacijaInsertError } =
        await korisnickiSupabase
          .from("LOKACIJA")
          .insert([
            {
              ime_lokacije: podaci.lokacija,
              ime_drzave: podaci.drzava,
            },
          ])
          .select("id_lokacije")
          .single();

      if (lokacijaInsertError?.code === "23505") {
        // Netko je u međuvremenu dodao isti grad, pa ga ponovno dohvaćamo
        const { data: postojeca, error: ponovniUpitError } =
          await korisnickiSupabase
            .from("LOKACIJA")
            .select("id_lokacije")
            .eq("ime_lokacije", podaci.lokacija)
            .single();
        if (ponovniUpitError) throw ponovniUpitError;
        lokacijaIzBaze = postojeca;
      } else if (lokacijaInsertError) {
        console.error(
          "Greška pri dodavanju lokacije u bazu:",
          lokacijaInsertError.message,
        );
        if (lokacijaInsertError.code === "42501") {
          return res.status(403).json({
            error: "Baza nije dopustila dodavanje novog grada zbog RLS pravila.",
          });
        }
        throw lokacijaInsertError;
      } else {
        lokacijaIzBaze = novaLokacija;
      }
    }

    const lokacijaId = lokacijaIzBaze.id_lokacije;

    // 4. Unos objave u tablicu OBJAVA
    const { data: postData, error: postError } = await korisnickiSupabase
      .from("OBJAVA")
      .insert([
        {
          id_autor: autorId,
          id_lokacije: lokacijaId,
          latitude: podaci.latitude,
          longitude: podaci.longitude,
          check_in: podaci.datumDolaska,
          check_out: podaci.datumOdlaska,
          ukupna_cijena: podaci.ukupnaCijena,
          ukupni_kapacitet: podaci.ukupniKapacitet,
          // Kapacitet uključuje autora, pa je slobodno jedno mjesto manje
          preostalih_mjesta: podaci.preostalihMjesta,
          opis: podaci.opis,
          booking_url: podaci.bookingUrl,
          rok_prijave: podaci.krajnjiRok,
          status_objave: "otvorena",
        },
      ])
      .select("id_objava")
      .single();

    if (postError) {
      console.error("Greška pri unosu objave u bazu:", postError.message);
      if (postError.code === "42501") {
        return res.status(403).json({
          error: "Baza nije dopustila spremanje objave zbog RLS pravila.",
        });
      }
      throw postError;
    }

    const objavaId = postData.id_objava;

    // 5. Učitavanje fotografija u Storage i unos u OBJAVA_SLIKA.
    // Objava je već spremljena, pa neuspjeh ovdje ne poništava objavu:
    // korisnika upozoravamo da fotografije doda kroz uređivanje.
    let upozorenje = null;
    try {
      await spremiSlikeNoveObjave(
        korisnickiSupabase,
        autorId,
        objavaId,
        noveSlike,
      );
    } catch (slikeError) {
      console.error(
        "Greška pri spremanju fotografija nove objave:",
        slikeError.message,
      );
      upozorenje =
        "Objava je spremljena, ali fotografije nije bilo moguće spremiti. Dodajte ih uređivanjem objave.";
    }

    // 6. Povezivanje oznaka s objavom (jednim upisom u OBJAVA_TAG)
    if (tagoviRezultat.ids.length > 0) {
      const { error: tagoviError } = await korisnickiSupabase
        .from("OBJAVA_TAG")
        .insert(
          tagoviRezultat.ids.map((idTag) => ({
            id_tag: idTag,
            id_objava: objavaId,
          })),
        );

      if (tagoviError) {
        console.error("Greška pri spremanju oznaka objave:", tagoviError.message);
        upozorenje = [
          upozorenje,
          "Oznake nije bilo moguće spremiti. Dodajte ih uređivanjem objave.",
        ]
          .filter(Boolean)
          .join(" ");
      }
    }

    // 7. Uspješan povratak frontendu (frontend zatim otvara profil)
    return res.status(201).json({ uspjeh: true, id_objava: objavaId, upozorenje });
  } catch (err) {
    console.error("Greška kod kreiranja objave:", err.message);
    return res.status(500).json({
      error: "Došlo je do pogreške na poslužitelju prilikom spremanja objave.",
    });
  }
});

router.post(
    "/prijave",
    requireRegistered,
    prijaviSadrzaj
);

export default router;
