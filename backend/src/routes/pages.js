import { notice } from "../utils/notice.js";
import { clearSessionCookie } from "../config/cookie.js";
import express from "express";
import { requireRegistered } from "../middleware/requireRegistered.js";
import { createAuthClient, createUserClient } from "../config/supabase.js";
import { birthDateStatus } from "../utils/birthDate.js";

const router = express.Router();

function requireIdentity(req, res, next) {
  if (!req.session.user?.id) {
    return res.redirect("/login");
  }
  next();
}

// Početna stranica
router.get(
  "/",
  (req, res, next) => {
    // Gost ide na početnu stranicu.
    if (!req.session.user?.id) {
      return res.redirect("/start");
    }
    next();
  },
  requireRegistered,
  (req, res, next) => {
    // requireRegistered je već provjerio identitet i profil.
    const korisnik = req.korisnik;

    // Zadržavamo podatke koje discover i search još koriste.
    req.session.ime = korisnik.ime;
    req.session.prezime = korisnik.prezime;
    req.session.email = korisnik.email;
    req.session.birthday = korisnik.datum_rodenja;
    req.session.spol = korisnik.spol;
    req.session.mjesto_stanovanja = korisnik.mjesto_stanovanja;

    req.session.save((error) => {
      if (error) return next(error);

      return res.redirect("/discover");
    });
  },
);

// Create stranica
router.get("/create", requireRegistered, (req, res) => {
  res.render("create", {
    ime: req.korisnik.ime,
    email: req.korisnik.email,
    prezime: req.korisnik.prezime,
    birthday: req.korisnik.datum_rodenja,
    spol: req.korisnik.spol,
  });
});

// Start stranica
router.get("/start", (req, res) => {
  if (req.session.user) {
    return res.redirect("/");
  }
  res.render("start");
});

// Login stranica
router.get("/login", (req, res) => {
  if (req.session.user) {
    return res.redirect("/");
  }
  res.render("login");
});

// Signup stranice
router.get("/signup1", (req, res) => {
  if (req.session.user) {
    return res.redirect("/");
  }
  res.render("signup1");
});

router.post("/signup1", async (req, res, next) => {
  if (req.session.user) {
    return res.redirect("/");
  }
  const email = typeof req.body.email === "string" ? req.body.email.trim() : "";
  const password = req.body.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) {
    return notice(res, 400, "Unesi ispravnu adresu.", "/signup1");
  }
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  ) {
    return notice(res, 400, "Lozinka mora imati između 12 i 128 znakova.", "/signup1");
  }
  // Uklanjamo eventualnu lozinku iz starog toka registracije.
  delete req.session.password;
  try {
    const authClient = createAuthClient();
    const baseUrl = process.env.BASE_URL || "http://localhost:3000";
    const { error } = await authClient.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: new URL("/login", baseUrl).href,
      },
    });
    if (error) {
      console.error("Email registracija — kod:", error.code || "UNKNOWN");
      if (error.status === 429) {
        return notice(res, 429, "Pričekaj nekoliko minuta prije ponovnog slanja.", "/signup1");
      }
      return notice(res, 400, "Registracija nije uspjela. Provjeri unesene podatke i pokušaj ponovno.", "/signup1");
    }
    return notice(res, 200,
      "Za potvrdu adrese otvori poveznicu iz e-pošte u istom pregledniku u kojem je započeta registracija.",
      "/login", {
        title: "Provjeri e-poštu",
        detail: "Ako već imaš potvrđen račun s tom adresom, nova poruka za potvrdu neće stići. Prijavi se postojećom lozinkom.",
        showRecovery: true,
      },
    );
  } catch (error) {
    next(error);
  }
});

router.get("/signup2", requireIdentity, async (req, res, next) => {
  try {
    const accessToken = req.session.accessToken;
    if (!accessToken) {
      return notice(res, 401, "Potrebna je nova prijava.", "/logout");
    }
    const korisnickiSupabase = createUserClient(accessToken);
    const { data: profil, error } = await korisnickiSupabase
      .from("KORISNIK")
      .select("id_korisnik")
      .eq("id_korisnik", req.session.user.id)
      .maybeSingle(); //Očekuje najviše jedan redak; ako ga nema, vraća null umjesto pogreške
    if (error) return next(error);
    if (profil) {
      // Početna ruta preko requireRegistered provjerava identitet, potpunost profila, ulogu i status.
      return res.redirect("/");
    }
    return res.render("signup2");
  } catch (error) {
    next(error);
  }
});

