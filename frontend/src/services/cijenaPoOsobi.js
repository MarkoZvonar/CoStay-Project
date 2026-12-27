// Prikaz cijene po osobi na stranicama za stvaranje i uređivanje objave.
// Očekuje polja #ukupnaCijena i #brojOsoba te element #cijenaPoOsobi.
// Računa se u centima kao u dijalogu za potvrdu cijene (services/cards.js),
// pa autor vidi isti iznos koji će kasnije vidjeti sudionici.
(() => {
  const poljeCijene = document.getElementById("ukupnaCijena");
  const poljeBrojaOsoba = document.getElementById("brojOsoba");
  const prikaz = document.getElementById("cijenaPoOsobi");

  if (!poljeCijene || !poljeBrojaOsoba || !prikaz) return;

  function novac(centi) {
    return (centi / 100).toLocaleString("hr-HR", {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: 0,
    });
  }

  function azuriraj() {
    const cijena = poljeCijene.value.trim();
    const brojOsoba = poljeBrojaOsoba.value.trim();

    // Prikaz samo za ispravne vrijednosti
    const ispravno =
      /^\d+(\.\d{1,2})?$/.test(cijena) &&
      Number(cijena) > 0 &&
      /^\d+$/.test(brojOsoba) &&
      Number(brojOsoba) >= 2;

    if (!ispravno) {
      prikaz.hidden = true;
      prikaz.replaceChildren();
      return;
    }

    const ukupnoCenti = Math.round(Number(cijena) * 100);
    const kapacitet = Number(brojOsoba);

    // Ako se cijena ne dijeli točno, pojedinačni iznosi razlikuju se za cent
    const poOsobi = ukupnoCenti / kapacitet;
    const iznos = Number.isInteger(poOsobi)
      ? novac(poOsobi)
      : `${novac(Math.floor(poOsobi))} ili ${novac(Math.ceil(poOsobi))}`;

    const glavno = document.createElement("span");
    glavno.append("Cijena po osobi za punu grupu: ");
    const istaknuto = document.createElement("strong");
    istaknuto.textContent = iznos;
    glavno.append(istaknuto);

    prikaz.replaceChildren(glavno);

    // Ako se ne popune sva mjesta, cijena po osobi raste
    if (kapacitet > 2) {
      const napomena = document.createElement("span");
      napomena.className = "napomena";
      napomena.textContent =
        "Ako potvrdiš manju grupu, cijena po osobi raste. " +
        `Najviše ${novac(Math.ceil(ukupnoCenti / 2))} ako putujete samo ti i jedna osoba.`;
      prikaz.append(napomena);
    }

    prikaz.hidden = false;
  }

  poljeCijene.addEventListener("input", azuriraj);
  poljeBrojaOsoba.addEventListener("input", azuriraj);

  // Početni prikaz: na uređivanju su polja već popunjena, a na stvaranju
  // ih preglednik može vratiti nakon povratka na stranicu
  azuriraj();
})();
