// Elementi dijaloškog prozora tuđeg profila
const tudiProfilProzor = document.getElementById("tudiProfilProzor");
const tudiProfilSadrzaj = document.getElementById("tudiProfilSadrzaj");
const tudiProfilPoruka = document.getElementById("tudiProfilPoruka");

const tudiProfilSlika = document.getElementById("tudiProfilSlika");
const tudiProfilNaslov = document.getElementById("tudiProfilNaslov");
const tudiProfilLokacija = document.getElementById("tudiProfilLokacija");
const tudiProfilMjesto = document.getElementById("tudiProfilMjesto");
const tudiProfilOpis = document.getElementById("tudiProfilOpis");

const tudiProfilOcjena = document.getElementById("tudiProfilOcjena");
const tudiProfilProsjek = document.getElementById("tudiProfilProsjek");
const tudiProfilBrojRecenzija = document.getElementById("tudiProfilBrojRecenzija");

const tudiProfilInteresi = document.getElementById("tudiProfilInteresi");
const tudiProfilTagovi = document.getElementById("tudiProfilTagovi");
const tudiProfilRecenzije = document.getElementById("tudiProfilRecenzije");

const prijaviKorisnikaGumb = document.getElementById("prijaviKorisnikaGumb");

let aktivniDohvatProfila;

function prikaziPodatkeTudegProfila(profil) {
    tudiProfilSlika.src = profil.profilnaSlikaUrl || "/assets/defaultProfilePicture.jpg";
    tudiProfilNaslov.textContent = `${profil.ime} ${profil.prezime}`.trim();
    tudiProfilMjesto.textContent = profil.mjestoStanovanja;
    tudiProfilLokacija.hidden = !profil.mjestoStanovanja;
    tudiProfilOpis.textContent = profil.opis || "Korisnik još nema opis.";

    //prikaz prosjecne ocjene ako postoje dostupne recenzije
    tudiProfilOcjena.hidden = profil.brojRecenzija === 0;

    if(profil.brojRecenzija > 0){
        tudiProfilProsjek.textContent = `${Number(profil.prosjecnaOcjena).toLocaleString("hr-HR")} / 5`;
        tudiProfilBrojRecenzija.textContent = `(${profil.brojRecenzija})`;
    }
}

function prikaziIntereseTudegProfila(tagovi) {
    tudiProfilTagovi.replaceChildren();
    tudiProfilInteresi.hidden = tagovi.length === 0;

    tagovi.forEach((tag) => {
        const oznaka = document.createElement("span");
        oznaka.className = "tudiProfilTag";
        oznaka.textContent = tag.ime_tag;
        tudiProfilTagovi.appendChild(oznaka);
    });
}

function prikaziRecenzijeTudegProfila(recenzije) {
    tudiProfilRecenzije.replaceChildren();

    if(recenzije.length === 0){
        const poruka = document.createElement("p");
        poruka.className = "tudiProfilNemaRecenzija";
        poruka.textContent = "Trenutačno nema dostupnih recenzija.";
        tudiProfilRecenzije.appendChild(poruka);
        return;
    }

    recenzije.forEach((recenzija) => {
        const stavka = document.createElement("article");
        stavka.className = "tudiProfilRecenzija";

        //ime i prezime autora recenzije
        const autor = document.createElement("strong");
        autor.textContent = recenzija.id_autor ? `${recenzija.id_autor.ime} ${recenzija.id_autor.prezime}` : "Nepoznat korisnik";
        
        const ocjena = document.createElement("span");
        ocjena.className = "tudiProfilOcjenaRecenzije";
        ocjena.textContent = `★ ${recenzija.ocjena} / 5`;

        const zaglavlje = document.createElement("div");
        zaglavlje.className = "tudiProfilRecenzijaZaglavlje";
        zaglavlje.append(autor, ocjena);
        stavka.appendChild(zaglavlje);

        //komentar je opcionalan
        if(recenzija.komentar) {
            const komentar = document.createElement("p");
            komentar.textContent = recenzija.komentar;
            stavka.appendChild(komentar);
        }
        tudiProfilRecenzije.appendChild(stavka);
    });
}

async function otvoriTudiProfil(idKorisnik, idRazgovor) {
    if(!idKorisnik) return;

    //prekid prethodnog dohvata ako jos nije zavrsen
    aktivniDohvatProfila?.abort();

    const kontroler = new AbortController();
    aktivniDohvatProfila = kontroler;

    // Prikaz poruke tijekom ucitavanja
    tudiProfilSadrzaj.hidden = true;
    delete prijaviKorisnikaGumb.dataset.prijaviId;
    prijaviKorisnikaGumb.hidden = true;
    tudiProfilNaslov.textContent = "Profil korisnika";
    tudiProfilPoruka.hidden = false;
    tudiProfilPoruka.textContent = "Učitavanje profila...";

    if (!tudiProfilProzor.open) {
        tudiProfilProzor.showModal();
    }

    try {
        const putanja = idRazgovor
            ? `/inbox/razgovori/${encodeURIComponent(idRazgovor)}/profil`
            : "/profile/korisnik";
        const odgovor = await fetch(`${putanja}/${encodeURIComponent(idKorisnik)}`, {signal: kontroler.signal});
        if(odgovor.redirected) {
            throw new Error("Ponovno se prijavi.");
        }

        const profil = await odgovor.json().catch(() => null);
        if (!odgovor.ok || !profil) {
            throw new Error(profil?.error || "Dohvat profila nije uspio.");
        }

        if(kontroler.signal.aborted) return;

        // Popunjavanje dijaloskog prozora
        prikaziPodatkeTudegProfila(profil);
        prikaziIntereseTudegProfila(profil.tagovi || []);
        prikaziRecenzijeTudegProfila(profil.recenzije || []);
        prijaviKorisnikaGumb.dataset.prijaviId = idKorisnik;
        prijaviKorisnikaGumb.hidden = false;

        tudiProfilPoruka.hidden = true;
        tudiProfilSadrzaj.hidden = false;
        tudiProfilProzor.scrollTop = 0;
    } catch (error) {
        if(kontroler.signal.aborted) return;
        console.error("Greška pri dohvaćanju profila: ", error);
        tudiProfilPoruka.textContent = error instanceof TypeError 
            ? "Dohvat profila nije uspio." : error.message;
    }
}

// Otvaranje profila klikom na korisnika
document.addEventListener("click", (event) => {
  const gumb = event.target.closest(".otvoriTudiProfil");
  if (!gumb) return;

  const idKorisnik = gumb.dataset.idKorisnik;

  otvoriTudiProfil(idKorisnik);
});

// Prekid dohvata prilikom zatvaranja profila
tudiProfilProzor.addEventListener("close", () => {
  if (!tudiProfilProzor.open) {
    aktivniDohvatProfila?.abort();
  }
});

// Zadana fotografija ako se korisnikova ne može učitati
tudiProfilSlika.addEventListener("error", () => {
  const zadanaSlika = "/assets/defaultProfilePicture.jpg";
  if (tudiProfilSlika.getAttribute("src") !== zadanaSlika) {
    tudiProfilSlika.src = zadanaSlika;
  }
});
