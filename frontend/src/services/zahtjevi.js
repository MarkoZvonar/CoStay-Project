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
  novaKartica.querySelector(".details")?.removeAttribute("open");

  // U Mojim zahtjevima ne prikazujemo gumb za spremanje
  novaKartica.querySelector(".spremiGumb")?.remove();

  // Postavljanje jedinstvenog identifikatora gumba
  const noviGumb = novaKartica.querySelector(".zahtjevGumb");

  noviGumb.id = `zahtjev-1-${idObjava}`;

  // Uklanjanje poruke o praznom popisu zahtjeva
  spremnik.querySelector(".postoviPoruka").hidden = true;
  spremnik.appendChild(novaKartica);
}
// Obrada zahtjeva za pridruživanje
async function obradiZahtjev(gumb) {
  const idObjava = gumb.dataset.id;
  const stariStatus = gumb.dataset.status;

  if (!idObjava || gumb.disabled) return;

  //dohvat svih gumba iste objave na profilu
  const gumbi = document.querySelectorAll(`.postoviSekcija .zahtjevGumb[data-id="${idObjava}"]`);

  gumbi.forEach((gumb) => {gumb.disabled = true;});

  try {
    //Poziv zajednicke funkcije iz cards.js
    await pridruziSe(gumb);
    const noviStatus = gumb.dataset.status;

    //Korisnik odustao od povlacenja
    if(stariStatus === noviStatus) return;

    gumbi.forEach((gumb) => {
      gumb.dataset.status = noviStatus;
      prikaziStatus(gumb);
    });

    //Azuriranje mojih zahtjeva
    if (noviStatus === "povucen") {
      ukloniIzMojihZahtjeva(idObjava);
    } else {
      dodajUMojeZahtjeve(gumb);
    }
  } catch (error) {
    prikaziObavijest(error.message, "greska");
  } finally {
    gumbi.forEach((gumb) => {
      prikaziStatus(gumb);
    });
  }
}

//Uklanjanje objave iz Mojih zahtjeva
function ukloniIzMojihZahtjeva(idObjava) {
  const spremnik = document.getElementById("mojiZahtjevi");
  if(!spremnik) return;

  const gumb = spremnik.querySelector(`.zahtjevGumb[data-id="${idObjava}"]`);

  //Uklanjanje kartice
  const kartica = gumb?.closest(".kartica");
  kartica?.querySelector("dialog.details[open]")?.close();
  kartica?.remove();

  if (!spremnik.querySelector(".kartica")) {
    spremnik.querySelector(".postoviPoruka").hidden = false;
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
  const prozor = document.getElementById(`zahtjeviProzor-${idObjava}`,);

  if (prozor) {
    prozor.showModal();
  }
});

//obrada pristiglih zahtjeva za vlastite objave
async function obradiPristigliZahtjev(gumb) {
  const idZahtjev = gumb.dataset.id;
  const prihvacanje = gumb.classList.contains("prihvatiZahtjev");
  const noviStatus = prihvacanje ? "prihvacen" : "odbijen";
  const prozor = gumb.closest(".zahtjeviProzor");
  const akcije = gumb.closest(".zahtjevAkcije");

  if(!idZahtjev || gumb.disabled || !prozor || !akcije) return;

  //sprjecavanje istovremene obrade vise zahtjeva za istu objavu
  if(prozor.dataset.obrada === "true") return;
  prozor.dataset.obrada = "true";

  //privremeno onemogucavanje gumba
  const gumbi = prozor.querySelectorAll(".prihvatiZahtjev, .odbijZahtjev");
  gumbi.forEach((gumb) => {
    gumb.disabled = true;
  });

  //uklanjanje prethodne poruke o pogresci
  prozor.querySelector(".zahtjevGreska")?.remove();

  try {
    const odgovor = await fetch(
      `/profile/zahtjevi/${encodeURIComponent(idZahtjev)}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          status: noviStatus
        })
      }
    );

    const rezultat = await odgovor.json().catch(() => ({}));
    if(!odgovor.ok || !rezultat.uspjeh) {
      throw new Error(rezultat.poruka || "Obrada zahtjeva nije uspjela.");
    }

    //zamjena gumba odgovarajucim statusom
    const status = document.createElement("span");
    status.className = prihvacanje ? "statusPrihvacen" : "statusOdbijen";
    status.textContent = prihvacanje ? "Prihvaćen" : "Odbijen";

    akcije.replaceChildren(status);

    //azuriranje broja slobodnih mjesta u dijaloskom okviru
    const preostalihMjesta = rezultat.preostalihMjesta;
    prozor.querySelector(".brojPreostalihMjesta").textContent = preostalihMjesta;

    //pronalazenje odgovarajuce kartice objave
    const idObjava = rezultat.zahtjev.id_objava;
    const gumbZahtjevi = document.querySelector(`.pristigliZahtjeviGumb[data-id="${idObjava}"]`);

    if(gumbZahtjevi) {
      const kartica = gumbZahtjevi.closest(".kartica");

      //Azuriranje broja zahtjeva na cekanju
      const brojZahtjeva = gumbZahtjevi.querySelector(".brojZahtjeva");
      brojZahtjeva.textContent = prozor.querySelectorAll(".prihvatiZahtjev").length;

      //azuriranje broja slobodnih mjesta na kartici
      kartica.dataset.seats = preostalihMjesta;
      const oblik = new Intl.PluralRules("hr").select(preostalihMjesta);
      const tekstMjesta = {
        one: "slobodno mjesto",
        few: "slobodna mjesta",
        other: "slobodnih mjesta"
      };
      kartica.querySelectorAll(".slobodnaMjesta").forEach((mjesto) => {
        mjesto.textContent = `${preostalihMjesta} ${tekstMjesta[oblik]}`;
      });
    }
  } catch (err) {
    console.error("Greška pri obradi zahtjeva: ", err);
    // Prikaz pogreške unutar dijaloškog prozora
    const poruka = document.createElement("p");

    poruka.className = "zahtjevGreska";
    poruka.setAttribute("role", "alert");
    poruka.textContent = err.message;
    prozor.appendChild(poruka);
  } finally {
    prozor.dataset.obrada = "false";
    const preostalihMjesta = Number(prozor.querySelector(".brojPreostalihMjesta").textContent);

    //prihvacanje moguce samo ako ima slobodnih mjesta
    prozor.querySelectorAll(".prihvatiZahtjev").forEach((gumb) => {
      gumb.disabled = preostalihMjesta <= 0;
    });

    //odbijanje je moguce neovisno o broju slobodnih mjesta
    prozor.querySelectorAll(".odbijZahtjev").forEach((gumb) => {
      gumb.disabled = false;
    });
  }
}

//Obrada klika gumba Prihvati/Odbij
document.addEventListener("click", async(event) => {
  const gumb = event.target.closest(".prihvatiZahtjev, .odbijZahtjev");

  if(!gumb || gumb.disabled) return;
  await obradiPristigliZahtjev(gumb);
});