// Sučelje u kojem autor odlučuje o putovanju:
// nastavak (s manjom grupom, uz novu cijenu po osobi) ili otkazivanje.

function novacOdluke(centi) {
  return (centi / 100).toLocaleString("hr-HR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
  });
}

// Cijena po osobi u centima; ako se ne dijeli točno, iznosi se razlikuju
// za cent (isto pravilo koristi baza pri stvaranju troškova)
function cijenaPoOsobi(ukupnoCenti, brojOsoba) {
  const poOsobi = ukupnoCenti / brojOsoba;
  return Number.isInteger(poOsobi)
    ? novacOdluke(poOsobi)
    : `${novacOdluke(Math.floor(poOsobi))} ili ${novacOdluke(Math.ceil(poOsobi))}`;
}

function oblikOsoba(broj) {
  const oblik = new Intl.PluralRules("hr").select(broj);
  return `${broj} ${oblik === "few" ? "osobe" : "osoba"}`;
}

function oblikZahtjeva(broj) {
  const oblik = new Intl.PluralRules("hr").select(broj);
  return `${broj} ${{ one: "zahtjev", few: "zahtjeva", other: "zahtjeva" }[oblik]}`;
}

async function posaljiZahtjevOdluke(url, opcije) {
  const odgovor = await fetch(url, { ...opcije, headers: { Accept: "application/json", ...opcije?.headers } });
  if (odgovor.redirected) throw new Error("Ponovno se prijavi.");
  const rezultat = await odgovor.json().catch(() => ({}));
  if (!odgovor.ok || !rezultat.uspjeh) {
    throw new Error(rezultat.poruka || "Došlo je do pogreške. Pokušaj ponovno.");
  }
  return rezultat;
}

// Popunjavanje dijaloga podacima s poslužitelja
function prikaziPregled(prozor, pregled) {
  const status = prozor.querySelector(".odlukaStatus");
  const opcije = prozor.querySelector(".odlukaOpcije");

  prozor.querySelector(".odlukaSudionici").textContent =
    `Sudionici: ${pregled.brojSudionika} od ${pregled.kapacitet}`;

  if (!pregled.mozeOdluciti) {
    status.textContent = "O ovom putovanju je već donesena odluka.";
    opcije.hidden = true;
    return;
  }

  const manjaGrupa = pregled.brojSudionika < pregled.kapacitet;
  const imaSuputnika = pregled.brojSudionika >= 2;

  // Nastavak putovanja
  prozor.querySelector(".odlukaNastaviNaslov").textContent = manjaGrupa
    ? "Nastavi putovanje s manjom grupom"
    : "Potvrdi putovanje";

  const opis = prozor.querySelector(".odlukaNastaviOpis");
  if (!imaSuputnika) {
    opis.textContent =
      "Još nitko nije prihvaćen na ovo putovanje. Za nastavak je potreban barem jedan prihvaćeni suputnik.";
  } else if (manjaGrupa) {
    opis.textContent =
      `Prijavilo se manje osoba od predviđenog (${pregled.brojSudionika} od ${pregled.kapacitet}, uključujući tebe). ` +
      "Ukupna cijena dijeli se na stvarni broj sudionika, pa se cijena po osobi povećava.";
  } else {
    opis.textContent = "Sva mjesta su popunjena. Putovanje se nastavlja s punom grupom.";
  }

  prozor.querySelector(".odlukaStaraCijena").textContent =
    cijenaPoOsobi(pregled.ukupnoCenti, pregled.kapacitet);
  prozor.querySelector(".odlukaNovaCijena").textContent = imaSuputnika
    ? cijenaPoOsobi(pregled.ukupnoCenti, pregled.brojSudionika)
    : "–";
  prozor.querySelector(".odlukaCijene").hidden = !imaSuputnika;

  const naCekanju = prozor.querySelector(".odlukaNaCekanju");
  naCekanju.hidden = !(imaSuputnika && pregled.brojNaCekanju > 0);
  naCekanju.textContent =
    `${oblikZahtjeva(pregled.brojNaCekanju)} na čekanju bit će odbijeno. ` +
    "Ako ih želiš uključiti, prvo ih prihvati u Zahtjevima.";

  const nastavi = prozor.querySelector(".odlukaNastavi");
  prozor.dataset.mozeNastaviti = String(imaSuputnika);
  nastavi.disabled = !imaSuputnika;
  nastavi.textContent = manjaGrupa
    ? `Nastavi s ${oblikOsoba(pregled.brojSudionika)}`
    : "Potvrdi putovanje";

  // Otkazivanje: početno stanje bez dodatne potvrde
  prozor.querySelector(".odlukaPotvrdaOtkazivanja").hidden = true;
  prozor.querySelector(".odlukaOtkazi").hidden = false;

  status.textContent = "";
  status.hidden = true;
  opcije.hidden = false;
}

