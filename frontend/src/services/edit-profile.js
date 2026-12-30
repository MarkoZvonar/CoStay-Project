const pregledProfilne = document.getElementById("pregledProfilne");
const profilnaSlika = document.getElementById("profilnaSlika");
const promijeniSliku = document.getElementById("promijeniSliku");
const ukloniProfilnuSliku = document.getElementById("ukloniProfilnuSliku");
const ukloniSliku = document.getElementById("ukloniSliku");

const zadanaSlika = "/assets/defaultProfilePicture.jpg";

let privremeniUrl = null;

const obrazacProfila = document.querySelector(".editProfileForm");
const obaveznaPolja = obrazacProfila.querySelectorAll("input[required]");

function provjeriPolje(polje) {
  const poruka = document.getElementById(polje.getAttribute("aria-describedby"));
  const ispravno = polje.value.trim() !== "";
  poruka.hidden = ispravno;
  polje.setAttribute("aria-invalid", String(!ispravno));
  return ispravno;
}

obrazacProfila.addEventListener("submit", (event) => {
  let prvoNeispravno;
  for (const polje of obaveznaPolja) {
    if (!provjeriPolje(polje)) prvoNeispravno ??= polje;
  }
  if (prvoNeispravno) {
    event.preventDefault();
    prvoNeispravno.focus();
  }
});

for (const polje of obaveznaPolja) {
  polje.addEventListener("input", () => {
    if (polje.getAttribute("aria-invalid") === "true") provjeriPolje(polje);
  });
}

// Bez JavaScripta preglednik i dalje provjerava obavezna polja.
obrazacProfila.noValidate = true;

// Otvaranje prozora za odabir nove profilne slike
promijeniSliku.addEventListener("click", () => {
  profilnaSlika.click();
});

// Prikaz odabrane profilne slike prije spremanja
profilnaSlika.addEventListener("change", () => {
  const datoteka = profilnaSlika.files[0];

  if (!datoteka) return;

  // Oslobađanje prethodnog privremenog URL-a
  if (privremeniUrl) {
    URL.revokeObjectURL(privremeniUrl);
  }

  // Stvaranje privremenog URL-a odabrane slike
  privremeniUrl = URL.createObjectURL(datoteka);
  pregledProfilne.src = privremeniUrl;

  ukloniSliku.value = "false";
  ukloniProfilnuSliku.disabled = false;
});

// Uklanjanje profilne slike i prikaz zadane slike
ukloniProfilnuSliku.addEventListener("click", () => {
  if (privremeniUrl) {
    URL.revokeObjectURL(privremeniUrl);
    privremeniUrl = null;
  }

  pregledProfilne.src = zadanaSlika;

  // Poništavanje prethodno odabrane datoteke
  profilnaSlika.value = "";

  ukloniSliku.value = "true";
  ukloniProfilnuSliku.disabled = true;
});
