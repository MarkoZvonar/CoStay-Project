//Izvršavanje upita prema bazi i obrada pogrešaka
async function izvrsi(upit) {
  const { data, error } = await upit;
  if (error) throw error;
  return data;
}

export async function dohvatiTroskove(db, idKorisnik) {
  const troskovi = await izvrsi(
    db.from("TROSKOVI")
      .select(`id_trosak,iznos,rok_placanja,status_placanja,datum_placanja,
        objava:OBJAVA!inner(check_in,check_out,lokacija:LOKACIJA(ime_lokacije))`)
      .eq("id_korisnik", idKorisnik)
      .eq("objava.status_objave", "dogovorena")
      .order("rok_placanja"),
  );
  let ukupnoCenti = 0;
  for (const trosak of troskovi) {
    if (trosak.status_placanja === "nepodmiren") {
      ukupnoCenti += Math.round(Number(trosak.iznos) * 100);
    }
  }
  return { troskovi, ukupnoCenti };
}

export function simulirajPlacanje(db, idTrosak) {
  return izvrsi(db.rpc("simuliraj_placanje", { p_id_trosak: idTrosak }));
}

// Izračun prosječne ocjene i broja recenzija
export function statistika(recenzije) {
  const brojRecenzija = recenzije.length;
  const zbroj = recenzije.reduce(
    (suma, recenzija) => suma + Number(recenzija.ocjena),
    0,
  );

  return {
    brojRecenzija,
    prosjecnaOcjena: brojRecenzija
      ? (zbroj / brojRecenzija).toFixed(2)
      : "0.00",
  };
}

//Dohvat osnovnih podataka o korisniku
export async function osnovniPodaci(db, id) {
  const korisnik = await izvrsi(
    db.from("KORISNIK")
      .select("ime,prezime,mjesto_stanovanja,profilna_slika_url,opis")
      .eq("id_korisnik", id)
      .maybeSingle(),
  );

  if (!korisnik) return null;

  return {
    ime: korisnik.ime || "",
    prezime: korisnik.prezime || "",
    mjestoStanovanja: korisnik.mjesto_stanovanja || "",
    profilnaSlikaUrl: korisnik.profilna_slika_url || "",
    opis: korisnik.opis || "",
  };
}

//Podaci potrebni za prikaz kartica objava
const poljaObjave = `
  *,
  id_lokacije (ime_lokacije, ime_drzave),
  id_autor (id_korisnik, ime, prezime, profilna_slika_url),
  OBJAVA_SLIKA (id_slika, url_slika),
  OBJAVA_TAG (TAG (ime_tag))
`;

// Otkazane i izbrisane objave ne prikazuju se nigdje na profilu
const SKRIVENI_STATUSI = "(otkazana,izbrisana)";

// Dohvat podataka o objavama prema njihovim identifikatorima
async function dohvatiObjavePoId(db, ids) {
  if (!ids.length) return [];

  const objave = await izvrsi(
    db.from("OBJAVA")
      .select(poljaObjave)
      .in("id_objava", ids)
      .not("status_objave", "in", SKRIVENI_STATUSI),
  );

  return objave ?? [];
}

//Dohvat interesa odabranog korisnika
async function dohvatiIntereseKorisnika(db, id) {
  const zapisi = await izvrsi(
    db.from("KORISNIK_TAGOVI")
      .select("id_tag, TAG!inner(ime_tag)")
      .eq("id_korisnik", id)
  );
  return zapisi.map((zapis) => ({
    id_tag: zapis.id_tag,
    ime_tag: zapis.TAG.ime_tag
  }));
}

