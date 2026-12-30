const suputniciProzor = document.getElementById("suputniciProzor");
const suputniciLokacija = document.getElementById("suputniciLokacija");
const suputniciLista = document.getElementById("suputniciLista");
const suputniciPoruka = document.getElementById("suputniciPoruka");
let aktivniDohvatSuputnika;

const recenzijaProzor = document.getElementById("recenzijaProzor");
const recenzijaForma = document.getElementById("recenzijaForma");
const recenzijaIme = document.getElementById("recenzijaIme");
const recenzijaOcjena = document.getElementById("recenzijaOcjena");
const recenzijaKomentar = document.getElementById("recenzijaKomentar");
const posaljiRecenziju = document.getElementById("posaljiRecenziju");
const zvjezdice = document.querySelectorAll(".zvjezdica");
let odabranaOcjena = 0;
let aktivniGumbOcijeni;
let spremanjeUTijeku = false;

function prikaziSuputnika(suputnik) {
    const stavka = document.createElement("div");
    stavka.className = "suputnikStavka";
    
    const slika = document.createElement("img");
    slika.className = "suputnikSlika";
    slika.src = suputnik.profilna_slika_url || "/assets/defaultProfilePicture.jpg";
    slika.alt = "";
    
    const ime = document.createElement("strong");
    ime.className = "suputnikIme";
    ime.textContent = `${suputnik.ime} ${suputnik.prezime}`.trim();

    stavka.append(slika, ime);

    //Je li korisnik vec ocijenjen?
    if (suputnik.ocijenjen) {
        const status = document.createElement("span");
        status.className = "suputnikOcijenjen";
        status.textContent = "Ocijenjeno";
        stavka.appendChild(status);
    } else {
        const gumb = document.createElement("button");
        gumb.type = "button"; 
        gumb.className = "btn orange ocijeniKorisnikaGumb";
        gumb.textContent = "Ocijeni";
        gumb.dataset.idKorisnik = suputnik.id_korisnik;
        gumb.dataset.ime = ime.textContent;
        
        gumb.addEventListener("click", () => {
            otvoriRecenziju(gumb);
        });
        
        stavka.appendChild(gumb);
    }
    suputniciLista.appendChild(stavka);
}

async function otvoriSuputnike(gumb) {
    const idObjava = gumb.dataset.idObjava;
    if(!idObjava) return;

    aktivniDohvatSuputnika?.abort();
    const kontroler = new AbortController();
    aktivniDohvatSuputnika = kontroler;

    suputniciProzor.dataset.idObjava = idObjava;
    suputniciLokacija.textContent = gumb.dataset.lokacija;
    suputniciLista.replaceChildren();
    suputniciPoruka.hidden = false;
    suputniciPoruka.textContent = "Učitavanje suputnika...";

    if(!suputniciProzor.open) {
        suputniciProzor.showModal();
    }

    try {
        const odgovor = await fetch(
            `/profile/completed-trips/${encodeURIComponent(idObjava)}/participants`,
            {signal: kontroler.signal}
        );
        if(odgovor.redirected) {
            throw new Error("Ponovno se prijavi.");
        }

        const rezultat = await odgovor.json().catch(() => ({}));
        if(!odgovor.ok || !Array.isArray(rezultat.suputnici)) {
            throw new Error(rezultat.error || "Dohvat suputnika nije uspio.");
        }

        if(kontroler.signal.aborted) return;
        if (rezultat.suputnici.length === 0) {
            suputniciPoruka.textContent = "Nema dostupnih suputnika.";
            return;
        }

        suputniciPoruka.hidden = true;
        rezultat.suputnici.forEach(prikaziSuputnika);
    } catch (error) {
        if(kontroler.signal.aborted) return;
        console.error("Greška pri dohvaćanju suputnika: ", error);
        suputniciPoruka.hidden = false;
        suputniciPoruka.textContent = error instanceof TypeError
            ? "Dohvat suputnika nije uspio." : error.message;
    }
}

document.addEventListener("click", (event) => {
    const gumb = event.target.closest(".ocijeniSuputnikeGumb");
    if(!gumb) return;
    otvoriSuputnike(gumb);
});

suputniciProzor.addEventListener("close", () => {
    if(!suputniciProzor.open) {
        aktivniDohvatSuputnika?.abort();
    }
});

