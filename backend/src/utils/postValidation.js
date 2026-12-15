// Provjere podataka za stvaranje objave (POST /api/posts).
// Frontend radi iste provjere radi korisničkog iskustva, ali tek ove
// provjere jamče da se u bazu ne spremi neispravna objava.

// Današnji datum kao "YYYY-MM-DD" u hrvatskoj vremenskoj zoni,
// kako se "danas" ne bi pomaknuo oko ponoći zbog UTC-a.
export function danasnjiDatum(sada = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Zagreb",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(sada);
}

// Ispravan datum u obliku YYYY-MM-DD (npr. odbija 2026-02-30).
function jeIspravanDatum(vrijednost) {
  if (typeof vrijednost !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(vrijednost)) {
    return false;
  }
  const datum = new Date(`${vrijednost}T00:00:00Z`);
  return (
    !Number.isNaN(datum.getTime()) &&
    datum.toISOString().slice(0, 10) === vrijednost
  );
}

// Pretvara vrijednost iz forme u broj; prazan string i null nisu 0.
function uBroj(vrijednost) {
  if (vrijednost === null || vrijednost === undefined) return NaN;
  if (typeof vrijednost === "string" && vrijednost.trim() === "") return NaN;
  return Number(vrijednost);
}

function ocistiTekst(vrijednost) {
  return typeof vrijednost === "string" ? vrijednost.trim() : "";
}

// Provjerava podatke iz forme.
// Vraća { error } s porukom za korisnika ili { podaci } s očišćenim vrijednostima.
export function provjeriObjavu(tijelo, danas = danasnjiDatum()) {
  const lokacija = ocistiTekst(tijelo?.lokacija);
  const drzava = ocistiTekst(tijelo?.drzava);
  const opis = ocistiTekst(tijelo?.opis);
  const { datumDolaska, datumOdlaska, krajnjiRok } = tijelo ?? {};

  if (
    !lokacija ||
    !datumDolaska ||
    !datumOdlaska ||
    !krajnjiRok ||
    !opis ||
    ocistiTekst(String(tijelo?.ukupnaCijena ?? "")) === "" ||
    ocistiTekst(String(tijelo?.brojOsoba ?? "")) === ""
  ) {
    return { error: "Molimo ispunite sva obavezna polja." };
  }

  // Koordinate
  const latitude = uBroj(tijelo.latitude);
  const longitude = uBroj(tijelo.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { error: "Odaberite lokaciju na karti." };
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return { error: "Koordinate lokacije nisu ispravne." };
  }

  // Datumi
  if (
    !jeIspravanDatum(datumDolaska) ||
    !jeIspravanDatum(datumOdlaska) ||
    !jeIspravanDatum(krajnjiRok)
  ) {
    return { error: "Datumi nisu u ispravnom obliku." };
  }
  if (datumDolaska < danas) {
    return { error: "Datum dolaska ne smije biti u prošlosti." };
  }
  if (datumOdlaska <= datumDolaska) {
    return { error: "Datum odlaska mora biti nakon datuma dolaska." };
  }

  // Rok prijave
  if (krajnjiRok < danas) {
    return { error: "Rok za prijavu ne smije biti u prošlosti." };
  }
  if (krajnjiRok > datumDolaska) {
    return { error: "Rok za prijavu ne smije biti nakon datuma dolaska." };
  }

  // Cijena
  const ukupnaCijena = uBroj(tijelo.ukupnaCijena);
  if (!Number.isFinite(ukupnaCijena) || ukupnaCijena <= 0) {
    return { error: "Ukupna cijena mora biti broj veći od 0." };
  }

  // Kapacitet: obrazac traži ukupan broj osoba uključujući autora,
  // pa su potrebne barem 2 osobe (autor + barem jedan suputnik).
  const ukupniKapacitet = uBroj(tijelo.brojOsoba);
  if (!Number.isInteger(ukupniKapacitet) || ukupniKapacitet < 2) {
    return { error: "Ukupan broj osoba mora biti cijeli broj, najmanje 2." };
  }

  return {
    podaci: {
      lokacija,
      drzava: drzava || null,
      latitude,
      longitude,
      datumDolaska,
      datumOdlaska,
      krajnjiRok,
      ukupnaCijena,
      ukupniKapacitet,
      // Autor već zauzima jedno mjesto.
      preostalihMjesta: ukupniKapacitet - 1,
      opis,
    },
  };
}