//Dohvat svih podataka potrebnih za prikaz profila
export async function dohvatiProfil(db, id) {
  //Osnovni podaci korisnika
  const korisnik = await osnovniPodaci(db, id);

  if (!korisnik) return null;

  //Dohvat korisnikovih tagova
  const tagovi = await dohvatiIntereseKorisnika(db, id);

  //Dohvat vlastitih objava
  const mojeObjave = await izvrsi(
    db.from("OBJAVA")
      .select(poljaObjave)
      .eq("id_autor", id)
      .not("status_objave", "in", SKRIVENI_STATUSI),
  );

  const mojeObjaveIds = mojeObjave.map((objava) => objava.id_objava);

  // Dohvat pristiglih zahtjeva za vlastite objave
  let pristigliZahtjevi = [];

  if (mojeObjaveIds.length > 0) {
    pristigliZahtjevi = await izvrsi(
      db.from("ZAHTJEV_ZA_PRIDRUZIVANJE")
        .select(`
          id_zahtjev,
          id_objava,
          id_podnositelja,
          status_zahtjeva,
          datum_kreiranja_zahtjeva,
          podnositelj:id_podnositelja (
            ime,
            prezime,
            profilna_slika_url
          )
        `)
        .in("id_objava", mojeObjaveIds)
        .neq("status_zahtjeva", "povucen"),
    );
  }

  // Dohvat korisnikovih zahtjeva i njihovih statusa
  const zahtjeviKorisnika = await izvrsi(
    db.from("ZAHTJEV_ZA_PRIDRUZIVANJE")
      .select("id_objava, status_zahtjeva")
      .eq("id_podnositelja", id),
  );

  // Dohvat objava za koje korisnik nije povukao zahtjev
  const zahtjevaneObjaveIds = zahtjeviKorisnika.filter(
    (zahtjev) => zahtjev.status_zahtjeva !== "povucen")
    .map((zahtjev) => zahtjev.id_objava);

  const mojiZahtjevi = await dohvatiObjavePoId(db,zahtjevaneObjaveIds,);
  // Dohvat ID-eva spremljenih objava
  const spremljeniZapisi = await izvrsi(
    db.from("SPREMLJENA_OBJAVA")
      .select("id_objava")
      .eq("id_korisnik", id),
  );

  const spremljeneObjaveIds = spremljeniZapisi.map((zapis) => zapis.id_objava);
  // Dohvat spremljenih objava
  const spremljeneObjave = await dohvatiObjavePoId(db,spremljeneObjaveIds,);

  //Dohvat ocjena koje je korisnik primio
  const ocjene = await izvrsi(
    db.from("RECENZIJA")
      .select("ocjena")
      .eq("id_primatelj", id),
  );

  //Vraćanje svih podataka potrebnih za prikaz profila
  return {
  ...korisnik,
  tagovi,
  mojeObjave: mojeObjave ?? [],
  mojiZahtjevi,
  zahtjeviKorisnika,
  spremljeneObjave,
  spremljeneObjaveIds,
  pristigliZahtjevi,
  ...statistika(ocjene),
  };
}

//Dohvat svih recenzija koje je korisnik primio
export async function dohvatiRecenzije(db, id) {
  const recenzije = await izvrsi(
    db.from("RECENZIJA")
      .select(`
        id_recenzija,
        ocjena,
        komentar,
        datum_objave_recenzije,
        id_autor (
          ime,
          prezime,
          profilna_slika_url
        )
      `)
      .eq("id_primatelj", id)
      .order("datum_objave_recenzije", { ascending: false }),
  );

  return {
    recenzije,
    ...statistika(recenzije),
  };
}

//Dohvat podataka za prikaz tudeg profila
export async function dohvatiTudiProfil(db, id) {
  const korisnik = await osnovniPodaci(db, id);

  if(!korisnik) return null;

  const [tagovi, podaciRecenzija] = await Promise.all([
    dohvatiIntereseKorisnika(db, id),
    dohvatiRecenzije(db, id)
  ]);

  return {
    ...korisnik,
    tagovi,
    ...podaciRecenzija
  };
}

function danasnjiDatum() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Zagreb",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

//Dohvat zavrsenih dogovorenih putovanja
export async function dohvatiZavrsenaPutovanja(db, idKorisnik) {
  const danas = danasnjiDatum();
  const zahtjevi = await izvrsi(
    db.from("ZAHTJEV_ZA_PRIDRUZIVANJE")
      .select("id_objava")
      .eq("id_podnositelja", idKorisnik)
      .eq("status_zahtjeva", "prihvacen")
  );
  
  const idPutovanja = zahtjevi.map((zahtjev) => zahtjev.id_objava);
  let upit = db.from("OBJAVA")
    .select(`
      id_objava,
      id_autor,
      check_in,
      check_out,
      status_objave,
      id_lokacije (
        ime_lokacije,
        ime_drzave
      ),
      OBJAVA_SLIKA (
        url_slika
      )
    `)
    .eq("status_objave", "dogovorena")
    .lt("check_out", danas);

  if (idPutovanja.length > 0) {
    upit = upit.or(`id_autor.eq.${idKorisnik},id_objava.in.(${idPutovanja.join(",")})`);
  } else {
    upit = upit.eq("id_autor", idKorisnik);
  }

  //najnovija zavrsena putovanja prikazuju se prva
  const putovanja = await izvrsi(upit.order("check_out", {ascending: false}));
  return putovanja;
}