router.post("/signup2", requireIdentity, async (req, res, next) => {
  const tekst = (vrijednost) =>
    typeof vrijednost === "string" ? vrijednost.trim() : "";

  const ime = tekst(req.body.ime);
  const prezime = tekst(req.body.prezime);
  const birthday = tekst(req.body.birthday);
  const spol = tekst(req.body.spol);
  const mjestoStanovanja = tekst(req.body.mjesto_stanovanja);

  if (!ime || !prezime || !mjestoStanovanja) {
    return notice(res, 400, "Ime, prezime i mjesto stanovanja su obavezni.", "/signup2");
  }

  if (!["muški", "ženski", "ostalo"].includes(spol)) {
    return notice(res, 400, "Odaberi valjanu vrijednost za spol.", "/signup2");
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday)) {
    return notice(res, 400, "Unesi valjan datum rođenja.", "/signup2");
  }

  const dobStatus = birthDateStatus(birthday);

  if (dobStatus === "invalid") {
    return notice(res, 400, "Datum rođenja mora biti valjan i ne smije biti u budućnosti.", "/signup2");
  }

  if (dobStatus === "underage") {
    return notice(res, 400, "Za registraciju moraš imati najmanje 18 godina.", "/signup2");
  }

  try {
    const accessToken = req.session.accessToken;

    if (!accessToken) {
      return notice(res, 401, "Odjavi se pa se ponovno prijavi.", "/logout");
    }
    const korisnickiSupabase = createUserClient(accessToken);
    const {
      data: { user },
      error: authError,
    } = await korisnickiSupabase.auth.getUser(accessToken);
    if (authError) {
      if (![400, 401, 403, 404].includes(authError.status)) {
        return notice(res, 503, "Provjera prijave trenutačno nije dostupna. Pokušaj ponovno.", "/signup2");
      }
      return notice(res, 401, "Prijava više nije valjana.", "/logout");
    }
    if (!user || user.id !== req.session.user.id) {
      return notice(res, 401, "Identitet korisnika nije potvrđen.", "/login");
    }
    if (!user.email || !user.email_confirmed_at) {
      return notice(res, 403, "Za registraciju je potrebna potvrđena adresa.", "/signup2");
    }
    // Korisnik je možda već dovršio registraciju,
    // npr. u drugoj kartici ili prije ponovnog slanja obrasca.
    const { data: postojeciProfil, error: profileError } =
      await korisnickiSupabase
        .from("KORISNIK")
        .select("id_korisnik")
        .eq("id_korisnik", user.id)
        .maybeSingle();

    if (profileError) {
      return next(profileError);
    }

    if (postojeciProfil) {
      // Početna ruta ponovno provjerava status i potpunost profila.
      return res.redirect(303, "/");
    }

    const { error: insertError } = await korisnickiSupabase
      .from("KORISNIK")
      .insert({
        id_korisnik: user.id,
        email: user.email,
        ime: ime,
        prezime: prezime,
        datum_rodenja: birthday,
        spol: spol,
        mjesto_stanovanja: mjestoStanovanja,
        uloga: "registrirani_korisnik",
        status_korisnickog_racuna: "aktivan",
      });

    if (insertError) {
      console.error("Spremanje profila — kod:", insertError.code);

      if (insertError.code === "23505") {
        return notice(res, 409, "Profil s ovim identitetom ili emailom već postoji. Novi profil nije spremljen.", "/signup2", { title: "Profil već postoji" });
      }

      if (insertError.code === "42501") {
        return notice(res, 403, "Provjeri podatke i pokušaj ponovno spremiti profil.", "/signup2");
      }

      return notice(res, 500, "Spremanje profila nije uspjelo. Pokušaj ponovno kasnije.", "/signup2");
    }

    // Tek nakon uspješnog upisa osvježavamo podatke u sesiji.
    req.session.ime = ime;
    req.session.prezime = prezime;
    req.session.email = user.email;
    req.session.birthday = birthday;
    req.session.spol = spol;
    req.session.mjesto_stanovanja = mjestoStanovanja;

    return req.session.save((saveError) => {
      if (saveError) return next(saveError);
      res.redirect("/signup3");
    });
  } catch (error) {
    next(error);
  }
});

router.get("/signup3", requireRegistered, async (req, res, next) => {
  try {
    const korisnickiSupabase = createUserClient(req.session.accessToken);

    const { data: dostupniTagovi, error: tagoviError } =
      await korisnickiSupabase
        .from("TAG")
        .select("id_tag, ime_tag")
        .order("ime_tag");
    if (tagoviError) return next(tagoviError);
    const { data: profil, error: profilError } = await korisnickiSupabase
      .from("KORISNIK")
      .select("opis")
      .eq("id_korisnik", req.korisnik.id_korisnik)
      .maybeSingle();
    if (profilError) return next(profilError);
    if (!profil) {
      return notice(res, 404, "Profil nije pronađen.");
    }
    const { data: veze, error: vezeError } = await korisnickiSupabase
      .from("KORISNIK_TAGOVI")
      .select("id_tag")
      .eq("id_korisnik", req.korisnik.id_korisnik);

    if (vezeError) return next(vezeError);

    return res.render("signup3", {
      opis: profil.opis || "",
      dostupniTagovi: dostupniTagovi || [],
      odabraniTagovi: (veze || []).map((veza) => veza.id_tag),
    });
  } catch (error) {
    next(error);
  }
});

