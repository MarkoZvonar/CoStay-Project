// Promjena fotografija unutar galerije objave
document.addEventListener("click", (event) => {
  const strelica = event.target.closest(".galerijaStrelica");

  if (!strelica) return;

  // Dohvat galerije kojoj pripada pritisnuta strelica
  const galerija = strelica.closest(".galerija");
  const slike = galerija.querySelectorAll(".galerijaSlika");
  const brojac = galerija.querySelector(".galerijaBrojac");

  if (slike.length <= 1) return;

  // Pronalaženje trenutno prikazane fotografije
  let trenutnaSlika = Array.from(slike).findIndex(
    (slika) => slika.classList.contains("aktivna"),
  );

  if (trenutnaSlika === -1) trenutnaSlika = 0;

  // Uklanjanje oznake aktivnosti s trenutne fotografije
  slike[trenutnaSlika].classList.remove("aktivna");

  // Određivanje sljedeće fotografije
  if (strelica.classList.contains("lijevo")) {
    trenutnaSlika =
      (trenutnaSlika - 1 + slike.length) % slike.length;
  } else {
    trenutnaSlika =
      (trenutnaSlika + 1) % slike.length;
  }

  // Prikaz nove fotografije
  slike[trenutnaSlika].classList.add("aktivna");

  // Ažuriranje brojača fotografija
  if (brojac) {
    brojac.textContent = `${trenutnaSlika + 1} / ${slike.length}`;
  }
});