//Dohvat suputnika koje korisnik moze ocjenjivati
export async function dohvatiSuputnike(db, idKorisnik, idObjava) {
  const danas = danasnjiDatum();
  const objava = await izvrsi(
    db.from("OBJAVA")
      .select("id_objava, status_objave, check_out")
      .eq("id_objava", idObjava)
      .eq("status_objave", "dogovorena")
      .lt("check_out", danas)
      .maybeSingle()
  );

  if(!objava) return null;

  const razgovor = await izvrsi(
    db.from("RAZGOVOR")
      .select(`
        id_razgovor,
        sudionici:SUGOVORNIK (
          id_sugovornik,
          korisnik:KORISNIK (
            ime,
            prezime,
            profilna_slika_url
          )
        )
      `)
      .eq("id_objava", idObjava)
      .eq("razgovor_tip", "grupni")
      .maybeSingle()
  );

  if(!razgovor) return null;

  //Je li prijavljeni korisnik sudionik razgovora
  const sudjeluje = razgovor.sudionici.some((clan) => clan.id_sugovornik === idKorisnik);
  if(!sudjeluje) return null;

  const recenzije = await izvrsi(
    db.from("RECENZIJA")
      .select("id_primatelj")
      .eq("id_objava", idObjava)
      .eq("id_autor", idKorisnik)
  );

  //vec ocijenjeni suputnici
  const ocijenjeni = new Set(recenzije.map((recenzija) => recenzija.id_primatelj));
  const suputnici = razgovor.sudionici
    .filter((clan) => clan.id_sugovornik !== idKorisnik)
    .map((clan) => ({
      id_korisnik: clan.id_sugovornik,
      ime: clan.korisnik?.ime ||"",
      prezime: clan.korisnik?.prezime || "",
      profilna_slika_url: clan.korisnik?.profilna_slika_url || "",
      ocijenjen: ocijenjeni.has(clan.id_sugovornik)
    }));
    return suputnici;
}

//Spremanje recenzije suputnika
export async function spremiRecenziju(db, idAutor, idObjava, idPrimatelj, ocjena, komentar) {
  const suputnici = await dohvatiSuputnike(db, idAutor, idObjava);
  if(!suputnici) return null;

  const suputnik = suputnici.find((osoba) => osoba.id_korisnik === idPrimatelj);
  if(!suputnik) return null;
  if(suputnik.ocijenjen) {
    return { vecOcijenjen: true };
  }

  await izvrsi(
    db.from("RECENZIJA").insert({
      id_autor: idAutor,
      id_primatelj: idPrimatelj,
      id_objava: idObjava,
      ocjena,
      komentar: komentar || null
    })
  );
  return {uspjeh: true};
}

//Dohvat svih dostupnih tagova
export function dohvatiTagove(db) {
  return izvrsi(
    db.from("TAG")
      .select("id_tag, ime_tag"),
  );
}

//Dodavanje taga na profil korisnika
export async function dodajTag(db, id, tagId) {
  // Provjera postoji li odabrani tag u bazi
  const tag = await izvrsi(
    db.from("TAG")
      .select("id_tag, ime_tag")
      .eq("id_tag", tagId)
      .maybeSingle(),
  );

  if (!tag) return null;

  //Povezivanje taga s prijavljenim korisnikom
  await izvrsi(
    db.from("KORISNIK_TAGOVI")
      .insert({
        id_korisnik: id,
        id_tag: tag.id_tag,
      }),
  );

  return tag;
}

//Brisanje taga s profila prijavljenog korisnika
export function obrisiTag(db, id, tagId) {
  return izvrsi(
    db.from("KORISNIK_TAGOVI")
      .delete()
      .eq("id_korisnik", id)
      .eq("id_tag", tagId),
  );
}