router.post("/signup3", requireRegistered, async (req, res, next) => {
  let opisSpremljen = false;

  try {
    // Opis je neobavezan, ali mora biti tekst.
    const rawOpis = req.body.opis ?? "";

    if (typeof rawOpis !== "string") {
      return notice(res, 400, "Opis mora biti tekst.", "/signup3");
    }

    const opis = rawOpis.trim();

    if (opis.length > 2000) {
      return notice(res, 400, "Opis može imati najviše 2000 znakova.", "/signup3");
    }

    // Checkboxi šalju:
    // - undefined ako ništa nije odabrano,
    // - string ako je odabran jedan tag,
    // - niz ako ih je odabrano više.
    const rawTagovi = req.body.tagovi;

    const odabraniTagovi =
      rawTagovi === undefined
        ? []
        : Array.isArray(rawTagovi)
          ? rawTagovi
          : [rawTagovi];

    const uuidFormat =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (
      odabraniTagovi.length > 100 ||
      !odabraniTagovi.every(
        (tag) => typeof tag === "string" && uuidFormat.test(tag),
      )
    ) {
      return notice(res, 400, "Odabrane ključne riječi nisu valjane.", "/signup3");
    }

    const tagIds = [...new Set(odabraniTagovi.map((id) => id.toLowerCase()))];

    const korisnikId = req.korisnik.id_korisnik;
    const korisnickiSupabase = createUserClient(req.session.accessToken);

    // Prije upisa provjeravamo postoje li svi poslani tagovi.
    if (tagIds.length > 0) {
      const { data: dostupniTagovi, error: provjeraError } =
        await korisnickiSupabase
          .from("TAG")
          .select("id_tag")
          .in("id_tag", tagIds);

      if (provjeraError) throw provjeraError;

      if (!dostupniTagovi || dostupniTagovi.length !== tagIds.length) {
        return notice(res, 400, "Neke ključne riječi više nisu dostupne. " +
              "Osvježi obrazac i odaberi ih ponovno.", "/signup3");
      }
    }

    // Ažuriramo isključivo opis prijavljenog korisnika.
    const { data: profil, error: opisError } = await korisnickiSupabase
      .from("KORISNIK")
      .update({ opis })
      .eq("id_korisnik", korisnikId)
      .select("id_korisnik")
      .maybeSingle();

    if (opisError) throw opisError;

    if (!profil) {
      return notice(res, 403, "Spremanje opisa nije dopušteno.", "/signup3");
    }

    opisSpremljen = true;

    // Dodajemo veze s odabranim tagovima.
    // Postojeće veze preskačemo kako ne bi nastali duplikati.
    if (tagIds.length > 0) {
      const veze = tagIds.map((idTag) => ({
        id_korisnik: korisnikId,
        id_tag: idTag,
      }));

      const { error: tagoviError } = await korisnickiSupabase
        .from("KORISNIK_TAGOVI")
        .upsert(veze, {
          //kombinira ideju umetanja (INSERT) i obrade sukoba s već postojećim retkom
          onConflict: "id_tag,id_korisnik",
          ignoreDuplicates: true,
        });

      if (tagoviError) throw tagoviError;
    }

    // Ovi podaci sada se čitaju iz baze, ne iz starog nacrta.
    delete req.session.opis;
    delete req.session.tagovi;

    return req.session.save((saveError) => {
      if (saveError) return next(saveError);

      return res.redirect(303, "/discover");
    });
  } catch (error) {
    console.error("Signup3 spremanje — kod:", error.code || "UNKNOWN");

    return notice(res, 500, opisSpremljen
        ? "Opis je spremljen. Provjeri ključne riječi i pokušaj ih ponovno spremiti."
        : "Provjeri podatke i pokušaj ih ponovno spremiti.", "/signup3");
  }
});

// Otvaranje poveznice prikazuje potvrdu odjave.
router.get("/logout", (req, res) => {
  res.render("logout");
});

// Slanje obrasca završava Express sesiju.
router.post("/logout", (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);

    clearSessionCookie(res);

    if (req.accepts(["html", "json"]) === "json") return res.status(204).end();
    return res.redirect(303, "/start");
  });
});

router.get("/forgot-password", (req, res) => {
  res.render("forgot-password");
});

export default router;
