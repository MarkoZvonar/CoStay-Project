// Provjere podataka objave (stvaranje: POST /api/posts, uređivanje: postService).
// Frontend radi iste provjere radi korisničkog iskustva, ali tek ove
// provjere jamče da se u bazu ne spremi neispravna objava.

// Ograničenja koja proizlaze iz baze podataka.
export const OGRANICENJA = Object.freeze({
  drzavaMaks: 99, // baza: CHECK (length(ime_drzave) < 100)
});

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
export function jeIspravanDatum(vrijednost) {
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

// Kontrolni znakovi (osim novog reda i tabulatora) nemaju mjesta u tekstu objave.
const kontrolniZnakovi = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

// ---------------- Provjere pojedinih polja ----------------
// Svaka vraća { error } ili { vrijednost } s očišćenom vrijednošću.

export function provjeriOpis(vrijednost) {
  const opis = ocistiTekst(vrijednost);
  if (!opis) return { error: "Opis objave je obavezan." };
  if (kontrolniZnakovi.test(opis)) {
    return { error: "Opis sadrži nedopuštene znakove." };
  }
  return { vrijednost: opis };
}

export function provjeriCijenu(vrijednost) {
  const tekst = ocistiTekst(String(vrijednost ?? ""));
  // Pozitivan broj s najviše dvije decimale (npr. 500 ili 99.50)
  if (!/^\d+(\.\d{1,2})?$/.test(tekst)) {
    return { error: "Ukupna cijena mora biti broj s najviše dvije decimale." };
  }
  const cijena = Number(tekst);
  if (!(cijena > 0)) {
    return { error: "Ukupna cijena mora biti veća od 0." };
  }
  return { vrijednost: cijena };
}

export function provjeriKapacitet(vrijednost) {
  const tekst = ocistiTekst(String(vrijednost ?? ""));
  const kapacitet = /^\d+$/.test(tekst) ? Number(tekst) : NaN;
  if (!Number.isSafeInteger(kapacitet) || kapacitet < 2) {
    return { error: "Ukupan broj osoba mora biti cijeli broj, najmanje 2." };
  }
  return { vrijednost: kapacitet };
}

// Poveznica na smještaj nije obavezna; ako postoji, mora biti http(s) adresa.
export function provjeriPoveznicu(vrijednost) {
  const poveznica = ocistiTekst(vrijednost);
  if (!poveznica) return { vrijednost: null };
  try {
    const url = new URL(poveznica);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".")) {
      throw new Error();
    }
  } catch {
    return { error: "Unesite ispravnu poveznicu na smještaj (https://...)." };
  }
  return { vrijednost: poveznica };
}

// Oznake (tagovi): tekst odvojen zarezima ili polje tekstova.
// Dopuštena su slova, brojke, razmak i crtica; duplikati se uklanjaju
// bez obzira na velika i mala slova.
const ispravanTag = /^[\p{L}\p{N}](?:[\p{L}\p{N} -]*[\p{L}\p{N}])?$/u;

export function provjeriTagove(vrijednost) {
  let popis;
  if (vrijednost === undefined || vrijednost === null || vrijednost === "") {
    popis = [];
  } else if (typeof vrijednost === "string") {
    popis = vrijednost.split(",");
  } else if (Array.isArray(vrijednost) && vrijednost.every((t) => typeof t === "string")) {
    popis = vrijednost;
  } else {
    return { error: "Oznake nisu u ispravnom obliku." };
  }

  const tagovi = [];
  const vidjeni = new Set();

  for (const sirovi of popis) {
    // Višestruki razmaci svode se na jedan
    const tag = sirovi.trim().replace(/\s+/g, " ");
    if (!tag) continue;

    if (!ispravanTag.test(tag)) {
      return {
        error: `Oznaka "${tag.slice(0, 40)}" smije sadržavati samo slova, brojke, razmak i crticu.`,
      };
    }

    const kljuc = tag.toLocaleLowerCase("hr");
    if (vidjeni.has(kljuc)) continue;
    vidjeni.add(kljuc);
    tagovi.push(tag);
  }

  return { vrijednost: tagovi };
}

