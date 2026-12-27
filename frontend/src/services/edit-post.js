// Elementi galerije fotografija
const galerijaObjave = document.getElementById("galerijaObjave");
const slikeSmjestaja = document.getElementById("slikeSmjestaja");
const dodajSlikeObjave = document.getElementById("dodajSlikeObjave");
const ukloniSlikuObjave = document.getElementById("ukloniSlikuObjave");
const uklonjeneSlike = document.getElementById("uklonjeneSlike");
const praznaGalerija = document.getElementById("praznaGalerija");

const brojac = galerijaObjave.querySelector(".galerijaBrojac");
const strelice = galerijaObjave.querySelectorAll(".galerijaStrelica");

const errorAlert = document.getElementById("errorAlert");
const editPostForm = document.getElementById("editPostForm");

// Nove fotografije koje još nisu spremljene
const noveSlike = new Map();

const slikeZaBrisanje = new Set();
const maksimalanBrojSlika = 10;
const maksimalnaVelicina = 4 * 1024 * 1024;

// Prikaz poruke o pogrešci
function prikaziGresku(poruka) {
  errorAlert.textContent = poruka;
  errorAlert.hidden = false;
  errorAlert.scrollIntoView({ behavior: "smooth" });
}

// Uklanjanje prethodne poruke o pogrešci
function sakrijGresku() {
  errorAlert.textContent = "";
  errorAlert.hidden = true;
}

// Ažuriranje prikaza galerije
function azurirajGaleriju(indeks = 0) {
  const slike = galerijaObjave.querySelectorAll(".galerijaSlika");
  praznaGalerija.hidden = slike.length > 0;

  // Prikaz strelica samo ako postoji više fotografija
  strelice.forEach((strelica) => {
    strelica.hidden = slike.length <= 1;
  });

  // Skrivanje brojača i gumba za uklanjanje ako nema slika
  brojac.hidden = slike.length === 0;
  ukloniSlikuObjave.hidden = slike.length === 0;

  // Onemogućavanje dodavanja nakon dosegnutog ograničenja
  dodajSlikeObjave.disabled = slike.length >= maksimalanBrojSlika;

  if (slike.length === 0) return;
  indeks = Math.max(0, Math.min(indeks, slike.length - 1));

  // Prikaz samo odabrane fotografije
  slike.forEach((slika, i) => {
    slika.classList.toggle("aktivna", i === indeks);
  });

  // Ažuriranje brojača
  brojac.textContent = `${indeks + 1} / ${slike.length}`;
}

// Otvaranje prozora za odabir fotografija
dodajSlikeObjave.addEventListener("click", () => {
  slikeSmjestaja.click();
});

// Dodavanje novih fotografija u galeriju
slikeSmjestaja.addEventListener("change", () => {
  sakrijGresku();
  const datoteke = Array.from(slikeSmjestaja.files);

  // Omogućavanje ponovnog odabira iste datoteke
  slikeSmjestaja.value = "";

  if (datoteke.length === 0) return;
  const postojeceSlike = galerijaObjave.querySelectorAll(".galerijaSlika");

  // Provjera ukupnog broja fotografija
  if (postojeceSlike.length + datoteke.length > maksimalanBrojSlika) {
    prikaziGresku("Moguće je dodati najviše 10 fotografija.");
    return;
  }

  // Provjera formata i veličine svih odabranih fotografija
  for (const datoteka of datoteke) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(datoteka.type)) {
      prikaziGresku("Dozvoljene su samo JPG, PNG i WEBP fotografije.");
      return;
    }

    if (datoteka.size > maksimalnaVelicina) {
      prikaziGresku("Veličina pojedine fotografije ne smije biti veća od 4 MB.");
      return;
    }
  }

  // Stvaranje privremenog prikaza novih fotografija
  datoteke.forEach((datoteka) => {
    const privremeniUrl = URL.createObjectURL(datoteka);
    const slika = document.createElement("img");
    slika.src = privremeniUrl;
    slika.alt = "Fotografija smještaja";
    slika.className = "galerijaSlika";

    // Povezivanje privremenog URL-a s datotekom
    noveSlike.set(privremeniUrl, datoteka);

    galerijaObjave.insertBefore(slika, praznaGalerija);
  });

  // Prikaz prve novododane fotografije
  azurirajGaleriju(postojeceSlike.length);
  provjeriPromjene();
});

