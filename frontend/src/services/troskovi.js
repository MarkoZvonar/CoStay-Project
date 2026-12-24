const ucitajTroskove = (() => {
  const popis = document.getElementById("popisTroskova");
  const ukupno = document.getElementById("dugovanje");
  const status = document.getElementById("troskoviStatus");
  const osvjezi = document.getElementById("osvjeziTroskove");
  const prozor = document.getElementById("simulacija");
  const obrazac = document.getElementById("obrazacPlacanja");
  const odustani = document.getElementById("odustaniPlacanje");
  const potvrdi = obrazac.querySelector("[type=submit]");
  const greska = document.getElementById("greskaPlacanja");
  const valuta = new Intl.NumberFormat("hr-HR", { style: "currency", currency: "EUR" });
  const datum = vrijednost => new Date(vrijednost).toLocaleDateString("hr-HR", { timeZone: "Europe/Zagreb" });

  async function zahtjev(putanja = "", opcije = {}) {
    const odgovor = await fetch("/profile/troskovi" + putanja, opcije);
    if (odgovor.redirected || odgovor.status === 401) throw new Error("Ponovno se prijavi.");
    if (!odgovor.headers.get("content-type")?.includes("application/json")) {
      throw new Error("Troškovi trenutačno nisu dostupni.");
    }
    const podaci = await odgovor.json();
    if (odgovor.status === 409) return podaci;
    if (!odgovor.ok) throw new Error(podaci.error || "Pokušaj ponovno.");
    return podaci;
  }

  function stavka(trosak) {
    const red = document.getElementById("stavkaTroska").content.cloneNode(true);
    const put = trosak.objava;
    const mjesto = put.lokacija?.ime_lokacije || "Putovanje";
    const termin = `${datum(put.check_in)} – ${datum(put.check_out)}`;
    const iznos = valuta.format(trosak.iznos);
    const nepodmiren = trosak.status_placanja === "nepodmiren";
    red.querySelector("h3").textContent = mjesto;
    red.querySelector(".termin").textContent = termin;
    red.querySelector(".rok").textContent = "Rok plaćanja: " + datum(trosak.rok_placanja);
    red.querySelector("strong").textContent = iznos;
    red.querySelector("span").textContent = nepodmiren ? "Nepodmireno"
      : trosak.datum_placanja ? "Podmireno " + datum(trosak.datum_placanja) : "Podmireno";
    const gumb = red.querySelector("button");
    gumb.hidden = !nepodmiren;
    gumb.onclick = () => {
      greska.textContent = "";
      obrazac.dataset.id = trosak.id_trosak;
      document.getElementById("detaljiPlacanja").textContent = `${mjesto} · ${termin} · ${iznos}`;
      prozor.showModal();
    };
    return red;
  }

  async function ucitaj(poruka = "") {
    if (osvjezi.disabled) return;
    osvjezi.disabled = true;
    popis.replaceChildren();
    ukupno.textContent = "—";
    status.textContent = "Učitavanje troškova…";
    try {
      const { troskovi, ukupnoCenti } = await zahtjev();
      troskovi.sort((a, b) => Number(a.status_placanja === "podmiren") - Number(b.status_placanja === "podmiren"));
      popis.replaceChildren(...troskovi.map(stavka));
      ukupno.textContent = valuta.format(ukupnoCenti / 100);
      status.textContent = poruka || (troskovi.length ? "" : "Još nemaš troškova za dogovorena putovanja.");
    } catch (error) {
      status.textContent = (poruka + " " + error.message).trim();
    } finally {
      osvjezi.disabled = false;
    }
  }

  osvjezi.onclick = () => ucitaj();
  odustani.onclick = () => prozor.close();
  prozor.oncancel = event => { if (potvrdi.disabled) event.preventDefault(); };
  obrazac.onsubmit = async event => {
    event.preventDefault();
    if (potvrdi.disabled) return;
    potvrdi.disabled = odustani.disabled = true;
    greska.textContent = "";
    try {
      const rezultat = await zahtjev("/" + obrazac.dataset.id + "/plati", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
      });
      prozor.close();
      await ucitaj(rezultat.error || "Simulacija je uspjela. Trošak je podmiren.");
    } catch (error) {
      greska.textContent = error.message;
    } finally {
      potvrdi.disabled = odustani.disabled = false;
    }
  };
  return ucitaj;
})();