// Provjera odnosa datuma koja vrijedi i za stvaranje i za uređivanje.
// Vraća poruku o grešci ili null.
export function provjeriOdnosDatuma({ datumDolaska, datumOdlaska, krajnjiRok }) {
  if (
    !jeIspravanDatum(datumDolaska) ||
    !jeIspravanDatum(datumOdlaska) ||
    !jeIspravanDatum(krajnjiRok)
  ) {
    return "Datumi nisu u ispravnom obliku.";
  }
  if (datumOdlaska <= datumDolaska) {
    return "Datum odlaska mora biti nakon datuma dolaska.";
  }
  // Rok prijave mora isteći prije dana dolaska (isti dan nije dopušten).
  if (krajnjiRok >= datumDolaska) {
    return "Rok za prijavu mora biti prije datuma dolaska.";
  }
  return null;
}

// ---------------- Provjera cijele objave pri stvaranju ----------------
// Vraća { error } s porukom za korisnika ili { podaci } s očišćenim vrijednostima.
export function provjeriObjavu(tijelo, danas = danasnjiDatum()) {
  const lokacija = ocistiTekst(tijelo?.lokacija);
  const drzava = ocistiTekst(tijelo?.drzava);
  const { datumDolaska, datumOdlaska, krajnjiRok } = tijelo ?? {};

  if (
    !lokacija ||
    !datumDolaska ||
    !datumOdlaska ||
    !krajnjiRok ||
    !ocistiTekst(tijelo?.opis) ||
    ocistiTekst(String(tijelo?.ukupnaCijena ?? "")) === "" ||
    ocistiTekst(String(tijelo?.brojOsoba ?? "")) === ""
  ) {
    return { error: "Molimo ispunite sva obavezna polja." };
  }

  // Lokacija
  if (kontrolniZnakovi.test(lokacija)) {
    return { error: "Naziv lokacije nije ispravan." };
  }
  if (drzava.length > OGRANICENJA.drzavaMaks || kontrolniZnakovi.test(drzava)) {
    return { error: "Naziv države nije ispravan." };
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

  // Datumi: nova objava ne smije imati datume u prošlosti
  const greskaDatuma = provjeriOdnosDatuma({ datumDolaska, datumOdlaska, krajnjiRok });
  if (greskaDatuma) return { error: greskaDatuma };
  if (datumDolaska < danas) {
    return { error: "Datum dolaska ne smije biti u prošlosti." };
  }
  if (krajnjiRok < danas) {
    return { error: "Rok za prijavu ne smije biti u prošlosti." };
  }

  // Ostala polja
  const cijena = provjeriCijenu(tijelo.ukupnaCijena);
  if (cijena.error) return cijena;

  // Kapacitet: obrazac traži ukupan broj osoba uključujući autora,
  // pa su potrebne barem 2 osobe (autor + barem jedan suputnik).
  const kapacitet = provjeriKapacitet(tijelo.brojOsoba);
  if (kapacitet.error) return kapacitet;

  const opis = provjeriOpis(tijelo.opis);
  if (opis.error) return opis;

  const poveznica = provjeriPoveznicu(tijelo.vanjskiOglas);
  if (poveznica.error) return poveznica;

  const tagovi = provjeriTagove(tijelo.tagovi);
  if (tagovi.error) return tagovi;

  return {
    podaci: {
      lokacija,
      drzava: drzava || null,
      latitude,
      longitude,
      datumDolaska,
      datumOdlaska,
      krajnjiRok,
      ukupnaCijena: cijena.vrijednost,
      ukupniKapacitet: kapacitet.vrijednost,
      // Autor već zauzima jedno mjesto.
      preostalihMjesta: kapacitet.vrijednost - 1,
      opis: opis.vrijednost,
      bookingUrl: poveznica.vrijednost,
      tagovi: tagovi.vrijednost,
    },
  };
}