//Uklanjanje nepotrebnih razmaka iz unesenog teksta
function tekst(vrijednost) {
  return typeof vrijednost === "string" ? vrijednost.trim() : "";
}

//Priprema i provjera podataka iz obrasca za uređivanje profila
export function pripremiPodatke(forma) {
  const ime = tekst(forma.profilIme);
  const prezime = tekst(forma.profilPrezime);
  const mjesto_stanovanja = tekst(forma.profilLokacija);
  const opis = tekst(forma.profilOpis);

  if (!ime || !prezime || !mjesto_stanovanja) {
    return null;
  }

  return {
    ime,
    prezime,
    mjesto_stanovanja,
    opis,
  };
}

// Ažuriranje podataka korisničkog profila
export async function azurirajProfil(
  db,
  id,
  podaci,
  slika,
  ukloniSliku = false,
) {
  const promjene = { ...podaci };
  const putanja = `${id}/profilna`;

  // Spremanje nove profilne slike
  if (slika) {
    const spremnik = db.storage.from("profilne slike");

    await izvrsi(
      spremnik.upload(putanja, slika.buffer, {
        contentType: slika.mimetype,
        upsert: true,
      }),
    );

    const url = spremnik.getPublicUrl(putanja).data.publicUrl;

    // Dodavanje vremenske oznake radi osvježavanja slike
    promjene.profilna_slika_url = `${url}?v=${Date.now()}`;
  }

  // Uklanjanje profilne slike
  else if (ukloniSliku) {
    promjene.profilna_slika_url = null;
  }

  // Ažuriranje podataka prijavljenog korisnika
  const zapis = await izvrsi(
    db.from("KORISNIK")
      .update(promjene)
      .eq("id_korisnik", id)
      .select("id_korisnik")
      .maybeSingle(),
  );

  // Brisanje fotografije iz Storagea nakon uspješnog ažuriranja
  if (zapis && ukloniSliku && !slika) {
    try {
      await izvrsi(
        db.storage.from("profilne slike").remove([putanja]),
      );
    } catch (error) {
      console.error("Brisanje profilne slike nije uspjelo:", error.message);
    }
  }

  return zapis;
}

// ---------------- Odluka o putovanju ----------------

// Statusi objave u kojima autor još može odlučiti o putovanju
const STATUSI_ZA_ODLUKU = ["otvorena", "popunjena", "ceka_odluku"];

// Podaci potrebni za sučelje odluke: broj sudionika i nova cijena po osobi.
// Vraća { uspjeh, status, poruka } ili { uspjeh: true, pregled }.
export async function dohvatiPregledOdluke(db, idKorisnik, idObjava) {
  const objava = await izvrsi(
    db.from("OBJAVA")
      .select("id_objava, id_autor, ukupna_cijena, ukupni_kapacitet, status_objave")
      .eq("id_objava", idObjava)
      .maybeSingle(),
  );

  if (!objava || objava.id_autor !== idKorisnik) {
    return { uspjeh: false, status: 404, poruka: "Objava nije pronađena." };
  }

  const zahtjevi = await izvrsi(
    db.from("ZAHTJEV_ZA_PRIDRUZIVANJE")
      .select("status_zahtjeva")
      .eq("id_objava", idObjava)
      .in("status_zahtjeva", ["prihvacen", "na_cekanju"]),
  );

  const brojPrihvacenih = zahtjevi.filter((z) => z.status_zahtjeva === "prihvacen").length;
  const brojNaCekanju = zahtjevi.length - brojPrihvacenih;

  return {
    uspjeh: true,
    pregled: {
      status: objava.status_objave,
      mozeOdluciti: STATUSI_ZA_ODLUKU.includes(objava.status_objave),
      ukupnoCenti: Math.round(Number(objava.ukupna_cijena) * 100),
      kapacitet: objava.ukupni_kapacitet,
      // Autor + prihvaćeni suputnici
      brojSudionika: 1 + brojPrihvacenih,
      brojNaCekanju,
    },
  };
}

// Poruke i HTTP statusi za greške iz funkcije odluci_o_putovanju
const GRESKE_ODLUKE = { CS400: 400, CS403: 403, CS409: 409 };

