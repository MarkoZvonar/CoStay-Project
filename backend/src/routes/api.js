import express from "express";
import { createClient } from "@supabase/supabase-js";
import { requireRegistered } from "../middleware/requireRegistered.js";
import { provjeriObjavu } from "../utils/postValidation.js";

const router = express.Router();

// Ruta za kreiranje objave zaštićena s requireRegistered middlewareom
router.post("/posts", requireRegistered, async (req, res, next) => {
  try {
    // 1. Budući da requireRegistered već provjerava sesiju, token i identitet,
    // ID prijavljenog korisnika sigurno imamo u req.session.user.id,
    // a token nam je dostupan u req.session.accessToken.
    const autorId = req.session.user.id;
    const accessToken = req.session.accessToken;

    // Stvaranje korisničkog klijenta sa specifičnim tokenom (kako bi RLS politike u bazi propustile upis)
    const korisnickiSupabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_ANON_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
        global: {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      },
    );

    // 2. Izvlačenje i provjera podataka poslanih s forme
    // (datumi, rok prijave, cijena, kapacitet i koordinate)
    const { slikeSmjestaja, vanjskiOglas, tagovi } = req.body;

    const provjera = provjeriObjavu(req.body);
    if (provjera.error) {
      return res.status(400).json({ error: provjera.error });
    }
    const podaci = provjera.podaci;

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
          booking_url:
            typeof vanjskiOglas === "string" && vanjskiOglas.trim()
              ? vanjskiOglas.trim()
              : null,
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

    // 5. Unos slika u tablicu OBJAVA_SLIKA (ako postoje)
    if (slikeSmjestaja) {
      const slikeList =
        typeof slikeSmjestaja === "string"
          ? slikeSmjestaja
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : slikeSmjestaja;

      for (const slikaUrl of slikeList) {
        await korisnickiSupabase
          .from("OBJAVA_SLIKA")
          .insert([{ id_objava: objavaId, url_slika: slikaUrl }]);
      }
    }

    // 6. Unos tagova u tablice TAG i OBJAVA_TAG (ako postoje)
    if (tagovi) {
      const tagoviList =
        typeof tagovi === "string"
          ? tagovi
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
          : tagovi;

      for (const imeTag of tagoviList) {
        let { data: existingTag } = await korisnickiSupabase
          .from("TAG")
          .select("id_tag")
          .eq("ime_tag", imeTag)
          .single();

        let tagId;
        if (!existingTag) {
          const { data: newTag, error: tagErr } = await korisnickiSupabase
            .from("TAG")
            .insert([{ ime_tag: imeTag }])
            .select("id_tag")
            .single();

          if (!tagErr && newTag) {
            tagId = newTag.id_tag;
          }
        } else {
          tagId = existingTag.id_tag;
        }

        if (tagId) {
          await korisnickiSupabase
            .from("OBJAVA_TAG")
            .insert([{ id_tag: tagId, id_objava: objavaId }]);
        }
      }
    }

    // 7. Uspješan povratak frontendu
    return res.redirect(303, "/profile");
  } catch (err) {
    console.error("Greška kod kreiranja objave:", err.message);
    return res.status(500).json({
      error: "Došlo je do pogreške na poslužitelju prilikom spremanja objave.",
    });
  }
});

export default router;
