// Ažuriranje izgleda gumba ovisno o statusu zahtjeva
function azurirajGumbZahtjeva(gumb, status) {
  gumb.dataset.status = status;

  // Uklanjanje prethodnih stilova
  gumb.classList.remove(
    "zahtjevPoslan",
    "zahtjevPrihvacen",
    "zahtjevOdbijen",
    "zahtjevPovucen",
  );

  switch (status) {
    case "na_cekanju":
      gumb.classList.add("zahtjevPoslan");

      gumb.innerHTML = `
        <span class="tekstNormalno">ZAHTJEV POSLAN</span>
        <span class="tekstHover">POVUCI ZAHTJEV</span>
      `;
      break;

    case "prihvacen":
      gumb.classList.add(
        "zahtjevPoslan",
        "zahtjevPrihvacen",
      );

      gumb.innerHTML = `
        <span class="tekstNormalno">ZAHTJEV PRIHVAĆEN</span>
        <span class="tekstHover">POVUCI ZAHTJEV</span>
      `;
      break;

    case "odbijen":
      gumb.classList.add("zahtjevOdbijen");
      gumb.textContent = "ZAHTJEV ODBIJEN";
      break;

    case "povucen":
      gumb.classList.add("zahtjevPovucen");

      gumb.innerHTML = `
        <span class="tekstNormalno">ZAHTJEV POVUČEN</span>
        <span class="tekstHover">POŠALJI PONOVNO</span>
      `;
      break;

    case "nema":
      gumb.textContent = "POŠALJI ZAHTJEV";
      break;

    default:
      gumb.textContent = "ZAHTJEV NEDOSTUPAN";
  }

  gumb.disabled = ![
    "nema",
    "na_cekanju",
    "prihvacen",
    "povucen",
  ].includes(status);
}

const potvrdaProzor = document.getElementById("potvrdaProzor");
const potvrdaZatvori = document.getElementById("potvrdaZatvori");

// Zatvaranje prozora pritiskom na X
potvrdaZatvori.addEventListener("click", () => {
  potvrdaProzor.close("odustani");
});

// Čekanje korisnikove potvrde povlačenja zahtjeva
function potvrdiPovlacenje() {
  return new Promise((resolve) => {
    potvrdaProzor.returnValue = "odustani";

    potvrdaProzor.addEventListener(
      "close",
      () => {
        resolve(potvrdaProzor.returnValue === "potvrdi");
      },
      { once: true },
    );

    potvrdaProzor.showModal();
  });
}

// Dodavanje objave u Moje zahtjeve nakon uspješnog slanja
function dodajUMojeZahtjeve(gumb) {
  const spremnik = document.getElementById("mojiZahtjevi");
  const idObjava = gumb.dataset.id;

  if (!spremnik) return;

  // Provjera postoji li objava već u Mojim zahtjevima
  const postojeciGumb = spremnik.querySelector(
    `.zahtjevGumb[data-id="${idObjava}"]`,
  );

  if (postojeciGumb) return;

  const kartica = gumb.closest(".kartica");

  if (!kartica) return;

  // Kopiranje kartice objave
  const novaKartica = kartica.cloneNode(true);

  // U Mojim zahtjevima ne prikazujemo gumb za spremanje
  novaKartica.querySelector(".spremiGumb")?.remove();

  // Postavljanje jedinstvenog identifikatora gumba
  const noviGumb = novaKartica.querySelector(".zahtjevGumb");

  noviGumb.id = `zahtjev-mojiZahtjevi-${idObjava}`;

  // Uklanjanje poruke o praznom popisu zahtjeva
  spremnik.querySelector(".postoviPoruka")?.remove();

  spremnik.appendChild(novaKartica);
}
// Obrada zahtjeva za pridruživanje
async function obradiZahtjev(gumb) {
  const idObjava = gumb.dataset.id;
  const status = gumb.dataset.status;

  if (!idObjava || gumb.disabled) return;

  if (!["nema", "povucen", "na_cekanju", "prihvacen"].includes(status)) {
    return;
  }

  const povlacenje =
    status === "na_cekanju" || status === "prihvacen";

  // Potvrda prije povlačenja zahtjeva
  if (povlacenje) {
    const potvrda = await potvrdiPovlacenje();

    if (!potvrda) return;
  }

  // Dohvat svih gumba koji pripadaju istoj objavi
  const gumbi = document.querySelectorAll(
    `.zahtjevGumb[data-id="${idObjava}"]`,
  );

  // Sprječavanje višestrukih klikova
  gumbi.forEach((gumb) => {
    gumb.disabled = true;
  });

  try {
    const odgovor = await fetch(
      `/discover/pridruzi-se/${encodeURIComponent(idObjava)}`,
      {
        method: povlacenje ? "PATCH" : "POST",
      },
    );

    const rezultat = await odgovor.json().catch(() => ({}));

    if (!odgovor.ok || !rezultat.uspjeh) {
      throw new Error(
        rezultat.poruka || "Obrada zahtjeva nije uspjela.",
      );
    }

    // Određivanje novog statusa zahtjeva
    const noviStatus = povlacenje
      ? "povucen"
      : rezultat.zahtjev?.status_zahtjeva || "na_cekanju";

    // Ažuriranje statusa na svim karticama iste objave
    gumbi.forEach((gumb) => {
      azurirajGumbZahtjeva(gumb, noviStatus);
    });

    if (!povlacenje) {
        dodajUMojeZahtjeve(gumb);
    }
  } catch (error) {
    console.error("Greška pri obradi zahtjeva:", error);
  } finally {
    gumbi.forEach((gumb) => {
      gumb.disabled = ![
        "nema",
        "povucen",
        "na_cekanju",
        "prihvacen",
      ].includes(gumb.dataset.status);
    });
  }
}
// Obrada klika na gumb zahtjeva unutar profila
document.addEventListener("click", async (event) => {
  const gumb = event.target.closest(
    ".postoviSekcija .zahtjevGumb[data-id]",
  );

  if (!gumb || gumb.disabled) return;

  await obradiZahtjev(gumb);
});

// Otvaranje dijaloškog prozora s pristiglim zahtjevima
document.addEventListener("click", (event) => {
  const gumb = event.target.closest(".pristigliZahtjeviGumb");

  if (!gumb) return;

  // Dohvat identifikatora odabrane objave
  const idObjava = gumb.dataset.id;

  // Dohvat odgovarajućeg dijaloškog prozora
  const prozor = document.getElementById(
    `zahtjeviProzor-${idObjava}`,
  );

  if (prozor) {
    prozor.showModal();
  }
});