// Provođenje odluke ("nastavi" ili "otkazi") jednom transakcijom u bazi.
export async function donesiOdlukuOPutovanju(db, idObjava, odluka) {
  if (!["nastavi", "otkazi"].includes(odluka)) {
    return { uspjeh: false, status: 400, poruka: "Nepoznata odluka o putovanju." };
  }

  const { data, error } = await db.rpc("odluci_o_putovanju", {
    p_id_objava: idObjava,
    p_odluka: odluka,
  });

  if (error) {
    const status = GRESKE_ODLUKE[error.code];
    if (status) return { uspjeh: false, status, poruka: error.message };
    // Greška iz okidača za grupu i troškove (npr. neusklađeni članovi grupe)
    if (error.code === "P0001") {
      return { uspjeh: false, status: 409, poruka: error.message };
    }
    throw error;
  }

  return {
    uspjeh: true,
    status: data,
    poruka: odluka === "nastavi"
      ? "Putovanje je potvrđeno. Sudionici su dodani u grupni razgovor."
      : "Putovanje je otkazano.",
  };
}

//prihvacanje ili odbijanje zahtjeva
export async function obradiPristigliZahtjev(db, idKorisnik, idZahtjev, noviStatus){
  //provjera dopustenih statusa
  if(!["prihvacen", "odbijen"].includes(noviStatus)){
    return {
      uspjeh: false,
      status: 400,
      poruka: "Neispravan status zahtjeva."
    };
  }

  //dohvat zahtjeva za pridruzivanje
  const zahtjev = await izvrsi(
    db.from("ZAHTJEV_ZA_PRIDRUZIVANJE")
      .select("id_zahtjev, id_objava, status_zahtjeva")
      .eq("id_zahtjev", idZahtjev)
      .maybeSingle());
  
  if(!zahtjev) {
    return {
      uspjeh: false,
      status: 404, 
      poruka: "Zahtjev nije pronađen."
    }
  }

  //dohvat objave kojoj pripada zahtjev
  const objava = await izvrsi(
    db.from("OBJAVA")
      .select("id_objava, id_autor, preostalih_mjesta")
      .eq("id_objava", zahtjev.id_objava)
      .maybeSingle()
  );

  if(!objava || objava.id_autor !== idKorisnik){
    return {
      uspjeh: false,
      status: 403,
      poruka: "Nemate pravo obraditi ovaj zahtjev."
    };
  }

  //sprjecavanje ponovne obrade tog zahtjeva
  if(zahtjev.status_zahtjeva !== "na_cekanju"){
    return {
      uspjeh: false,
      status: 409, 
      poruka: "Zahtjev je već obrađen ili povučen."
    };
  }

  //provjera slobodnih mjesta prije prihvacanja
  if(noviStatus === "prihvacen" && objava.preostalih_mjesta <= 0){
    return {
      uspjeh: false,
      status: 409,
      poruka: "Nema više slobodnih mjesta."
    };
  }

  //azuriranje statusa zahtjeva
  const azuriraniZahtjev = await izvrsi(
    db.from("ZAHTJEV_ZA_PRIDRUZIVANJE")
      .update({status_zahtjeva: noviStatus})
      .eq("id_zahtjev", idZahtjev)
      .eq("id_objava", objava.id_objava)
      .eq("status_zahtjeva", "na_cekanju")
      .select("id_zahtjev, id_objava, status_zahtjeva")
      .maybeSingle()
  );

  if(!azuriraniZahtjev){
    return {
      uspjeh: false,
      status: 409,
      poruka: "Zahtjev više nije dostupan za obradu."
    };
  }

  //dohvat azuriranog broja slobodnih mjesta
  const azuriranaObjava = await izvrsi(
    db.from("OBJAVA")
      .select("preostalih_mjesta")
      .eq("id_objava", objava.id_objava)
      .single()
  );

  return {
    uspjeh: true,
    zahtjev: azuriraniZahtjev,
    preostalihMjesta: azuriranaObjava.preostalih_mjesta,
    poruka: noviStatus === "prihvacen" ? "Zahtjev je uspješno prihvaćen." : "Zahtjev je uspješno odbijen."
  };

}
