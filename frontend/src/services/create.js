// Današnji datum kao "YYYY-MM-DD" po lokalnom vremenu korisnika
function danasnjiDatum() {
  const sada = new Date();
  const mjesec = String(sada.getMonth() + 1).padStart(2, "0");
  const dan = String(sada.getDate()).padStart(2, "0");
  return `${sada.getFullYear()}-${mjesec}-${dan}`;
}

// Datumi u prošlosti ne mogu se odabrati u kalendaru
for (const id of ["datumDolaska", "datumOdlaska", "krajnjiRok"]) {
  document.getElementById(id).min = danasnjiDatum();
}

// Iste provjere kao na backendu (backend/src/utils/postValidation.js).
// Vraća poruku o grešci ili null ako je sve ispravno.
function provjeriPodatke(podaci) {
  const danas = danasnjiDatum();

  if (!podaci.lokacija || !podaci.latitude || !podaci.longitude) {
    return "Odaberite lokaciju putem tražilice ili klikom na kartu.";
  }
  if (podaci.datumDolaska < danas) {
    return "Datum dolaska ne smije biti u prošlosti.";
  }
  if (podaci.datumOdlaska <= podaci.datumDolaska) {
    return "Datum odlaska mora biti nakon datuma dolaska.";
  }
  if (podaci.krajnjiRok < danas) {
    return "Rok za prijavu ne smije biti u prošlosti.";
  }
  if (podaci.krajnjiRok > podaci.datumDolaska) {
    return "Rok za prijavu ne smije biti nakon datuma dolaska.";
  }
  if (!(Number(podaci.ukupnaCijena) > 0)) {
    return "Ukupna cijena mora biti broj veći od 0.";
  }
  const brojOsoba = Number(podaci.brojOsoba);
  if (!Number.isInteger(brojOsoba) || brojOsoba < 2) {
    return "Ukupan broj osoba mora biti cijeli broj, najmanje 2.";
  }
  return null;
}

document.getElementById("createForm").addEventListener("submit", async (e) => {
  e.preventDefault(); // Sprječava standardno osvježavanje stranice

  const errorAlert = document.getElementById("errorAlert");

  // Sakrij prethodnu grešku ako postoji
  if (errorAlert) {
    errorAlert.style.display = "none";
    errorAlert.textContent = "";
  }

  const formData = new FormData(e.target);
  const podaci = Object.fromEntries(formData.entries());

  // Validacija na frontendu (backend iste stvari provjerava ponovno)
  const greska = provjeriPodatke(podaci);
  if (greska) {
    if (errorAlert) {
      errorAlert.textContent = "Krivi unos: " + greska;
      errorAlert.style.display = "block";
      errorAlert.scrollIntoView({ behavior: "smooth" });
    } else {
      alert("Krivi unos: " + greska);
    }
    return; // Prekida slanje forme
  }

  try {
    const response = await fetch("/api/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(podaci),
    });

    if (response.redirected) {
      window.location.href = response.url;
    } else if (response.ok) {
      window.location.href = "/profile";
    } else {
      const rezultat = await response.json();
      if (errorAlert) {
        errorAlert.textContent = rezultat.error || "Došlo je do pogreške.";
        errorAlert.style.display = "block";
        errorAlert.scrollIntoView({ behavior: "smooth" });
      } else {
        alert(rezultat.error || "Došlo je do pogreške.");
      }
    }
  } catch (err) {
    console.error("Greška:", err);
    if (errorAlert) {
      errorAlert.textContent =
        "Došlo je do pogreške prilikom komunikacije s poslužiteljem.";
      errorAlert.style.display = "block";
      errorAlert.scrollIntoView({ behavior: "smooth" });
    } else {
      alert("Došlo je do pogreške prilikom komunikacije s poslužiteljem.");
    }
  }
});
