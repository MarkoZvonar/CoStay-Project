const pregledProfilne = document.getElementById("pregledProfilne");
const profilnaSlika = document.getElementById("profilnaSlika");
const promijeniSliku = document.getElementById("promijeniSliku");
const ukloniProfilnuSliku = document.getElementById("ukloniProfilnuSliku");
const ukloniSliku = document.getElementById("ukloniSliku");

const zadanaSlika = "/assets/defaultProfilePicture.jpg";

let privremeniUrl = null;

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