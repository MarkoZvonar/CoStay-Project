const unosTaga = document.getElementById("unosTaga");
const ponudeniTagovi = document.getElementById("ponudeniTagovi");
const dodajTag = document.getElementById("dodajTag");
const tagoviPoruka = document.getElementById("tagoviPoruka");
const listaTagova = document.getElementById("listaTagova");

const tabMojeObjave = document.getElementById("tabMojeObjave");
const tabSpremljeneObjave = document.getElementById("tabSpremljeneObjave");
const tabMojiZahtjevi = document.getElementById("tabZahtjeviObjave");
const mojeObjave = document.getElementById("mojeObjave");
const mojiZahtjevi = document.getElementById("mojiZahtjevi");
const spremljeneObjave = document.getElementById("spremljeneObjave");

let sviTagovi = [];

function showMessage(text) {
    tagoviPoruka.textContent = text;
    if (text === "") {
        tagoviPoruka.hidden = true;
    } else {
        tagoviPoruka.hidden = false;
    }
}

//dohvaca iz backenda sve tagove i dodaje ih na stranicu
async function getAllTags() {
    try {
        const response = await fetch("/profile/tags");
        if (response.redirected) {
            throw new Error("Ponovno se prijavi.");
        }

        const data = await response.json();

        if(!response.ok) {
            throw new Error(data.error || "Učitavanje oznaka nije uspjelo.");
        }

        sviTagovi = data.tagovi;
        ponudeniTagovi.replaceChildren();

        sviTagovi.forEach((tag) => {
            const option = document.createElement("option");
            option.value = tag.ime_tag;
            ponudeniTagovi.appendChild(option);
        });
    } catch (error) {
        showMessage(error.message);
    }
}

function showTag(tag) {
    const span = document.createElement("span");
    span.className="tag";
    span.appendChild(document.createTextNode(tag.ime_tag));

    const gumb = document.createElement("button");
    gumb.id = tag.id_tag;
    gumb.className="ukloniTag";
    gumb.textContent = 'x';
    gumb.type="button";
    gumb.setAttribute("aria-label", "Ukloni " + tag.ime_tag);
    
    span.appendChild(gumb);
    listaTagova.appendChild(span);
}

dodajTag.addEventListener("click", async () => {
    showMessage("");

    //pronalazimo odabrani naziv medu tagovima dohvacenima iz baze
    const odabraniTag = sviTagovi.find((tag) => 
        tag.ime_tag.toLowerCase() === unosTaga.value.trim().toLowerCase());

    if (!odabraniTag) {
        showMessage("Odaberi neku od ponuđenih oznaka.");
        return;
    }

    //ako je vec odabran na profilu zelimo da se samo jednom prikaze
    if(document.getElementById(odabraniTag.id_tag)) {
        unosTaga.value = "";
        return;
    }

    //onemogucimo vise puta klikanje add dok se ceka odgovor backenda
    dodajTag.disabled = true;
    unosTaga.disabled = true;

    try {
        const response = await fetch("/profile/tags", {
            method: "POST", 
            headers: {
                "Content-type": "application/json"
            },
            body: JSON.stringify({
                id_tag: odabraniTag.id_tag
            })
        });

        if (response.redirected) {
            throw new Error("Ponovno se prijavi.");
        } else if (!response.ok) {
            throw new Error("Dodavanje oznake nije uspjelo.");
        }

        const data = await response.json();
        showTag(data.tag);
        unosTaga.value = "";
    } catch(error) {
        showMessage(error.message);
    } finally {
        dodajTag.disabled = false;
        unosTaga.disabled = false;
    }
});
//pritiskom na enter se isto moze dodati tag
unosTaga.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
        event.preventDefault();
        dodajTag.click();
    }
});

listaTagova.addEventListener("click", async(event) => {
    const gumb = event.target.closest(".ukloniTag");
    
    if(!gumb) return;
    showMessage("");

    gumb.disabled = true;

    try {
        const response = await fetch("/profile/tags/" + gumb.id,
            {method: "DELETE"});

        if (response.redirected) {
            throw new Error("Ponovno se prijavi.");
        } else if (!response.ok) {
            throw new Error("Uklanjanje oznake nije uspjelo.");
        }

        gumb.closest(".tag").remove();
    } catch (error) {
        showMessage(error.message);
    } finally {
        gumb.disabled = false;
    }
});

// Izravna poveznica iz navigacije i povratak kroz povijest preglednika.
const karticeProfila = [
  [tabMojeObjave, mojeObjave, ""],
  [tabMojiZahtjevi, mojiZahtjevi, "#zahtjevi"],
  [tabSpremljeneObjave, spremljeneObjave, "#spremljeno"],
  [document.getElementById("tabTroskovi"), document.getElementById("mojiTroskovi"), "#troskovi"],
];
function prikaziKarticu() {
  const aktivna = karticeProfila.find(([, , hash]) => hash === location.hash) || karticeProfila[0];
  for (const [gumb, dio] of karticeProfila) {
    dio.hidden = dio !== aktivna[1];
    gumb.className = dio.hidden ? "postoviTab" : "postoviTabAktivan";
    gumb.setAttribute("aria-pressed", String(!dio.hidden));
  }
  if (aktivna[2] === "#troskovi") ucitajTroskove();
  const spremljeno = aktivna[1] === spremljeneObjave;
  document.querySelector(".savedGumb").setAttribute("aria-current", spremljeno ? "page" : "false");
  document.querySelector(".profileGumb").setAttribute("aria-current", spremljeno ? "false" : "page");
}
for (const [gumb, , hash] of karticeProfila) {
  gumb.addEventListener("click", () => { location.hash = hash; });
}
window.addEventListener("hashchange", prikaziKarticu);
prikaziKarticu();

spremljeneObjave.addEventListener("click", async (event) => {
  const gumb = event.target.closest(".spremiGumb");

  if (!gumb) return;

  gumb.disabled = true;

  try {
    const odgovor = await fetch(
      "/discover/spremi/" + encodeURIComponent(gumb.dataset.id),
      { method: "DELETE" }
    );

    if (odgovor.redirected) {
      throw new Error("Ponovno se prijavi.");
    }

    if (!odgovor.ok) {
      throw new Error("Uklanjanje objave nije uspjelo.");
    }

    gumb.closest(".kartica").remove();

    if (!spremljeneObjave.querySelector(".kartica")) {
      spremljeneObjave.querySelector(".postoviPoruka").hidden = false;
    }
  } catch (error) {
    alert(error.message);
  } finally {
    gumb.disabled = false;
  }
});

mojeObjave.addEventListener("click", (event) => {
    const gumb = event.target.closest(".potvrdiPutovanjeGumb");
    if(!gumb) return;

    const idObjava = gumb.dataset.id;
    const prozor = document.getElementById( `potvrdaPutovanjaProzor-${idObjava}`);

    if(prozor) {
        prozor.showModal();
    }
})

getAllTags();