function otvoriRecenziju(gumb) {
    aktivniGumbOcijeni = gumb;
    recenzijaProzor.dataset.idKorisnik = gumb.dataset.idKorisnik;
    recenzijaProzor.dataset.idObjava = suputniciProzor.dataset.idObjava;
    recenzijaIme.textContent = gumb.dataset.ime;

    recenzijaForma.reset();
    odabranaOcjena = 0;
    posaljiRecenziju.disabled = true;

    prikaziZvjezdice(0);
    recenzijaProzor.showModal();
}

function prikaziZvjezdice(ocjena) {
    zvjezdice.forEach((zvjezdica) => {
        const vrijednost = Number(zvjezdica.dataset.ocjena);
        zvjezdica.classList.toggle("aktivna", vrijednost <= ocjena);
        zvjezdica.setAttribute("aria-pressed", vrijednost === odabranaOcjena);
    });
    recenzijaOcjena.textContent = ocjena > 0 ? `${ocjena} / 5` : "Odaberi ocjenu";
}

zvjezdice.forEach((zvjezdica) => {
    const ocjena = Number(zvjezdica.dataset.ocjena);
    zvjezdica.addEventListener("mouseenter", () => {prikaziZvjezdice(ocjena);});
    zvjezdica.addEventListener("mouseleave", () => {prikaziZvjezdice(odabranaOcjena);});
    zvjezdica.addEventListener("click", () => {
        odabranaOcjena = ocjena;
        prikaziZvjezdice(odabranaOcjena);
        posaljiRecenziju.disabled = false;
    })
});

// Zamjena gumba Ocijeni oznakom Ocijenjeno
function oznaciOcijenjenogSuputnika(gumb) {
    const status = document.createElement("span");
    status.className = "suputnikOcijenjen";
    status.textContent = "Ocijenjeno";

    gumb.replaceWith(status);
}

// Spremanje recenzije
recenzijaForma.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (spremanjeUTijeku || !odabranaOcjena) return;

    const idObjava = recenzijaProzor.dataset.idObjava;
    const idPrimatelj = recenzijaProzor.dataset.idKorisnik;
    const gumb = aktivniGumbOcijeni;
    spremanjeUTijeku = true;
    posaljiRecenziju.disabled = true;
    posaljiRecenziju.textContent = "Spremanje...";

    zvjezdice.forEach((zvjezdica) => {
        zvjezdica.disabled = true;
    });

    recenzijaKomentar.disabled = true;
    const zatvori = recenzijaProzor.querySelector(".suputniciZatvori");
    zatvori.disabled = true;

    try {
        const odgovor = await fetch(
            `/profile/completed-trips/${encodeURIComponent(idObjava)}/reviews`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    idPrimatelj,
                    ocjena: odabranaOcjena,
                    komentar: recenzijaKomentar.value.trim()
                })
            }
        );

        if (odgovor.redirected) {
            throw new Error("Ponovno se prijavi.");
        }

        const rezultat = await odgovor.json().catch(() => ({}));

        if (odgovor.status === 409) {
            recenzijaProzor.close();
            oznaciOcijenjenogSuputnika(gumb);
            prikaziObavijest(
                rezultat.error || "Već postoji recenzija za ovog suputnika.",
                "info"
            );
            return;
        }

        if (odgovor.status !== 201) {
            throw new Error(
                rezultat.error || "Spremanje recenzije nije uspjelo."
            );
        }

        recenzijaProzor.close();
        oznaciOcijenjenogSuputnika(gumb);
        prikaziObavijest(
            "Recenzija je uspješno spremljena.",
            "uspjeh"
        );
    } catch (error) {
        console.error("Greška pri spremanju recenzije:", error);
        prikaziObavijest(
            error instanceof TypeError
                ? "Spremanje recenzije nije uspjelo."
                : error.message,
            "greska"
        );
    } finally {
        spremanjeUTijeku = false;
        posaljiRecenziju.disabled = !odabranaOcjena;
        posaljiRecenziju.textContent = "Pošalji recenziju";

        zvjezdice.forEach((zvjezdica) => {
            zvjezdica.disabled = false;
        });

        recenzijaKomentar.disabled = false;
        zatvori.disabled = false;
    }
});

// Sprječavanje zatvaranja tipkom Escape tijekom spremanja
recenzijaProzor.addEventListener("cancel", (event) => {
    if (spremanjeUTijeku) {
        event.preventDefault();
    }
});