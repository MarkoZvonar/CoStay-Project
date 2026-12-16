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

function promijeniSliku(galerija, smjer) {
  const slike = [...galerija.querySelectorAll("img")];
  const indeks = slike.findIndex((slika) => slika.classList.contains("aktivna"));
  const novi = (indeks + smjer + slike.length) % slike.length;
  slike[indeks].classList.remove("aktivna");
  slike[novi].classList.add("aktivna");
  galerija.querySelector(".galerijaBrojac").textContent = novi + 1 + " / " + slike.length;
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

async function posalji(gumb, putanja, method) {
  const odgovor = await fetch(ruta + putanja + encodeURIComponent(gumb.dataset.id), { method });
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
  if (povuci && !(await potvrdiPovlacenje())) return;
  const podaci = await posalji(gumb, "/pridruzi-se/", povuci ? "PATCH" : "POST");
  gumb.dataset.status = povuci ? "povucen" : podaci.zahtjev?.status_zahtjeva || "na_cekanju";
  prikaziObavijest(povuci ? "Zahtjev je povučen." : "Zahtjev za pridruživanje je poslan.");
}

popis?.addEventListener("click", async (event) => {
  const gumb = event.target.closest("button");
  if (!gumb || gumb.disabled) return;
  if (gumb.matches(".openpic, .place, .prikaziObjavu")) return otvoriDetalje(gumb.closest(".kartica"));
  if (gumb.matches(".close")) return gumb.closest("dialog").close();
  if (gumb.matches(".galerijaStrelica")) {
    return promijeniSliku(gumb.closest(".galerija"), gumb.matches(".lijevo") ? -1 : 1);
  }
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
