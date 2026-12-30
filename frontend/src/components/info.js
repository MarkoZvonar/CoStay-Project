function prikaziObavijest(poruka, tip = "uspjeh", naslov = "") {


    const spremnik = document.getElementById("obavijestiSpremnik");

    const obavijest = document.createElement("div");

    obavijest.className = `toastObavijest ${tip}`;

    const ikone = {
        uspjeh: "✓",
        greska: "!",
        info: "i"
    };

    const naslovi = {
        uspjeh: "Uspješno",
        greska: "Došlo je do greške",
        info: "Obavijest"
    };

    obavijest.innerHTML = `
        <div class="toastIkona">${ikone[tip]}</div>

        <div class="toastSadrzaj">
        <strong class="toastNaslov"></strong>
        <span class="toastPoruka"></span>
        </div>

        <button
        type="button"
        class="toastZatvori"
        aria-label="Zatvori obavijest"
        >
        &times;
        </button>

        <div class="toastNapredak"></div>
    `;

    obavijest.querySelector(".toastNaslov").textContent =
        naslov || naslovi[tip];

    obavijest.querySelector(".toastPoruka").textContent =
        poruka;

    const tudiProfil = document.querySelector(".tudiProfilProzor[open]");
    const zahtjevi = document.querySelector(".zahtjeviProzor[open]");
    const detalji = document.querySelector(".details[open]");
    const recenzija = document.querySelector("#recenzijaProzor[open]");
    const suputnici = document.querySelector("#suputniciProzor[open]");
    const cilj = recenzija || suputnici || tudiProfil || zahtjevi || detalji || spremnik;
    cilj.querySelector(".toastObavijest")?.remove();
    obavijest.setAttribute("role", "status");
    cilj.appendChild(obavijest);

    function zatvoriObavijest() {
        clearTimeout(timer);

        obavijest.classList.add("nestaje");

        setTimeout(() => {
        obavijest.remove();
        }, 250);
    }

    const timer = setTimeout(zatvoriObavijest, 5000);

    obavijest
        .querySelector(".toastZatvori")
        .addEventListener("click", zatvoriObavijest);
}

document.addEventListener("DOMContentLoaded", () => {
    const infoGumb = document.getElementById("infoGumb");
    const infoProzor = document.getElementById("infoProzor");
    const infoZatvori = document.getElementById("infoZatvori");
    const infoPotvrdi = document.getElementById("infoPotvrdi");

    if (!infoGumb || !infoProzor) return;

    infoGumb.addEventListener("click", () => {
        infoProzor.showModal();
    });

    infoZatvori?.addEventListener("click", () => {
        infoProzor.close();
    });

    infoPotvrdi?.addEventListener("click", () => {
        infoProzor.close();
    });
});