// Uklanjanje trenutno prikazane fotografije
ukloniSlikuObjave.addEventListener("click", () => {
  sakrijGresku();
  const slike = Array.from(
    galerijaObjave.querySelectorAll(".galerijaSlika"),
  );

  const aktivnaSlika = galerijaObjave.querySelector(
    ".galerijaSlika.aktivna",
  );

  if (!aktivnaSlika) return;
  const indeks = slike.indexOf(aktivnaSlika);

  if (aktivnaSlika.dataset.id) {
    // Fotografija koja već postoji u bazi
    slikeZaBrisanje.add(aktivnaSlika.dataset.id);
    uklonjeneSlike.value = JSON.stringify(
      Array.from(slikeZaBrisanje),
    );
  } else {
    // Nova fotografija koja još nije spremljena
    noveSlike.delete(aktivnaSlika.src);
    URL.revokeObjectURL(aktivnaSlika.src);
  }

  aktivnaSlika.remove();
  // Prikaz sljedeće dostupne fotografije
  azurirajGaleriju(indeks);
  provjeriPromjene();
});

// Dodavanje novih fotografija u podatke obrasca pri slanju
editPostForm.addEventListener("formdata", (event) => {
  event.formData.delete("slikeSmjestaja");
  noveSlike.forEach((datoteka) => {
    event.formData.append("slikeSmjestaja", datoteka);
  });
});

// Početni prikaz galerije
azurirajGaleriju();

// Elementi za upravljanje tagovima objave
const unosTaga = document.getElementById("unosTaga");
const ponudeniTagovi = document.getElementById("ponudeniTagovi");
const dodajTagObjave = document.getElementById("dodajTagObjave");
const tagoviObjave = document.getElementById("tagoviObjave");
const odabraniTagovi = document.getElementById("odabraniTagovi");
const noviTagoviPolje = document.getElementById("noviTagovi");

// Svi dostupni tagovi iz baze
let dostupniTagovi = [];

// Identifikatori trenutno odabranih tagova
const odabraniTagoviIds = new Set(
  JSON.parse(odabraniTagovi.value).map(String),
);

// Nazivi novih tagova kojih još nema u bazi (stvara ih backend pri spremanju)
const noviTagovi = new Map(); // ključ: naziv malim slovima, vrijednost: naziv

// Isto pravilo kao na backendu: slova, brojke, razmak i crtica
const ispravanTag = /^[\p{L}\p{N}](?:[\p{L}\p{N} -]*[\p{L}\p{N}])?$/u;

// Dohvat svih dostupnih tagova
async function ucitajTagove() {
  try {
    const odgovor = await fetch("/profile/tags");

    if (!odgovor.ok) {
      throw new Error("Dohvat tagova nije uspio.");
    }

    const rezultat = await odgovor.json();
    dostupniTagovi = rezultat.tagovi;

    azurirajPonudeneTagove();
  } catch (error) {
    console.error("Greška pri dohvaćanju tagova:", error);
    prikaziGresku("Nije moguće učitati dostupne tagove.");
  }
}

// Ažuriranje popisa ponuđenih tagova
function azurirajPonudeneTagove() {
  ponudeniTagovi.replaceChildren();

  dostupniTagovi.forEach((tag) => {
    // Već odabrane tagove ne nudimo ponovno
    if (odabraniTagoviIds.has(String(tag.id_tag))) return;

    const opcija = document.createElement("option");
    opcija.value = tag.ime_tag.trim();

    ponudeniTagovi.appendChild(opcija);
  });
}

// Ažuriranje skrivenog polja koje se šalje backendu
function azurirajOdabraneTagove() {
  odabraniTagovi.value = JSON.stringify(
    Array.from(odabraniTagoviIds),
  );
  noviTagoviPolje.value = JSON.stringify(Array.from(noviTagovi.values()));
  azurirajPonudeneTagove();
  provjeriPromjene();
}

// Dodavanje taga na objavu
function dodajNoviTag() {
  sakrijGresku();

  const naziv = unosTaga.value.trim().replace(/\s+/g, " ");
  if (!naziv) return;

  if (!ispravanTag.test(naziv)) {
    prikaziGresku("Tag smije sadržavati samo slova, brojke, razmak i crticu.");
    return;
  }

  const kljuc = naziv.toLocaleLowerCase("hr");

  // Pronalaženje taga među postojećima; ako ga nema, dodaje se kao novi
  const tag = dostupniTagovi.find(
    (tag) => tag.ime_tag.trim().toLocaleLowerCase("hr") === kljuc,
  );

  // Provjera postoji li tag već na objavi
  if ((tag && odabraniTagoviIds.has(String(tag.id_tag))) || noviTagovi.has(kljuc)) {
    prikaziGresku("Odabrani tag već je dodan.");
    return;
  }

  // Stvaranje elementa za prikaz taga
  const noviTag = document.createElement("span");
  noviTag.className = "tagObjave";

  if (tag) {
    odabraniTagoviIds.add(String(tag.id_tag));
    noviTag.dataset.id = tag.id_tag;
    noviTag.textContent = tag.ime_tag.trim();
  } else {
    noviTagovi.set(kljuc, naziv);
    noviTag.dataset.novi = kljuc;
    noviTag.textContent = naziv;
  }

  // Gumb za uklanjanje taga
  const gumb = document.createElement("button");

  gumb.type = "button";
  gumb.className = "ukloniTagObjave";
  gumb.textContent = "×";
  gumb.setAttribute("aria-label", `Ukloni ${noviTag.textContent}`);

  noviTag.appendChild(gumb);
  tagoviObjave.appendChild(noviTag);

  // Ažuriranje podataka obrasca
  azurirajOdabraneTagove();

  unosTaga.value = "";
  unosTaga.focus();
}

