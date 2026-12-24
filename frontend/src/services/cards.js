// Delegiranje događaja vrijedi i za objave učitane tijekom pomicanja.
const popis = document.querySelector(".tijelo, .postoviSekcija");
const ruta = location.pathname.startsWith("/search") ? "/search" : "/discover";

function otvoriDetalje(kartica) {
  const prozor = kartica.querySelector(".details");
  const srce = kartica.querySelector(".spremiGumb");
  const zahtjev = kartica.querySelector(".zahtjevGumb");
  if (zahtjev && !zahtjev.disabled) prikaziStatus(zahtjev);
  if (srce) prozor.querySelector(".line").append(srce);
  prozor.addEventListener(
    "close",
    () => {
      if (srce) kartica.querySelector(".cover").append(srce);
    },
    { once: true },
  );
  prozor.showModal();
  prozor.scrollTop = 0;
}

function prikaziStatus(gumb) {
  const statusi = {
    nema: "Pošalji zahtjev",
    na_cekanju: "Poslan · Povuci zahtjev",
    prihvacen: "Prihvaćen · Povuci zahtjev",
    povucen: "Pošalji ponovno",
    odbijen: "Zahtjev odbijen",
  };
  const status = gumb.dataset.status;
  gumb.textContent = statusi[status] || "Zahtjev nedostupan";
  gumb.disabled = !statusi[status] || status === "odbijen";
  gumb.classList.toggle("zahtjevPoslan", ["prihvacen", "na_cekanju"].includes(status));
}

function potvrdiPovlacenje() {
  const dijalog = document.querySelector("#potvrdaProzor");
  if (!dijalog) return confirm("Želiš li povući zahtjev za pridruživanje?");
  return new Promise((resolve) => {
    dijalog.returnValue = "";
    dijalog.addEventListener("close", () => resolve(dijalog.returnValue === "potvrdi"), { once: true });
    dijalog.showModal();
  });
}

async function potvrdiCijenu(gumb) {
  const ukupnoCenti = Number(gumb.dataset.ukupnoCenti);
  const kapacitet = Number(gumb.dataset.kapacitet);
  if (!Number.isSafeInteger(ukupnoCenti) || ukupnoCenti <= 0 ||
      !Number.isInteger(kapacitet) || kapacitet < 2) {
    throw new Error("Nije moguće provjeriti cijenu. Osvježi stranicu i pokušaj ponovno.");
  }

  const dijalog = document.getElementById("potvrdaCijene");
  const izbor = dijalog.querySelector("input");
  const potvrda = dijalog.querySelector(".potvrdaPrihvati");
  const novac = centi => (centi / 100).toLocaleString("hr-HR", {
    style: "currency", currency: "EUR", minimumFractionDigits: 0,
  });
  // Ako se cijena ne dijeli točno, pojedinačni troškovi mogu se razlikovati za cent.
  const poOsobi = ukupnoCenti / kapacitet;
  dijalog.querySelector("#punaCijena").textContent = Number.isInteger(poOsobi)
    ? novac(poOsobi)
    : novac(Math.floor(poOsobi)) + " ili " + novac(Math.ceil(poOsobi));
  dijalog.querySelector("#manjaGrupa").hidden = kapacitet === 2;
  dijalog.querySelector("#najvisaCijena").textContent = novac(Math.ceil(ukupnoCenti / 2));
  dijalog.querySelector("#tekstSuglasnosti").textContent = kapacitet === 2
    ? "Prihvaćam prikazanu cijenu po osobi."
    : "Prihvaćam mogućnost promjene cijene ovisno o konačnom broju sudionika.";

  dijalog.returnValue = "";
  izbor.checked = false;
  potvrda.disabled = true;
  izbor.onchange = () => { potvrda.disabled = !izbor.checked; };
  await new Promise(resolve => {
    dijalog.addEventListener("close", resolve, { once: true });
    dijalog.showModal();
  });
  if (dijalog.returnValue !== "potvrdi" || !izbor.checked) return null;
  return { prihvacamCijenu: true, ukupnoCenti, kapacitet };
}

async function posalji(gumb, putanja, method, tijelo) {
  const opcije = { method };
  if (tijelo) {
    opcije.headers = { "Content-Type": "application/json" };
    opcije.body = JSON.stringify(tijelo);
  }
  const odgovor = await fetch(ruta + putanja + encodeURIComponent(gumb.dataset.id), opcije);
  if (odgovor.redirected) throw new Error("Ponovno se prijavi.");
  const podaci = await odgovor.json().catch(() => ({}));
  if (!odgovor.ok) throw new Error(podaci.poruka || "Pokušaj ponovno.");
  return podaci;
}

async function spremi(gumb) {
  const spremljeno = gumb.dataset.spremljeno === "true";
  await posalji(gumb, "/spremi/", spremljeno ? "DELETE" : "POST");
  gumb.dataset.spremljeno = String(!spremljeno);
  gumb.classList.toggle("spremljen", !spremljeno);
  gumb.setAttribute("aria-label", spremljeno ? "Spremi objavu" : "Ukloni iz spremljenih");
  prikaziObavijest(spremljeno ? "Uklonjeno iz spremljenih." : "Putovanje je spremljeno.");
}

async function pridruziSe(gumb) {
  const povuci = ["na_cekanju", "prihvacen"].includes(gumb.dataset.status);
  let suglasnost;
  if (povuci) {
    if (!(await potvrdiPovlacenje())) return;
  } else {
    suglasnost = await potvrdiCijenu(gumb);
    if (!suglasnost) return;
  }
  const podaci = await posalji(gumb, "/pridruzi-se/", povuci ? "PATCH" : "POST", suglasnost);
  gumb.dataset.status = povuci ? "povucen" : podaci.zahtjev?.status_zahtjeva || "na_cekanju";
  prikaziObavijest(povuci ? "Zahtjev je povučen." : "Zahtjev za pridruživanje je poslan.");
}

popis?.addEventListener("click", async (event) => {
  const gumb = event.target.closest("button");
  if (!gumb || gumb.disabled) return;
  if (gumb.matches(".openpic, .place, .prikaziObjavu")) return otvoriDetalje(gumb.closest(".kartica"));
  if (gumb.matches(".close")) return gumb.closest("dialog").close();
  // Uklanjanjem objava iz profila upravlja profile.js.
  if (!gumb.closest(".tijelo") || !gumb.matches(".spremiGumb, .zahtjevGumb")) return;
  gumb.disabled = true;
  try {
    if (gumb.matches(".spremiGumb")) await spremi(gumb);
    else await pridruziSe(gumb);
  } catch (error) {
    prikaziObavijest(error.message, "greska");
  } finally {
    gumb.disabled = false;
    if (gumb.matches(".zahtjevGumb")) prikaziStatus(gumb);
  }
});

document.addEventListener(
  "error",
  (event) => {
    const slika = event.target;
    if (
      !(slika instanceof HTMLImageElement) ||
      slika.dataset.fallback ||
      !slika.closest(".kartica, .hero, .siteHeader")
    )
      return;
    slika.dataset.fallback = "true";
    slika.src = slika.matches(".avatar")
      ? "/assets/defaultProfilePicture.jpg"
      : "/assets/probnaSlikaKartica.jpg";
  },
  true,
);
