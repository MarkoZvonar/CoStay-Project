import { createUserClient } from "../config/supabase.js";

// Provjera smije li korisnik poslati zahtjev
function razlogZabraneZahtjeva(objava, idKorisnik) {

  // 1. Provjera postoji li objava
  if (!objava) {
    return "Objava ne postoji ili više nije dostupna.";
  }

  // 2. Provjera vlastite objave
  if (String(objava.id_autor) === String(idKorisnik)) {
    return "Ne možete poslati zahtjev na vlastitu objavu.";
  }

  // 3. Provjera je li objava popunjena
  if (objava.status_objave === "popunjena") {
    return "Objava je popunjena.";
  }

  // 4. Provjera statusa objave
  if (objava.status_objave !== "otvorena") {
    return "Objava više nije otvorena za prijave.";
  }

  // 5. Provjera slobodnih mjesta
  if (
    objava.preostalih_mjesta == null ||
    !Number.isFinite(Number(objava.preostalih_mjesta)) ||
    Number(objava.preostalih_mjesta) <= 0
  ) {
    return "Objava nema slobodnih mjesta.";
  }

  // 6. Provjera roka prijave
  const rokPrijave = new Date(objava.rok_prijave).getTime();

  if (
    !objava.rok_prijave ||
    !Number.isFinite(rokPrijave)
  ) {
    return "Rok prijave nije dostupan.";
  }

  if (rokPrijave <= Date.now()) {
    return "Rok za prijavu na ovu objavu je istekao.";
  }

  // Sve provjere su prošle
  return null;
}

// Ista pravila za prvi i ponovljeni zahtjev iz Otkrij, Pretraži i profila.
export async function posaljiZahtjev(req, res, next) {
  if (req.body?.prihvacamCijenu !== true) {
    return res.status(400).json({
      uspjeh: false,
      poruka: "Prije slanja zahtjeva potvrdi uvjete cijene.",
    });
  }

  const korisnickiSupabase = createUserClient(req.session.accessToken);
  const idKorisnik = req.korisnik.id_korisnik;
  const idObjava = req.params.idObjava;

  // Dohvat objave na koju se korisnik želi prijaviti
  const { data: objava, error: objavaError } =
    await korisnickiSupabase
      .from("OBJAVA")
      .select(`
        id_objava,
        id_autor,
        status_objave,
        preostalih_mjesta,
        ukupna_cijena,
        ukupni_kapacitet,
        rok_prijave
      `)
      .eq("id_objava", idObjava)
      .maybeSingle();

  if (objavaError) return next(objavaError);

  // Provjera dopuštenosti zahtjeva
  const blokada = razlogZabraneZahtjeva(
    objava,
    idKorisnik
  );

  if (blokada) {
    return res.status(!objava ? 404 : 409).json({
      uspjeh: false,
      poruka: blokada,
      blokada: blokada
    });
  }

  // Ne prihvaćamo suglasnost za ponudu koja se u međuvremenu promijenila.
  const ukupnoCenti = Math.round(Number(objava.ukupna_cijena) * 100);
  if (!Number.isSafeInteger(ukupnoCenti) || ukupnoCenti <= 0 ||
      !Number.isInteger(objava.ukupni_kapacitet) || objava.ukupni_kapacitet < 2 ||
      req.body.ukupnoCenti !== ukupnoCenti || req.body.kapacitet !== objava.ukupni_kapacitet) {
    return res.status(409).json({
      uspjeh: false,
      poruka: "Cijena ili kapacitet više ne odgovaraju prikazu. Osvježi stranicu i provjeri ponudu.",
    });
  }

  // Provjera postoji li već zahtjev
  const { data: postojeci, error: provjeraError } =
    await korisnickiSupabase
      .from("ZAHTJEV_ZA_PRIDRUZIVANJE")
      .select("status_zahtjeva")
      .eq("id_podnositelja", idKorisnik)
      .eq("id_objava", idObjava)
      .maybeSingle();

  if (provjeraError) return next(provjeraError);

  // Ako zahtjev postoji, možemo ga ponovno poslati samo ako je povučen
  if (postojeci) {
    if (postojeci.status_zahtjeva !== "povucen") {
      return res.status(409).json({
        uspjeh: false,
        poruka: "Zahtjev već postoji i nije povučen."
      });
    }

    const { data, error } = await korisnickiSupabase
      .from("ZAHTJEV_ZA_PRIDRUZIVANJE")
      .update({ status_zahtjeva: "na_cekanju", datum_kreiranja_zahtjeva: new Date().toISOString() })
      .eq("id_podnositelja", idKorisnik)
      .eq("id_objava", idObjava)
      .eq("status_zahtjeva", "povucen")
      .select()
      .single();

    if (error) return next(error);

    return res.json({
      uspjeh: true,
      poruka: "Zahtjev je ponovno poslan!",
      zahtjev: data
    });
  }

  // Ako zahtjev ne postoji, stvaramo novi
  const { data, error } = await korisnickiSupabase
    .from("ZAHTJEV_ZA_PRIDRUZIVANJE")
    .insert({
      id_podnositelja: idKorisnik,
      id_objava: idObjava
    })
    .select()
    .single();

  if (error) return next(error);

  return res.status(201).json({
    uspjeh: true,
    poruka: "Zahtjev za pridruživanje uspješno je poslan!",
    zahtjev: data
  });
}

// Korisnik može povući samo vlastiti aktivni zahtjev.
export async function povuciZahtjev(req, res, next) {
  const db = createUserClient(req.session.accessToken);
  const { data, error } = await db
    .from("ZAHTJEV_ZA_PRIDRUZIVANJE")
    .update({ status_zahtjeva: "povucen" })
    .eq("id_podnositelja", req.korisnik.id_korisnik)
    .eq("id_objava", req.params.idObjava)
    .in("status_zahtjeva", ["na_cekanju", "prihvacen"])
    .select()
    .maybeSingle();

  if (error) return next(error);
  if (!data) {
    return res.status(409).json({
      uspjeh: false,
      poruka: "Zahtjev nije moguće povući.",
    });
  }
  return res.json({ uspjeh: true, poruka: "Zahtjev je uspješno povučen!" });
}