async function otvoriOdluku(idObjava) {
  const prozor = document.getElementById(`potvrdaPutovanjaProzor-${idObjava}`);
  if (!prozor) return;

  const status = prozor.querySelector(".odlukaStatus");
  status.hidden = false;
  status.textContent = "Učitavanje…";
  prozor.querySelector(".odlukaOpcije").hidden = true;
  prozor.showModal();

  // Podaci se uvijek dohvaćaju ponovno jer se broj prihvaćenih mijenja
  try {
    const pregled = await posaljiZahtjevOdluke(
      `/profile/objave/${encodeURIComponent(idObjava)}/odluka`,
    );
    prikaziPregled(prozor, pregled);
  } catch (error) {
    status.textContent = error.message;
  }
}

async function provediOdluku(prozor, odluka) {
  const gumbi = prozor.querySelectorAll(".odlukaOpcije button");
  const status = prozor.querySelector(".odlukaStatus");
  gumbi.forEach((gumb) => { gumb.disabled = true; });

  try {
    const rezultat = await posaljiZahtjevOdluke(
      `/profile/objave/${encodeURIComponent(prozor.dataset.id)}/odluka`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ odluka }),
      },
    );

    prozor.querySelector(".odlukaOpcije").hidden = true;
    status.hidden = false;
    status.textContent = rezultat.poruka;

    // Osvježavanje profila prikazuje novo stanje objave
    // (dogovoreno putovanje ili uklonjena otkazana objava)
    setTimeout(() => location.reload(), 1200);
  } catch (error) {
    status.hidden = false;
    status.textContent = error.message;
    gumbi.forEach((gumb) => { gumb.disabled = false; });
    // Nastavak ostaje onemogućen ako nema prihvaćenih suputnika
    prozor.querySelector(".odlukaNastavi").disabled = prozor.dataset.mozeNastaviti !== "true";
  }
}

document.addEventListener("click", (event) => {
  // Otvaranje dijaloga s kartice vlastite objave
  const otvori = event.target.closest(".potvrdiPutovanjeGumb");
  if (otvori) {
    // Detalji objave zatvaraju se kako dijalog odluke ne bi bio ispod njih
    otvori.closest("dialog.details[open]")?.close();
    otvoriOdluku(otvori.dataset.id);
    return;
  }

  const prozor = event.target.closest(".potvrdaPutovanjaProzor");
  if (!prozor) return;

  if (event.target.closest(".odlukaNastavi")) {
    provediOdluku(prozor, "nastavi");
  } else if (event.target.closest(".odlukaOtkazi")) {
    // Prvi korak otkazivanja: traži dodatnu potvrdu
    event.target.closest(".odlukaOtkazi").hidden = true;
    const potvrda = prozor.querySelector(".odlukaPotvrdaOtkazivanja");
    potvrda.hidden = false;
    potvrda.querySelector(".odlukaOtkaziOdustani").focus();
  } else if (event.target.closest(".odlukaOtkaziOdustani")) {
    prozor.querySelector(".odlukaPotvrdaOtkazivanja").hidden = true;
    const otkazi = prozor.querySelector(".odlukaOtkazi");
    otkazi.hidden = false;
    otkazi.focus();
  } else if (event.target.closest(".odlukaOtkaziPotvrdi")) {
    provediOdluku(prozor, "otkazi");
  }
});