dodajTagObjave.addEventListener("click", dodajNoviTag);

// Dodavanje taga pritiskom na Enter
unosTaga.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    dodajNoviTag();
  }
});

// Uklanjanje taga s objave
tagoviObjave.addEventListener("click", (event) => {
  const gumb = event.target.closest(".ukloniTagObjave");
  if (!gumb) return;

  sakrijGresku();
  
  const tag = gumb.closest(".tagObjave");
  if (tag.dataset.novi) {
    noviTagovi.delete(tag.dataset.novi);
  } else {
    odabraniTagoviIds.delete(tag.dataset.id);
  }
  tag.remove();
  
  azurirajOdabraneTagove();
});

// Učitavanje dostupnih tagova pri otvaranju stranice
ucitajTagove();

// Gumb za spremanje izmjena
const spremiPromjene = editPostForm.querySelector(".submitGumb");

let spremanjeUTijeku = false;

// Dohvat trenutnih vrijednosti polja obrasca
function dohvatiStanjeObrasca() {
  return JSON.stringify({
    datumDolaska: document.getElementById("datumDolaska").value,
    datumOdlaska: document.getElementById("datumOdlaska").value,
    ukupnaCijena: document.getElementById("ukupnaCijena").value,
    brojOsoba: document.getElementById("brojOsoba").value,
    krajnjiRok: document.getElementById("krajnjiRok").value,
    vanjskiOglas: document.getElementById("vanjskiOglas").value.trim(),
    opis: document.getElementById("opis").value.trim(),
    tagovi: Array.from(odabraniTagoviIds).sort(),
    noviTagovi: Array.from(noviTagovi.keys()).sort()
  });
}

// Početno stanje obrasca pri otvaranju stranice
const pocetnoStanje = dohvatiStanjeObrasca();

// Provjera postoje li nespremljene izmjene
function provjeriPromjene() {
  const promijenjeniPodaci = pocetnoStanje !== dohvatiStanjeObrasca();
  const promijenjeneSlike = noveSlike.size > 0 || slikeZaBrisanje.size > 0;
  spremiPromjene.disabled = spremanjeUTijeku || (!promijenjeniPodaci && !promijenjeneSlike);
}

// Praćenje promjena u poljima obrasca
editPostForm.addEventListener("input", provjeriPromjene);
editPostForm.addEventListener("change", provjeriPromjene);
// Spremanje izmjena objave
editPostForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (spremanjeUTijeku || spremiPromjene.disabled) return;

  sakrijGresku();

  spremanjeUTijeku = true;
  spremiPromjene.disabled = true;
  spremiPromjene.textContent = "Spremanje...";

  try {
    // Priprema podataka obrasca i novih fotografija
    const podaci = new FormData(editPostForm);

    const odgovor = await fetch(editPostForm.action, {
      method: "POST",
      body: podaci
    });

    const rezultat = await odgovor.json();
    if (!odgovor.ok || !rezultat.uspjeh) {
      prikaziGresku(rezultat.poruka || "Spremanje izmjena nije uspjelo.");
      return;
    }

    // Povratak na profil nakon uspješnog spremanja
    window.location.href = "/profile";
  } catch (error) {
    console.error("Greška pri spremanju objave:", error);
    prikaziGresku("Došlo je do pogreške pri spremanju objave.");
  } finally {
    spremanjeUTijeku = false;
    spremiPromjene.textContent = "Spremi promjene";
    provjeriPromjene();
  }
});

// Usklađivanje maksimalnog roka prijave s datumom dolaska
const datumDolaska = document.getElementById("datumDolaska");
const krajnjiRok = document.getElementById("krajnjiRok");

// Rok za prijavu može biti najkasnije dan prije dolaska
function danPrije(datum) {
    const d = new Date(`${datum}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
}

datumDolaska.addEventListener("change", () => {
    krajnjiRok.max = datumDolaska.value ? danPrije(datumDolaska.value) : "";
});