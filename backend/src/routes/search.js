import express from "express";
import { createClient } from "@supabase/supabase-js";
import {supabase} from "../config/supabase.js";
import { optionalRegistered } from "../middleware/optionalRegistered.js";
import { requireRegistered } from "../middleware/requireRegistered.js";

const router = express.Router();

function kreirajSupabase(req) {
  return createClient(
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
          Authorization: `Bearer ${req.session.accessToken}`,
        },
      },
    },
  );
}

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radijus Zemlje u km

  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;

  const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) *
      Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

async function filter(criteria) {
  let { data, error } = await supabase
    .from("OBJAVA")
    .select(`
        *,
        id_lokacije (
          ime_lokacije,
          ime_drzave
        ),
        id_autor (ime, prezime, profilna_slika_url),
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
    .order("id_objava", { ascending: true });

  if (error) {
    throw error;
  }

  data.forEach(item => {
    item.keep = true;

    if (criteria.mapq == "0") {
      if (criteria.location && item.id_lokacije.ime_lokacije.toLowerCase() !== criteria.location.toLowerCase()) {
        item.keep = false;
        return;
      }
    } else if (criteria.mapq == "1") {
      let radius = criteria.radius ? parseFloat(criteria.radius) : 10;
      let x = parseFloat(criteria.latitude);
      let y = parseFloat(criteria.longitude);
      let distance = calculateDistance(x, y, item.latitude, item.longitude);
      if (distance > radius) {
        item.keep = false;
        return;
      }
    }
 
    if (criteria.organizator && (item.id_autor.ime + " " + item.id_autor.prezime).toLowerCase() !== criteria.organizator.toLowerCase()) {
      item.keep = false;
      return;
    }

    if (criteria.checkin 
      && ((criteria.rcheckin === "exact" && new Date(item.check_in).toDateString() !== new Date(criteria.checkin).toDateString())
      || (criteria.rcheckin === "before" && new Date(item.check_in) > new Date(criteria.checkin))
      || (criteria.rcheckin === "after" && new Date(item.check_in) < new Date(criteria.checkin)))) {
      item.keep = false;
      return;
    }
    if (criteria.checkout 
      && ((criteria.rcheckout === "exact" && new Date(item.check_out).toDateString() !== new Date(criteria.checkout).toDateString())
      || (criteria.rcheckout === "before" && new Date(item.check_out) > new Date(criteria.checkout))
      || (criteria.rcheckout === "after" && new Date(item.check_out) < new Date(criteria.checkout)))) {
      item.keep = false;
      return;
    }
    if (criteria.price 
      && ((criteria.rprice === "min" && item.ukupna_cijena / item.ukupni_kapacitet < parseFloat(criteria.price))
      || (criteria.rprice === "exact" && item.ukupna_cijena / item.ukupni_kapacitet !== parseFloat(criteria.price))
      || (criteria.rprice === "max" && item.ukupna_cijena / item.ukupni_kapacitet > parseFloat(criteria.price)))) {
      item.keep = false;
      return;
    }
    if (criteria.capacity 
      && ((criteria.rcapacity === "min" && item.ukupni_kapacitet < parseInt(criteria.capacity))
      || (criteria.rcapacity === "exact" && item.ukupni_kapacitet !== parseInt(criteria.capacity))
      || (criteria.rcapacity === "max" && item.ukupni_kapacitet > parseInt(criteria.capacity)))) {
      item.keep = false;
      return;
    }
  });

  data = data.filter(item => item.keep);

  let rtags = [];
  if (criteria.tags) {
    if (typeof criteria.tags === "string") {
      rtags.push(criteria.tags);
    } else {
      rtags = criteria.tags;
    }
  }

  if (criteria.tags) {
    data.forEach(item => {
      let tags = item.OBJAVA_TAG.map(tag => tag.TAG.ime_tag);
      // ODKOMENTIRAJ AKO ZELIS DA SE MORAJU SVI TAGOVI PODUDARATI I NE SMIJE BITI NIJEDAN NEOZNACENI TAG
      // if (tags.length !== rtags.length) {
      //   item.keep = false;
      //   return;
      // }
      let counter = 0;
      rtags.forEach(tag => {
        if (tags.includes(tag)) {
          counter++;
        }
      })
      if (counter !== rtags.length) {
        item.keep = false;
        return;
      }
    });
  }

  data = data.filter(item => item.keep);

  return data;
}

router.get("/", async (req, res) => {
  res.render("search", {
    map: 0,
    query: 0,
    jeGost: !req.session.user?.id,
    data: [],
    ukupanBroj: 0,
    imaJos: false,
    kriterijiPretrage: req.session.kriterijiPretrage || {},
    spremljeneObjaveIds: [],
    mojiZahtjevi: []
  });
});

router.get("/map", async (req, res) => {
  res.render("search", {
    map: 1,
    query: 0,
    jeGost: !req.session.user?.id,
    data: [],
    ukupanBroj: 0,
    imaJos: false,
    kriterijiPretrage: req.session.kriterijiPretrage || {},
    spremljeneObjaveIds: [],
    mojiZahtjevi: []
  });
});

router.post("/", optionalRegistered, async (req, res, next) => {
  try {
    req.session.kriterijiPretrage = req.body;

    const data = await filter(req.body);

    const limit = 12;

    const korisnickiSupabase = kreirajSupabase(req);
    const idKorisnik = req.korisnik? req.korisnik.id_korisnik : null;

    let spremljeneObjaveIds = [];
    let mojiZahtjevi = [];

    if (idKorisnik) {
      // 1. Dohvat spremljenih objava trenutnog korisnika
      const { data: spremljeneObjave, error: spremljeneError } =
        await korisnickiSupabase
          .from("SPREMLJENA_OBJAVA")
          .select("id_objava")
          .eq("id_korisnik", idKorisnik);

      if (spremljeneError) return next(spremljeneError);

      spremljeneObjaveIds = (spremljeneObjave || []).map(
        (objava) => objava.id_objava,
      );

      // 2. Dohvat zahtjeva za pridruživanje trenutnog korisnika
      const { data: zahtjevi, error: zahtjeviError } =
        await korisnickiSupabase
          .from("ZAHTJEV_ZA_PRIDRUZIVANJE")
          .select("id_objava, status_zahtjeva")
          .eq("id_podnositelja", idKorisnik);

      if (zahtjeviError) return next(zahtjeviError);

      mojiZahtjevi = zahtjevi;
    }

    res.render("search", {
      map: 0,
      query: 1,
      count: data.length,
      data: data.slice(0, limit),
      ukupanBroj: data.length,
      imaJos: data.length > limit,
      kriterijiPretrage: req.body,
      spremljeneObjaveIds: spremljeneObjaveIds,
      mojiZahtjevi: mojiZahtjevi,
      jeGost: !req.korisnik
    });

  } catch (error) {
    next(error);
  }
});

router.post("/spremi-kriterije", async (req, res) => {
    req.session.kriterijiPretrage = req.body;
    res.redirect("/search/map");
});

router.post(
  "/spremi/:idObjava",
  requireRegistered,
  async (req, res, next) => {
    try {
      const korisnickiSupabase = kreirajSupabase(req);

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

router.delete(
  "/spremi/:idObjava",
  requireRegistered,
  async (req, res, next) => {
    try {
      const korisnickiSupabase = kreirajSupabase(req);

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

router.post(
  "/pridruzi-se/:idObjava",
  requireRegistered,
  async (req, res, next) => {
    try {
      const korisnickiSupabase = kreirajSupabase(req);
      const idKorisnik = req.korisnik.id_korisnik;
      const idObjava = req.params.idObjava;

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

    } catch (error) {
      next(error);
    }
  }
);

router.patch(
  "/pridruzi-se/:idObjava",
  requireRegistered,
  async (req, res, next) => {
    try {
      const korisnickiSupabase = kreirajSupabase(req);

      const { data, error } = await korisnickiSupabase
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
          poruka: "Zahtjev nije moguće povući."
        });
      }

      return res.json({
        uspjeh: true,
        poruka: "Zahtjev je uspješno povučen!"
      });

    } catch (error) {
      next(error);
    }
  }
);

router.post("/ostali-rezultati", optionalRegistered, async (req, res) => {
  try {
    const offset = parseInt(req.body.offset) || 0;
    const limit = 12;

    // Ponovno dohvaćamo rezultate s istim kriterijima
    const data = await filter(req.body);

    // Uzimamo samo sljedećih 12
    const sljedeciRezultati = data.slice(offset, offset + limit);

    const spremljeneObjaveIds = JSON.parse(
      req.body.spremljeneObjaveIds || "[]"
    );

    const mojiZahtjevi = JSON.parse(
      req.body.mojiZahtjevi || "[]"
    );

    // Izrađujemo HTML pomoću postojećeg EJS partiala
    const htmlKartica = await Promise.all(
      sljedeciRezultati.map(smjestaj => {
        return new Promise((resolve, reject) => {
          req.app.render(
            "../components/objavaKartica",
            {
              smjestaj,
              spremljeneObjaveIds: spremljeneObjaveIds || [],
              mojiZahtjevi: mojiZahtjevi || [],
              jeGost: req.korisnik ? false : true
            },
            (error, html) => {
              if (error) return reject(error);
              resolve(html);
            }
          );
        });
      })
    );

    const sljedeciOffset = offset + sljedeciRezultati.length;

    res.json({
      html: htmlKartica.join(""),
      sljedeciOffset,
      imaJos: sljedeciOffset < data.length
    });

  } catch (error) {
    console.error("Greška kod infinite scrolla:", error);

    res.status(500).json({
      greska: "Greška prilikom dohvaćanja dodatnih smještaja."
    });
  }
});

export default router;