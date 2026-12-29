const suputniciProzor = document.getElementById("suputniciProzor");
const suputniciLokacija = document.getElementById("suputniciLokacija");
const suputniciLista = document.getElementById("suputniciLista");
const suputniciPoruka = document.getElementById("suputniciPoruka");
let aktivniDohvatSuputnika;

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
        //privremeno onemogucimo gumb
        gumb.disabled = true;
        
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
})