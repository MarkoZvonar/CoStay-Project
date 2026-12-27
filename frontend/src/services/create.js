// Današnji datum kao "YYYY-MM-DD" po lokalnom vremenu korisnika
function danasnjiDatum() {
  const sada = new Date();
  const mjesec = String(sada.getMonth() + 1).padStart(2, "0");
  const dan = String(sada.getDate()).padStart(2, "0");
  return `${sada.getFullYear()}-${mjesec}-${dan}`;
}

// Datumi u prošlosti ne mogu se odabrati u kalendaru
for (const id of ["datumDolaska", "datumOdlaska", "krajnjiRok"]) {
  document.getElementById(id).min = danasnjiDatum();
}

// Dan prije zadanog datuma ("YYYY-MM-DD")
function danPrije(datum) {
  const d = new Date(`${datum}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// Rok za prijavu u kalendaru može biti najkasnije dan prije dolaska
const poljeDolaska = document.getElementById("datumDolaska");
poljeDolaska.addEventListener("change", () => {
  document.getElementById("krajnjiRok").max = poljeDolaska.value
    ? danPrije(poljeDolaska.value)
    : "";
});

// ---------------- Fotografije smještaja ----------------
const galerijaObjave = document.getElementById("galerijaObjave");
const odabirSlika = document.getElementById("slikeSmjestaja");
const dodajSlikeObjave = document.getElementById("dodajSlikeObjave");
const ukloniSlikuObjave = document.getElementById("ukloniSlikuObjave");
const praznaGalerija = document.getElementById("praznaGalerija");
const brojacSlika = galerijaObjave.querySelector(".galerijaBrojac");
const strelice = galerijaObjave.querySelectorAll(".galerijaStrelica");

const MAKS_SLIKA = 10;
const MAKS_VELICINA = 4 * 1024 * 1024;
const DOZVOLJENI_FORMATI = ["image/jpeg", "image/png", "image/webp"];

// Odabrane fotografije, redom kojim su prikazane: privremeni URL -> datoteka
const odabraneSlike = new Map();

// Ažuriranje prikaza galerije
function azurirajGaleriju(indeks = 0) {
  const slike = galerijaObjave.querySelectorAll(".galerijaSlika");
  praznaGalerija.hidden = slike.length > 0;
  strelice.forEach((strelica) => {
    strelica.hidden = slike.length <= 1;
  });
  brojacSlika.hidden = slike.length === 0;
  ukloniSlikuObjave.hidden = slike.length === 0;
  dodajSlikeObjave.disabled = slike.length >= MAKS_SLIKA;

  if (slike.length === 0) return;
  indeks = Math.max(0, Math.min(indeks, slike.length - 1));
  slike.forEach((slika, i) => {
    slika.classList.toggle("aktivna", i === indeks);
  });
  brojacSlika.textContent = `${indeks + 1} / ${slike.length}`;
}

dodajSlikeObjave.addEventListener("click", () => odabirSlika.click());

// Dodavanje odabranih fotografija u galeriju
odabirSlika.addEventListener("change", () => {
  sakrijGresku();
  const datoteke = Array.from(odabirSlika.files);
  // Omogućava ponovni odabir iste datoteke
  odabirSlika.value = "";
  if (datoteke.length === 0) return;

  if (odabraneSlike.size + datoteke.length > MAKS_SLIKA) {
    prikaziGresku(`Moguće je dodati najviše ${MAKS_SLIKA} fotografija.`);
    return;
  }
  for (const datoteka of datoteke) {
    if (!DOZVOLJENI_FORMATI.includes(datoteka.type)) {
      prikaziGresku("Dozvoljene su samo JPG, PNG i WEBP fotografije.");
      return;
    }
    if (datoteka.size > MAKS_VELICINA) {
      prikaziGresku("Fotografija ne smije biti veća od 4 MB.");
      return;
    }
  }

  const prviNoviIndeks = odabraneSlike.size;
  datoteke.forEach((datoteka) => {
    const privremeniUrl = URL.createObjectURL(datoteka);
    const slika = document.createElement("img");
    slika.src = privremeniUrl;
    slika.alt = "Fotografija smještaja";
    slika.className = "galerijaSlika";
    odabraneSlike.set(privremeniUrl, datoteka);
    galerijaObjave.insertBefore(slika, praznaGalerija);
  });

  // Prikaz prve novododane fotografije
  azurirajGaleriju(prviNoviIndeks);
});

// Uklanjanje trenutno prikazane fotografije
ukloniSlikuObjave.addEventListener("click", () => {
  sakrijGresku();
  const slike = Array.from(galerijaObjave.querySelectorAll(".galerijaSlika"));
  const aktivnaSlika = galerijaObjave.querySelector(".galerijaSlika.aktivna");
  if (!aktivnaSlika) return;

  const indeks = slike.indexOf(aktivnaSlika);
  odabraneSlike.delete(aktivnaSlika.src);
  URL.revokeObjectURL(aktivnaSlika.src);
  aktivnaSlika.remove();
  azurirajGaleriju(indeks);
});

azurirajGaleriju();

// ---------------- Poruke o greškama ----------------
function prikaziGresku(poruka) {
  const errorAlert = document.getElementById("errorAlert");
  if (!errorAlert) {
    alert(poruka);
    return;
  }
  errorAlert.textContent = poruka;
  errorAlert.style.display = "block";
  errorAlert.scrollIntoView({ behavior: "smooth" });
}

function sakrijGresku() {
  const errorAlert = document.getElementById("errorAlert");
  if (!errorAlert) return;
  errorAlert.style.display = "none";
  errorAlert.textContent = "";
}

// Provjera oznaka odvojenih zarezom; vraća poruku o grešci ili null
function provjeriTagove(tekst) {
  const ispravanTag = /^[\p{L}\p{N}](?:[\p{L}\p{N} -]*[\p{L}\p{N}])?$/u;

  for (const sirovi of (tekst || "").split(",")) {
    const tag = sirovi.trim().replace(/\s+/g, " ");
    if (!tag) continue;
    if (!ispravanTag.test(tag)) {
      return `Oznaka "${tag.slice(0, 40)}" smije sadržavati samo slova, brojke, razmak i crticu.`;
    }
  }
  return null;
}

// Iste provjere kao na backendu (backend/src/utils/postValidation.js).
// Vraća poruku o grešci ili null ako je sve ispravno.
function provjeriPodatke(podaci) {
  const danas = danasnjiDatum();

  // Lokacija
  if (!podaci.lokacija || !podaci.latitude || !podaci.longitude) {
    return "Odaberite lokaciju putem tražilice ili klikom na kartu.";
  }

  // Datumi
  if (!podaci.datumDolaska || !podaci.datumOdlaska || !podaci.krajnjiRok) {
    return "Unesite datum dolaska, datum odlaska i rok za prijavu.";
  }
  if (podaci.datumDolaska < danas) {
    return "Datum dolaska ne smije biti u prošlosti.";
  }
  if (podaci.datumOdlaska <= podaci.datumDolaska) {
    return "Datum odlaska mora biti nakon datuma dolaska.";
  }
  if (podaci.krajnjiRok < danas) {
    return "Rok za prijavu ne smije biti u prošlosti.";
  }
  if (podaci.krajnjiRok >= podaci.datumDolaska) {
    return "Rok za prijavu mora biti prije datuma dolaska.";
  }

  // Cijena
  const cijena = String(podaci.ukupnaCijena ?? "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cijena)) {
    return "Ukupna cijena mora biti broj s najviše dvije decimale.";
  }
  if (!(Number(cijena) > 0)) {
    return "Ukupna cijena mora biti veća od 0.";
  }

  // Broj osoba
  const brojOsoba = String(podaci.brojOsoba ?? "").trim();
  if (!/^\d+$/.test(brojOsoba) || Number(brojOsoba) < 2) {
    return "Ukupan broj osoba mora biti cijeli broj, najmanje 2.";
  }

  // Poveznica na smještaj (nije obavezna)
  const poveznica = (podaci.vanjskiOglas || "").trim();
  if (poveznica) {
    try {
      const url = new URL(poveznica);
      if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".")) {
        throw new Error();
      }
    } catch {
      return "Unesite ispravnu poveznicu na smještaj (https://...).";
    }
  }

  // Oznake
  const greskaTagova = provjeriTagove(podaci.tagovi);
  if (greskaTagova) return greskaTagova;

  // Opis
  if (!(podaci.opis || "").trim()) {
    return "Opis objave je obavezan.";
  }

  return null;
}

let spremanjeUTijeku = false;

document.getElementById("createForm").addEventListener("submit", async (e) => {
  e.preventDefault(); // Sprječava standardno osvježavanje stranice
  if (spremanjeUTijeku) return;

  sakrijGresku();

  const formData = new FormData(e.target);
  const podaci = Object.fromEntries(formData.entries());

  // Validacija na frontendu (backend iste stvari provjerava ponovno)
  const greska = provjeriPodatke(podaci);
  if (greska) {
    prikaziGresku("Krivi unos: " + greska);
    return; // Prekida slanje forme
  }

  // Dodavanje odabranih fotografija u podatke forme
  odabraneSlike.forEach((datoteka) => {
    formData.append("slikeSmjestaja", datoteka);
  });

  // Sprječavanje dvostrukog slanja dok se fotografije učitavaju
  const gumb = e.target.querySelector(".submitGumb");
  let preusmjeravanje = false;
  spremanjeUTijeku = true;
  gumb.disabled = true;
  gumb.textContent = "Objavljivanje...";

  try {
    // Bez Content-Type zaglavlja: preglednik sam postavlja multipart granicu
    const response = await fetch("/api/posts", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: formData,
    });

    if (response.redirected) {
      preusmjeravanje = true;
      window.location.href = response.url;
      return;
    }

    const rezultat = await response.json().catch(() => ({}));

    if (response.ok) {
      if (rezultat.upozorenje) alert(rezultat.upozorenje);
      preusmjeravanje = true;
      window.location.href = "/profile";
      return;
    }

    prikaziGresku(
      rezultat.error || rezultat.poruka || "Došlo je do pogreške.",
    );
  } catch (err) {
    console.error("Greška:", err);
    prikaziGresku("Došlo je do pogreške prilikom komunikacije s poslužiteljem.");
  } finally {
    // Gumb ostaje onemogućen dok preglednik otvara drugu stranicu
    if (!preusmjeravanje) {
      spremanjeUTijeku = false;
      gumb.disabled = false;
      gumb.textContent = "Objavi putovanje";
    }
  }
});
